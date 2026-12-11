"""Move db.db through GitHub Releases. See docs/adr/0004-db-ships-as-a-release-asset.md.

    python scripts/db_release.py fetch      # download the latest data release into ./db.db (or --tag data-...)
    python scripts/db_release.py check      # would ./db.db pass publish's checks?
    python scripts/db_release.py publish    # check ./db.db, then publish a snapshot as a new data release
    python scripts/db_release.py count      # what ./db.db holds, as one line (to tell if a scrape added anything)

Needs the `gh` CLI, signed in (or GH_TOKEN set, as in GitHub Actions).
`publish` takes a consistent snapshot, so it is safe while the scraper is writing.

Every file carries its Release in a `meta` table: `data_release` (the tag, which the API's /health shows) and
`counts` (its row counts). fetch and publish write both. publish refuses (ADR 0006):
- when the file's Release is no longer the latest: another writer published since it was fetched, and
  publishing would drop their additions. Fetch again and scrape on top of that, or pass --force.
- when scraper/checks.py finds a problem: a table shrank, or a known fact broke. --skip-checks overrides.
"""
import argparse
import gzip
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "db.db"
ASSET = "db.db.gz"
REPO = "eyal-hl/football-games"

sys.path.insert(0, str(ROOT / "scraper"))
import checks  # noqa: E402


def gh(*args: str) -> str:
    return subprocess.run(["gh", *args, "--repo", REPO], check=True, capture_output=True, text=True).stdout


def latest_tag() -> str:
    return gh("release", "view", "--json", "tagName", "--jq", ".tagName").strip()


def summary(conn: sqlite3.Connection, before: dict | None) -> str:
    """The release notes: how much the snapshot holds, and what it adds to the Release it started from."""
    count = lambda sql: conn.execute(sql).fetchone()[0]
    return "\n".join([
        f"- Players: {count('SELECT COUNT(*) FROM players'):,}",
        f"- Squad Memberships: {count('SELECT COUNT(*) FROM playerTeam'):,}",
        f"- Teams: {count('SELECT COUNT(*) FROM teams'):,}",
        f"- Latest Season with Squads: {count('SELECT MAX(year) FROM playerTeam')}",
        "",
        f"Added since {read_meta(conn).get('data_release', 'the previous Release')}:",
        checks.diff(before, checks.counts(conn)),
    ])


def read_meta(conn: sqlite3.Connection) -> dict:
    try:
        return dict(conn.execute("SELECT key, value FROM meta").fetchall())
    except sqlite3.OperationalError:  # a file from before meta existed
        return {}


def base_counts(conn: sqlite3.Connection) -> dict | None:
    raw = read_meta(conn).get("counts")
    return json.loads(raw) if raw else None


def stamp(conn: sqlite3.Connection, tag: str, counts: dict | None = None) -> None:
    """Record which Release this file is, and that Release's row counts (by default this file's own)."""
    counts = counts or checks.counts(conn)
    conn.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)")
    conn.execute("INSERT OR REPLACE INTO meta VALUES ('data_release', ?)", (tag,))
    conn.execute("INSERT OR REPLACE INTO meta VALUES ('counts', ?)", (json.dumps(counts),))
    conn.commit()


class Refused(Exception):
    pass


def problems(conn: sqlite3.Connection) -> list[str]:
    before = base_counts(conn)
    found = checks.problems(conn, before)
    if before is None:
        print("This file has no counts from its Release, so shrinking isn't checked.")
    return found


def check(db: Path) -> None:
    conn = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=60)
    found, counted = problems(conn), base_counts(conn) is not None
    conn.close()
    if found:
        raise Refused("Checks failed:\n- " + "\n- ".join(found))
    print(f"All {len(checks.FACTS)} facts hold" + (" and nothing shrank." if counted else "."))


def publish(db: Path, force: bool = False, skip_checks: bool = False) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        snapshot = Path(tmp) / "db.db"
        source = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=60)
        target = sqlite3.connect(snapshot)
        source.backup(target)  # one consistent copy, even mid-scrape
        source.close()

        try:
            base, latest = read_meta(target).get("data_release"), latest_tag()
            if base != latest and not force:
                raise Refused(
                    f"{db} was fetched from {base or 'no Release'}, but the latest Release is {latest}: someone "
                    "published since, and this would drop their additions. Fetch, scrape again, and publish; or "
                    "pass --force if this file already holds everything in " + latest + ".")
            found = problems(target)
            if found and not skip_checks:
                raise Refused("Checks failed, nothing published:\n- " + "\n- ".join(found))
            notes = summary(target, base_counts(target))
            tag = "data-" + datetime.now(timezone.utc).strftime("%Y-%m-%d-%H%M")
            published = checks.counts(target)
            stamp(target, tag, published)
            target.execute("VACUUM")
        finally:
            target.close()  # also when refused, or the temporary folder can't be removed (Windows)

        packed = Path(tmp) / ASSET
        with open(snapshot, "rb") as f, gzip.open(packed, "wb", compresslevel=9) as g:
            shutil.copyfileobj(f, g)

        gh("release", "create", tag, str(packed), "--title", f"Data {tag[5:]}", "--notes", notes, "--latest")
        print(f"Published {tag} ({packed.stat().st_size >> 20} MB compressed)\n{notes}")
    # The working file is now that Release too (plus anything a running scrape added since the snapshot), so
    # the next publish from it isn't refused, and its diff counts from what was published.
    conn = sqlite3.connect(db, timeout=60)
    stamp(conn, tag, published)
    conn.close()
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            out.write(f"tag={tag}\n")


def count(db: Path) -> None:
    conn = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    counts = [conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
              for table in ("playerTeam", "teamSeason", "specialTeam", "players")]
    counts.append(conn.execute("SELECT COALESCE(SUM(peak_value), 0) FROM players").fetchone()[0])
    print("/".join(map(str, counts)))
    conn.close()


def fetch(db: Path, tag: str | None = None) -> None:
    tag = tag or latest_tag()
    with tempfile.TemporaryDirectory() as tmp:
        gh("release", "download", tag, "--pattern", ASSET, "--dir", tmp)
        with gzip.open(Path(tmp) / ASSET, "rb") as g, open(db, "wb") as f:
            shutil.copyfileobj(g, f)
    conn = sqlite3.connect(db)
    stamp(conn, tag)  # Releases from before stamping existed don't carry it; counts are taken here
    conn.close()
    print(f"Wrote {db} from {tag} ({db.stat().st_size >> 20} MB)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("action", choices=["fetch", "check", "publish", "count"])
    parser.add_argument("--db", type=Path, default=DB)
    parser.add_argument("--tag", help="fetch: this data Release instead of the latest")
    parser.add_argument("--force", action="store_true", help="publish: even if a newer Release exists")
    parser.add_argument("--skip-checks", action="store_true", help="publish: even if checks fail")
    args = parser.parse_args()
    try:
        if args.action == "fetch":
            fetch(args.db, args.tag)
        elif args.action == "publish":
            publish(args.db, args.force, args.skip_checks)
        else:
            {"check": check, "count": count}[args.action](args.db)
    except subprocess.CalledProcessError as e:
        sys.exit(f"gh failed: {e.stderr.strip()}")
    except Refused as e:
        sys.exit(str(e))

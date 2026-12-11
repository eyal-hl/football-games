"""Move db.db through GitHub Releases. See docs/adr/0004-db-ships-as-a-release-asset.md.

    python scripts/db_release.py fetch      # download the latest data release into ./db.db (or --tag data-...)
    python scripts/db_release.py publish    # snapshot ./db.db and publish it as a new data release
    python scripts/db_release.py count      # what ./db.db holds, as one line (to tell if a scrape added anything)

Needs the `gh` CLI, signed in (or GH_TOKEN set, as in GitHub Actions).
`publish` takes a consistent snapshot, so it is safe while the scraper is writing.
Both stamp the file with its Release tag (the `meta` table, key `data_release`), which the API's /health shows.
"""
import argparse
import gzip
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


def gh(*args: str) -> str:
    return subprocess.run(["gh", *args, "--repo", REPO], check=True, capture_output=True, text=True).stdout


def summary(db: Path) -> str:
    """The release notes: how much the snapshot holds."""
    conn = sqlite3.connect(db)
    count = lambda sql: conn.execute(sql).fetchone()[0]
    notes = "\n".join([
        f"- Players: {count('SELECT COUNT(*) FROM players'):,}",
        f"- Squad Memberships: {count('SELECT COUNT(*) FROM playerTeam'):,}",
        f"- Teams: {count('SELECT COUNT(*) FROM teams'):,}",
        f"- Latest Season with Squads: {count('SELECT MAX(year) FROM playerTeam')}",
    ])
    conn.close()
    return notes


def stamp(conn: sqlite3.Connection, tag: str) -> None:
    """Record which Release this file is, inside the file itself."""
    conn.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)")
    conn.execute("INSERT OR REPLACE INTO meta VALUES ('data_release', ?)", (tag,))
    conn.commit()


def publish(db: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        snapshot = Path(tmp) / "db.db"
        source = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=60)
        target = sqlite3.connect(snapshot)
        source.backup(target)  # one consistent copy, even mid-scrape
        tag = "data-" + datetime.now(timezone.utc).strftime("%Y-%m-%d-%H%M")
        stamp(target, tag)
        target.execute("VACUUM")
        target.close()
        source.close()

        packed = Path(tmp) / ASSET
        with open(snapshot, "rb") as f, gzip.open(packed, "wb", compresslevel=9) as g:
            shutil.copyfileobj(f, g)

        gh("release", "create", tag, str(packed), "--title", f"Data {tag[5:]}",
           "--notes", summary(snapshot), "--latest")
        print(f"Published {tag} ({packed.stat().st_size >> 20} MB compressed)")


def count(db: Path) -> None:
    conn = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    counts = [conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
              for table in ("playerTeam", "teamSeason", "specialTeam", "players")]
    counts.append(conn.execute("SELECT COALESCE(SUM(peak_value), 0) FROM players").fetchone()[0])
    print("/".join(map(str, counts)))
    conn.close()


def fetch(db: Path, tag: str | None = None) -> None:
    tag = tag or gh("release", "view", "--json", "tagName", "--jq", ".tagName").strip()  # the latest
    with tempfile.TemporaryDirectory() as tmp:
        gh("release", "download", tag, "--pattern", ASSET, "--dir", tmp)
        with gzip.open(Path(tmp) / ASSET, "rb") as g, open(db, "wb") as f:
            shutil.copyfileobj(g, f)
    conn = sqlite3.connect(db)
    stamp(conn, tag)  # Releases from before stamping existed don't carry it
    conn.close()
    print(f"Wrote {db} from {tag} ({db.stat().st_size >> 20} MB)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("action", choices=["fetch", "publish", "count"])
    parser.add_argument("--db", type=Path, default=DB)
    parser.add_argument("--tag", help="fetch: this data Release instead of the latest")
    args = parser.parse_args()
    try:
        if args.action == "fetch":
            fetch(args.db, args.tag)
        else:
            {"publish": publish, "count": count}[args.action](args.db)
    except subprocess.CalledProcessError as e:
        sys.exit(f"gh failed: {e.stderr.strip()}")

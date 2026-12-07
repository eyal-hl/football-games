"""Snapshot of what db.db holds and how the scrape jobs are doing, as JSON files for the progress dashboard.

    python status.py OUT_DIR [--job "Name=path/to/log"]...

Opens db.db read-only. Each --job is a scrape log (stdout of `python main.py <steps>`); its
progress is read from the `===== step =====` headers and the scrapeLog table.
Writes overview.json, jobs.json, seasons.json and leagues.json into OUT_DIR.
"""
import argparse
import json
import os
import re
import sqlite3
from datetime import datetime, timezone

from const import DB_PATH

STEP_PREFIX = {"missing-squads": "squad", "refresh-squads": "refresh", "market-values": "value"}


def rows(db, sql, *args):
    cur = db.execute(sql, args)
    cols = [c[0] for c in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def one(db, sql, *args):
    return db.execute(sql, args).fetchone()[0]


def overview(db, now):
    latest = one(db, "SELECT max(year) FROM playerTeam")
    return [
        {"metric": "Players", "value": one(db, "SELECT count(*) FROM players")},
        {"metric": "Squad Memberships", "value": one(db, "SELECT count(*) FROM playerTeam")},
        {"metric": "Teams", "value": one(db, "SELECT count(*) FROM teams")},
        {"metric": "Leagues", "value": one(db, "SELECT count(*) FROM leagues")},
        {"metric": "Team-Seasons with a League", "value": one(db, "SELECT count(*) FROM teamSeason")},
        {"metric": "Team-Seasons missing a Squad", "value": one(db, """
            SELECT count(*) FROM teamSeason ts WHERE NOT EXISTS
            (SELECT 1 FROM playerTeam pt WHERE pt.team_id = ts.team_id AND pt.year = ts.year)""")},
        {"metric": "Players with a market value", "value": one(db, "SELECT count(peak_value) FROM players")},
        {"metric": "Latest Season with Squads", "value": latest},
        {"metric": "Teams with a Squad in the latest Season", "value": one(
            db, "SELECT count(DISTINCT team_id) FROM playerTeam WHERE year = ?", latest)},
        {"metric": "Snapshot taken", "value": now},
    ]


def seasons(db):
    by_year = {r["season"]: r for r in rows(db, """
        SELECT year AS season, count(*) AS team_seasons,
               sum(EXISTS (SELECT 1 FROM playerTeam pt WHERE pt.team_id = ts.team_id AND pt.year = ts.year))
                   AS with_squad
        FROM teamSeason ts GROUP BY year""")}
    squads = {r["season"]: r for r in rows(db, """
        SELECT year AS season, count(DISTINCT team_id) AS squads, count(*) AS memberships
        FROM playerTeam GROUP BY year""")}
    out = []
    for y in sorted(set(by_year) | set(squads)):
        t = by_year.get(y, {})
        s = squads.get(y, {})
        n, w = t.get("team_seasons", 0), t.get("with_squad", 0)
        out.append({"season": y, "team_seasons": n, "with_squad": w, "missing_squad": n - w,
                    "squads": s.get("squads", 0), "memberships": s.get("memberships", 0)})
    return out


def leagues(db):
    out = []
    for lg in rows(db, "SELECT league_id, name FROM leagues ORDER BY name"):
        lid = lg["league_id"]
        log = rows(db, "SELECT page, result FROM scrapeLog WHERE page LIKE ?", f"league:{lid}:%")
        years = [int(r["page"].rsplit(":", 1)[1]) for r in log]
        found = [y for y, r in zip(years, (r["result"] for r in log)) if r > 0]
        ts = rows(db, """
            SELECT count(*) AS n, min(year) AS first, max(year) AS last,
                   sum(EXISTS (SELECT 1 FROM playerTeam pt WHERE pt.team_id = ts.team_id AND pt.year = ts.year)) AS w
            FROM teamSeason ts WHERE league_id = ?""", lid)[0]
        out.append({
            "league_id": lid, "league": lg["name"],
            "sweep": "done" if any(r["result"] == 0 for r in log) or (years and min(years) <= 1960)
                     else ("in progress" if years else "not started"),
            "seasons_found": len(found),
            "first_season": ts["first"], "last_season": ts["last"],
            "team_seasons": ts["n"], "with_squad": ts["w"] or 0, "missing_squad": ts["n"] - (ts["w"] or 0),
        })
    return out


def job_rows(db, name, path):
    """One row per step of the job whose log is at `path`."""
    if not os.path.exists(path):
        return [{"job": name, "step": "(all)", "status": "queued", "done": None, "total": None, "last_line": ""}]
    text = open(path, encoding="utf-8", errors="replace").read()
    lines = [l for l in text.splitlines() if l.strip()]
    finished = any(l.startswith("Finished in") for l in lines)
    failed = "Traceback (most recent call last)" in text
    steps = re.findall(r"^===== (.+?) =====$", text, re.M) or ["(all)"]
    out = []
    for i, step in enumerate(steps):
        last = i == len(steps) - 1
        status = "done" if (not last or finished) else ("failed" if failed else "running")
        done = total = None
        m = re.findall(r"^(\d+) (?:Team-Seasons|Players' market values)", text.split(f"===== {step} =====")[-1], re.M) if step in STEP_PREFIX else []
        if m:
            total = int(m[0])
            done = min(total, one(db, "SELECT count(*) FROM scrapeLog WHERE page LIKE ?", f"{STEP_PREFIX[step]}:%"))
        elif step == "league-seasons":  # Leagues whose walk back through the Seasons has finished
            league_rows = leagues(db)
            total, done = len(league_rows), sum(r["sweep"] == "done" for r in league_rows)
        out.append({"job": name, "step": step, "status": status, "done": done, "total": total,
                    "last_line": lines[-1][:160] if last and lines else ""})
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("out")
    p.add_argument("--job", action="append", default=[], help="Name=path/to/log, in run order")
    a = p.parse_args()
    db = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, timeout=60)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    os.makedirs(a.out, exist_ok=True)
    jobs = [r for j in a.job for r in job_rows(db, *j.split("=", 1))]
    for name, data in [("overview", overview(db, now)), ("jobs", jobs), ("seasons", seasons(db)),
                       ("leagues", leagues(db))]:
        with open(os.path.join(a.out, f"{name}.json"), "w", encoding="utf-8") as f:
            json.dump({"rows": data, "meta": [{"label": "Snapshot taken", "value": now},
                                              {"label": "Made by", "value": "scraper/status.py"}]},
                      f, ensure_ascii=False, indent=1)
    print("Wrote", a.out, now)


if __name__ == "__main__":
    main()

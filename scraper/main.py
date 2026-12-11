"""Scrape Transfermarkt into db.db. Run from the scraper/ folder: python main.py <step>...

The steps are in steps.py, page parsing in pages.py, database writes in store.py,
and polite fetching in fetch.py. Every step is resumable or safe to re-run.
"""
import argparse
import sqlite3
import sys
from datetime import datetime

import steps
from const import DB_PATH
from fetch import Blocked, Fetcher
from store import Store

STEPS = {
    "squads": steps.squads,  # every current Team, walking back through its Seasons
    "league-winners": steps.league_winners,
    "specials": steps.specials,
    "league-seasons": steps.league_seasons,  # which League each Team was in, Season by Season
    "missing-squads": steps.missing_squads,
    "refresh-squads": steps.refresh_squads,  # re-scrape the latest 2 Seasons for late transfers
    "market-values": steps.market_values,  # peak market value of every Player since 2003 (about 14 hours)
    "refresh-values": steps.refresh_values,  # peak values again for active Players, once a month
    "honours": steps.honours,  # titles and awards of title winners and the best known (about 9 hours)
}

# A run where more than this share of pages was refused publishes nothing (see .github/workflows/refresh-data.yml).
MAX_REFUSED_SHARE = 0.05

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("steps", nargs="+", choices=STEPS)
    parser.add_argument("--hours", type=float, help="stop market-values or honours after this long (it resumes next run)")
    parser.add_argument("--league", help="only this League's id, e.g. to scrape a newly added one")
    parser.add_argument("--add-league", nargs=3, metavar=("NAME", "LEAGUE_ID", "LOGO_URL"),
                        help="add a League first (id is <slug>_<Transfermarkt code>, e.g. saudi_pro_league_SA1)")
    args = parser.parse_args()

    conn = sqlite3.connect(DB_PATH, timeout=60)
    store, fetch = Store(conn, only_league=args.league), Fetcher()
    if args.add_league:
        store.add_league(*args.add_league)
    start_time = datetime.now()
    try:
        for step in args.steps:
            print(f"===== {step} =====")
            if step in ("market-values", "honours"):
                STEPS[step](fetch, store, hours=args.hours)
            else:
                STEPS[step](fetch, store)
    except Blocked as e:
        store.commit()
        conn.close()
        sys.exit(f"Blocked by Transfermarkt: {e}")
    store.update_fame()
    print(f"Finished in {datetime.now() - start_time}: {fetch.pages} pages, {fetch.refused} refused")
    conn.close()
    if fetch.pages >= 50 and fetch.refused_share() > MAX_REFUSED_SHARE:
        sys.exit(f"{fetch.refused_share():.0%} of pages were refused (more than {MAX_REFUSED_SHARE:.0%})")

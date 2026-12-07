# Transfermarkt is the only data source, scraped into a committed SQLite file

> **Partly superseded by ADR 0004:** `db.db` is no longer committed. It ships as a GitHub Release asset.

All football data comes from scraping Transfermarkt HTML pages (`scraper/main.py`). There is no licensed API or feed. The scraper writes into a single SQLite file, `db.db`, at the repo root, and that file is committed to git. The backend reads it in read-only fashion through SQLAlchemy and aiosqlite.

A free source with squad history going back decades, plus a zero-ops database that ships with the code, made this the cheapest way to get a working game. The costs: `db.db` grows the git history every time the scraper runs. Transfermarkt's HTML structure can change and break the scraper. And IDs such as `team_id` and `league_id` are derived from Transfermarkt URL slugs, so they are not stable keys we control.

## Consequences

- Changing the data source means re-deriving every ID. Squads, Specials and the Front's presets (`Front/src/utils/defaultPresets.json`) all reference these slugs.
- The backend never writes to the database. Only the scraper and one-off scripts in `scraper/scripts.py` do.

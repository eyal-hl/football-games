# CLAUDE.md

Football Explorer: football trivia games (Grid Game, Connections Game, Chain Game, Who am I?, Who fits?) built on Transfermarkt squad history. Read `CONTEXT.md` for the domain vocabulary and `docs/adr/` for the decisions behind it.

## Layout

| Path | What it is |
| --- | --- |
| `db.db` | The SQLite database, the only data store (about 670k Squad Memberships). **Not in git**: it ships as a GitHub Release asset (ADR 0004). Get it with `python scripts/db_release.py fetch`; after a scrape, publish it with `python scripts/db_release.py publish`, which refuses if a newer Release exists (another writer) or `scraper/checks.py` finds a problem (a table shrank, a known fact broke; `check` runs them alone). `scripts/api_smoke.py [db]` asks the API real questions on a file. |
| `Back/` | FastAPI + async SQLAlchemy API. It's read-only over `db.db`. The flow is `routers/` → `services/` → `models/`, and `schemas/` holds the response shapes. `services/<resource>.py` holds plain `DataManager` query classes. **`services/teammates.py` is the only place the Teammates rule lives** (Connection, mass Connections, Path, and the `teammates_of` subquery the Grid uses), so reuse it rather than re-joining `playerTeam` on team and Season. **`services/criteria.py` owns Grid Criteria**: each kind is defined there once (as the set of Players satisfying it), with display names and images, behind `GET /games/grid/criteria?ref=kind:code`; `GET /games/grid/board?row=..&col=..` answers a whole board in one request, and `matching` answers any number of Criteria. Lists of Players come best-known first through `players.best_known_first`, which orders by `players.fame`. The scraper computes fame (`FAME_SQL` in `scraper/store.py`) after every run: the peak Transfermarkt market value (step `market-values`), or a career score (Seasons, plus `HONOUR_POINTS` for titles and awards and `CAP_POINTS` per cap) for careers before market values existed. A title Criterion goes by a Player's achievements page (`playerHonour`) where it has been read, and by being in the winning Squad otherwise. The frontend never maps types or rewrites image URLs. |
| `Front/` | React 18 + Vite + TypeScript, plain CSS modules on the tokens in `src/styles/tokens.css` (no component kit). **Read `Front/DESIGN.md` before changing how anything looks.** `src/api/` has every backend call (`client.ts`) and its shapes (`types.ts`); `src/components/` the shared pieces (player search, sticker, Criterion badge, career, sheet); `src/games/grid/`, `src/games/connections/`, `src/games/chain/`, `src/games/whoami/` and `src/games/whofits/` each game's page plus its pure, tested state module (`gridBoard.ts`, `connectionsGraph.ts`, `chain.ts`, `whoAmI.ts`, `whoFits.ts`; Who fits? draws Criteria from the default Grid Preset and plays `GET /games/grid/matching`), which the React components only render; `src/pages/` Home, `PlayerPage` (`/player/:id`: career, titles, managers and best-known Teammates from `GET /players/{id}/profile`; every career sheet links to it), and the two look-ups, `PlayersPage` (Squad search: filters that hold in one Season, `GET /player_teams/search`) and `CombosPage` (any number of Criteria, each in any Season, `GET /games/grid/matching`; its conditions live in the URL); `src/data/` `levels.ts` (Easy / Normal / Hard for Grid and Who fits?, judged by how many Stars can answer), the Grid Presets (`{type, code}` references), club colours, and `pools.ts` (the Stars / Well known / Deep cuts sizes the Chain and Who am I? draw random Players from, via `GET /players/well_known`). |
| `scraper/` | Transfermarkt scraper that writes `db.db`. Run it from `scraper/` as `python main.py <step>...`. `pages.py` turns Transfermarkt HTML into tuples (pure, tested against saved pages in `scraper/tests/pages/`), `store.py` owns the schema and every write, `fetch.py` fetches politely, and `steps.py` holds the steps: `squads` (every current Team, walking back to the latest Season we have), `league-winners`, `specials`, `league-seasons` (which League each Team was in, Season by Season), `missing-squads`, `refresh-squads` (re-scrapes the latest 2 Seasons to pick up late transfers), `market-values`, and `honours` (each title winner's and the best-known Players' achievements page into `playerHonour`, plus their senior national team and caps: who really won a title, and the awards that lift legends' fame). `--league ID` limits a run to one League; `--add-league NAME ID LOGO` adds a League first (Saudi Pro League was added this way). Steps are resumable through the `scrapeLog` table. `status.py OUT_DIR --job Name=log` snapshots what `db.db` holds and how scrape jobs are doing, as JSON for the progress dashboard. See ADR 0003 for what is covered. |
| `scripts/` | `db_release.py` (fetch or publish `db.db` through GitHub Releases; both stamp the file's own `meta` table with its Release tag, and `fetch --tag` takes an older one) and `setup_cloud.sh` (a one-time wizard that sets up Google Cloud and the GitHub variables the deploy workflow needs). |
| `Dockerfile`, `.github/workflows/deploy.yml` | Deployment. The Dockerfile builds `Front/`, then makes one Python image holding the API, `Front/dist` and `db.db`, in the repo's own layout under `/app`. The workflow runs every check on each push and PR. On `main` it also fetches the latest data Release, builds and smoke-tests the image, and deploys it to Cloud Run. It skips the deploy until `setup_cloud.sh` has set the `GCP_*` repo variables. New data only? Re-run the workflow by hand. |
| `Visualizer/` | Ad-hoc analysis notebooks over `db.db`. Untracked and not part of the app. |
| `selects_to_remember.txt` | Handy hand-written SQL queries against `db.db`. |

## Running things

Backend (port 80, auto-reload). `const.py` finds `db.db` and `Front/dist` relative to the repo, and the `FOOTBALL_DB` and `FOOTBALL_FRONT` env vars override them. A fresh clone needs `python scripts/db_release.py fetch` first:

```
cd Back
pip install -r requirements.txt
python main.py
```

Frontend dev server. It calls `http://localhost:80` in dev mode:

```
cd Front
npm install
npm run dev
```

Checks:

```
cd Back && pip install -r requirements-dev.txt && python -m pytest   # in-memory SQLite fixture, see tests/conftest.py
cd scraper && pip install -r requirements.txt && python -m pytest  # saved pages + fake fetch, no network
cd Front && npm test          # vitest; pure modules only (no DOM)
cd Front && npm run lint      # must pass with 0 warnings
cd Front && npm run build     # runs tsc, so type errors fail the build
```

The backend tests build a tiny hand-made world in `Back/tests/conftest.py`. Add rows there and test through the module's interface rather than against `db.db`.

Quick backend smoke test, without starting a server (from `Back/`):

```
python -c "import main; from fastapi.testclient import TestClient as T; print(T(main.app).get('/games/grid/all_answers', params=dict(type1='team', value1='real_madrid', type2='nationality', value2='Spain')).status_code)"
```

The full API docs are at `http://localhost/docs` while the backend is running. `GET /health` says what is running: the commit (`FOOTBALL_COMMIT`, set by the Dockerfile) and the data Release `db.db` carries.

## Gotchas

- **The frontend lives on GitHub Pages** (`eyal-hl.github.io/football-games`, the `pages` job in `deploy.yml`, built with `VITE_BASE` and `VITE_API_BASE`) and calls the Cloud Run API. `Back/guard.py` refuses other websites' browsers and rate-limits each IP (Cloud Run runs one instance, so the in-memory buckets see everything); add new frontend origins to `ALLOWED_ORIGINS`.
- **Share buttons copy the site's own link** (`components/share.ts`). `/s/<route>?<query>` on the API (`services/previews.py`) still serves a page with per-link preview tags for chat apps, but links don't use it, because its run.app address looks foreign.
- **Watching production.** `GET /health` gives the commit and data Release. On Cloud Run the API logs JSON (`Back/logs.py`: one line a request with its route pattern, status and ms, joined to Cloud Run's request log by trace; tracebacks reach Error Reporting). Sentry reports crashes from the API (`Back/error_reports.py`) and the site (`components/errorReports.ts`, loaded only when set), once the `SENTRY_DSN_API` and `SENTRY_DSN_SITE` repo variables are set; neither sends IPs, headers or cookies. An uptime check emails when `/health` fails for 10 minutes (`scripts/setup_uptime.sh`, re-run with the new host after a domain move).
- **Your stats** live only in the browser (`src/data/stats.ts`, recorded by `useResult` when a game ends). Page views go to GoatCounter only once the `GOATCOUNTER_CODE` repo variable is set. Analytics events (`components/track.ts`) count game starts and results, shares, key actions, and failures (`error/api/...`, `error/crash`).
- **The site installs as an app** (`public/manifest.webmanifest`, `public/sw.js`): the service worker is network-first and only falls back to the last page it saw when offline.
- **Cloud Run redirects page visits to GitHub Pages** (`FOOTBALL_SITE`, set by `deploy.yml`); without it, it serves the frontend itself. The backend serves `Front/dist` (built by `npm run build`, or by the Dockerfile) and answers every unknown path with `index.html`, for client-side routes. In development, use the Vite server instead.
- Data and code deploy separately. A deploy takes the code at the commit and the **latest data Release**, so committing never ships data. Publish a Release first.
- Use the `CONTEXT.md` terms in code and prose. In the UI, words follow how fans talk ("slot", "players who fit"); see `Front/DESIGN.md`.
- `.claude/launch.json` defines `backend` (port 80) and `frontend` (Vite, port 5173) for previewing the app.
- When Transfermarkt replaces a League's competition (Argentina: AR1N ended in 2023, ARG1 since 2024), add it to `pages.SUCCESSORS` so the League keeps its id and its later Seasons are read from the new pages.
- A Team's League is per Season: `teamSeason(team_id, year, league_id)`. `teams.league_id` is only the *current* League. Join `teamSeason` for anything Season-specific.
- In the database and the API, `year` means **Season**: the season's start year (2023 means 2023/24). For calendar-year Leagues (Brazil, MLS, Argentina) it is the year *before* (2024 means the 2025 season).
- IDs are Transfermarkt URL slugs (`real_madrid`, `premier_league_GB1`). `player_id` is Transfermarkt's numeric player ID.
- Running the scraper hits Transfermarkt with a 1-second delay between requests and takes hours. Don't run it casually.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues (`eyal-hl/football-games`), managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

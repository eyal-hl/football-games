# CLAUDE.md

Football Explorer: football trivia games (Grid Game, Connections Game, Chain Game) built on Transfermarkt squad history. Read `CONTEXT.md` for the domain vocabulary and `docs/adr/` for the decisions behind it.

## Layout

| Path | What it is |
| --- | --- |
| `db.db` | The SQLite database. It's committed, it's the only data store, and it's about 525k Squad Memberships. See ADR 0001. |
| `Back/` | FastAPI + async SQLAlchemy API. It's read-only over `db.db`. The flow is `routers/` → `services/` → `models/`, and `schemas/` holds the response shapes. `services/<resource>.py` holds plain `DataManager` query classes. **`services/teammates.py` is the only place the Teammates rule lives** (Connection, mass Connections, Path, and the `teammates_of` subquery the Grid uses), so reuse it rather than re-joining `playerTeam` on team and Season. **`services/criteria.py` owns Grid Criteria**: each kind is defined there once (as the set of Players satisfying it), with display names and images, behind `GET /games/grid/criteria?ref=kind:code`; `GET /games/grid/board?row=..&col=..` answers a whole board in one request. The frontend never maps types or rewrites image URLs. |
| `Front/` | React 18 + Vite + TypeScript, plain CSS modules on the tokens in `src/styles/tokens.css` (no component kit). **Read `Front/DESIGN.md` before changing how anything looks.** `src/api/` has every backend call (`client.ts`) and its shapes (`types.ts`); `src/components/` the shared pieces (player search, sticker, Criterion badge, career, sheet); `src/games/grid/`, `src/games/connections/` and `src/games/chain/` each game's page plus its pure, tested state module (`gridBoard.ts`, `connectionsGraph.ts`, `chain.ts`), which the React components only render; `src/data/` the Grid Presets (`{type, code}` references), club colours, and the famous Players the Chain picks random pairs from. |
| `scraper/` | Transfermarkt scraper that writes `db.db`. Run it from `scraper/` as `python main.py <step>...`. `pages.py` turns Transfermarkt HTML into tuples (pure, tested against saved pages in `scraper/tests/pages/`), `store.py` owns the schema and every write, `fetch.py` fetches politely, and `steps.py` holds the steps: `squads` (every current Team, walking back to the latest Season we have), `league-winners`, `specials`, `league-seasons` (which League each Team was in, Season by Season), `missing-squads`, `refresh-squads` (re-scrapes the latest 2 Seasons to pick up late transfers). Steps are resumable through the `scrapeLog` table. `status.py OUT_DIR --job Name=log` snapshots what `db.db` holds and how scrape jobs are doing, as JSON for the progress dashboard. See ADR 0003 for what is covered. |
| `Visualizer/` | Ad-hoc analysis notebooks over `db.db`. Untracked and not part of the app. |
| `selects_to_remember.txt` | Handy hand-written SQL queries against `db.db`. |

## Running things

Backend (port 80, auto-reload). Run it from `Back/`, because `const.py` resolves `../db.db` only when the working directory is named `Back`:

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
cd scraper && python -m pytest  # saved pages + fake fetch, no network
cd Front && npm test          # vitest; pure modules only (no DOM)
cd Front && npm run lint      # must pass with 0 warnings
cd Front && npm run build     # runs tsc, so type errors fail the build
```

The backend tests build a tiny hand-made world in `Back/tests/conftest.py`. Add rows there and test through the module's interface rather than against `db.db`.

Quick backend smoke test, without starting a server (from `Back/`):

```
python -c "import main; from fastapi.testclient import TestClient as T; print(T(main.app).get('/games/grid/all_answers', params=dict(type1='team', value1='real_madrid', type2='nationality', value2='Spain')).status_code)"
```

The full API docs are at `http://localhost/docs` while the backend is running.

## Gotchas

- **Production serves the frontend from the backend.** After `npm run build`, copy `Front/dist/assets/*` into `Back/static/` and `Front/dist/index.html` into `Back/templates/`. Nothing automates this, so the committed `Back/static` bundle can be older than `Front/src`.
- Use the `CONTEXT.md` terms in code and prose. In the UI, words follow how fans talk ("slot", "players who fit"); see `Front/DESIGN.md`.
- `.claude/launch.json` defines `backend` (port 80) and `frontend` (Vite, port 5173) for previewing the app.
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

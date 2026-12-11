# Football data and user data live in separate stores and never join

Accounts bring data that can't be rebuilt from Transfermarkt: people's results, saved Players and custom rounds. It gets its own store, Postgres on Neon (Frankfurt, next to the API in `europe-west1`). Football data stays where ADR 0004 put it: a read-only SQLite file baked into the API image, rebuilt only by the sync job.

The two have opposite lives. Football data is public, replaced as a whole each week, and safe to lose. User data is private, changes row by row, grows forever, and must never be lost. So they never share a database, a transaction or a join.

- User data points at football things by id only (`player_id`, Team and League slugs). These are soft references: an id that disappears after a refresh shows as "no longer in the data", never as an error.
- Each saved result records the data Release it was played on.
- New code goes under `Back/accounts/` with its own models, services, routers and Alembic `migrations/`. `accounts` may call football services (to name a saved `player_id`); football code never imports `accounts`. Each side has its own SQLAlchemy engine.
- Users get our own `users.id`. The sign-in provider's subject is a column, so changing providers never rewrites other tables. No emails are stored.
- Crowd data (anonymous pick counts, if we build it) is a third kind: Postgres, its own `play` schema, no user ids, and read back by the API as a ranking held in memory, never joined to SQLite. It is parked until accounts are live.

## Considered Options

- **Postgres for everything**: loses ADR 0004's "code and data roll forward and back as one image", and a weekly bulk reload of 670k rows into a live database is riskier than swapping a file.
- **SQLite on a persistent disk for user data**: Cloud Run's disk vanishes with the instance.
- **Firestore, Cloudflare D1**: tie the app to one cloud. Plain Postgres runs anywhere and reuses SQLAlchemy.
- **Cloud SQL**: costs money every month; Neon's free plan fits.

## Consequences

- For the first time losing data is possible: a nightly `pg_dump` to a private bucket (never GitHub Actions artifacts, which are public on this repo), with one test restore before launch. Neon's own restore window is only 6 hours.
- Migrations are expand, then contract, so the previous revision keeps working during a rollout. Changes under `Back/accounts/migrations/` go through a pull request so CI runs them against a throwaway Postgres first. A staging environment arrives with the first migration, not before.
- Neon sleeps after 5 idle minutes, so the first signed-in call after a quiet spell waits for a cold start. Anything that writes often must batch, or it keeps Neon awake past its free hours.
- Local development uses a Neon `dev` branch or a natively installed Postgres, not Docker (Docker Desktop crashes WSL on the main dev machine).

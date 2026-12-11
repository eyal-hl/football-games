# One API service and one sync job that publishes only what passes its checks

The system stays a modular monolith: one FastAPI service on Cloud Run (football, accounts and later play modules) and one sequential, resumable sync job. No microservices and no message broker.

The sync job is `refresh-data.yml` on GitHub Actions, weekly. Transfermarkt allows about one request a second and `scraper/fetch.py` won't go faster, so more workers would scrape no faster and get blocked sooner. `scrapeLog` already makes every step resumable, so a big backlog spreads over several weekly runs.

Before the job runs unwatched, it gets three things:

- **A single writer.** The run records the Release it started from and publishes only if that is still the latest. A second writer (a scrape on a PC while the Monday run is going) then fails loudly instead of silently dropping the other's additions.
- **Quality checks.** No table shrinks, a dozen known facts still hold (a famous Squad, a title winner, a Player's career), the share of failed or unparsed pages stays low (catching a block or an HTML change), and the backend smoke queries pass against the new file. Any failure publishes nothing; the site keeps the last good data.
- **A pinned deploy.** The deploy takes the exact tag the job published (`db_release.py fetch --tag`), not "whatever is latest".

## Considered Options

- **Fan-out workers with a queue**: politeness caps throughput, not compute.
- **Pub/Sub, Cloud Tasks or Cloudflare Queues for events**: there are five events (schedule fires, snapshot published, deploy succeeded, run failed, game finished) and GitHub Actions plus plain HTTP carry them all. If a slow background task ever appears, a Postgres `jobs` table with `FOR UPDATE SKIP LOCKED` comes first.
- **A self-hosted Actions runner on a home PC** (if Transfermarkt blocks GitHub's IPs): on a public repo a fork's pull request can run code on it. The fallback is the same commands under Windows Task Scheduler.

## Consequences

- Pipeline orchestration is tied to GitHub, which already hosts the code and the data.
- Rollback is moving Cloud Run traffic to the previous revision, or deploying an older data tag.
- A publish from a PC is checked the same way. A file that was never fetched or published since stamping
  began carries no Release, so its first publish needs `--force` (or a fresh `fetch` to scrape on top of).
- Transfermarkt refusing 5 pages in a row (403, 429, 503, no connection) stops the run as blocked; more than
  5% refused pages fails it. A page that doesn't exist (404) is neither.

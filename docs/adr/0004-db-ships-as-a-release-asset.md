# db.db ships as a GitHub Release asset, not in git

`db.db` outgrew GitHub's 100 MB file limit (about 108 MB after the 2026 Season scrape), so it can no longer be pushed. It is now untracked. Whoever runs the scraper publishes a snapshot with `python scripts/db_release.py publish`: a consistent copy, vacuumed and gzipped (about 28 MB), attached to a new `data-YYYY-MM-DD-HHMM` Release. Fresh clones, CI and the Docker build get it with `python scripts/db_release.py fetch`, which takes the latest Release.

This replaces the "committed to git" half of ADR 0001. SQLite is still the only data store, it is still read-only for the backend, and the scraper still writes it locally.

## Considered Options

- **Git LFS**: the free tier allows 1 GB of storage and bandwidth, which a few dozen data updates (plus every CI checkout) would exhaust. It also keeps every version forever.
- **Object storage (S3, R2, GCS)**: clean, but it means another account and more credentials for a file that only changes when the scraper runs.

## Consequences

- Code and data version separately. A deploy combines the code at a commit with the latest data Release, so publishing new data needs a re-run of the deploy workflow, not a commit.
- Old data versions stay downloadable as Releases. Delete old ones by hand if they pile up.
- `db.db` stays in git history up to this change (82 MB at most per version), so the clone size does not shrink.

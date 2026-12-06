# Coverage is "every Team-Season in a scraped League", and League is per Season

Originally a Team got one League forever (the one it was in when first scraped), and only Teams in a League at scrape time had their history collected. As a result, relegated clubs' old Seasons counted under their current League, and clubs that had since dropped out had no Squads at all.

We now scrape each League's team list Season by Season (`teamSeason`) and collect the Squad of every Team-Season found there. The League Criterion, Player history and league listings all use the League of that Season.

## Considered Options

- **Every Season of every Team ever in a scraped League**: this follows each Team down into unscraped divisions. Rejected because the number of pages grows without limit, roughly 65 per extra Team, which means days of scraping.
- **Keep one League per Team and only add the missing Teams**: rejected because it leaves the League Criterion wrong for every promoted or relegated club.

## Consequences

- Coverage is uneven. Teams that are in a scraped League today still have Squads for their lower-division Seasons, from the older "walk back every Season" scrape, while newly discovered Teams only have their scraped-League Seasons. Teammates and Paths through lower divisions are therefore partial. A Team-Season with no `teamSeason` row satisfies no League Criterion.
- Transfermarkt silently serves the current Season for a Season before a League existed. The scraper detects this through the `saison_id` in team links and stops walking back.

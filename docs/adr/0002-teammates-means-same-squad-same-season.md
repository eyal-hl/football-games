# Teammates means "same Squad, same Season", not "played together"

Two Players count as Teammates if they were registered in the same Team's Squad in the same Season. Squad lists are the only per-season data the scraper collects. Match lineups and minutes played are not collected. So the Grid Game's Player Criterion, Connections and Paths all count a third-choice goalkeeper who never played as a Teammate of everyone in that Squad.

Getting stricter "played together" semantics would need appearance-level data. That is roughly 10–40× more pages to scrape per Squad, and the schema would need a new table. Until that is done, don't "fix" queries to require shared appearances.

"""Checks a db.db must pass before it is published (scripts/db_release.py runs them; see ADR 0006).

- Nothing shrinks: the scraper only adds rows, so fewer rows than the Release it started from means
  something went wrong. playerHonour is the exception: a Player's achievements are replaced whenever their
  page is read again, so it may lose a little.
- Facts we know still hold: a few famous Squads, titles, values and careers. If Transfermarkt changes its
  HTML and the parser quietly reads nothing, or the wrong thing, these break.
"""
import sqlite3
from typing import Dict, List, Optional

COUNTED = ("leagues", "teams", "players", "playerTeam", "teamSeason", "specials", "specialTeam",
           "playerHonour")
MAY_SHRINK = {"playerHonour": 0.01}  # by up to this share

MESSI, RONALDO, INIESTA, HENRY = 28003, 8198, 7600, 3207

# (what should hold, SQL whose single value is truthy when it does)
FACTS = [
    ("Messi is in Barcelona's 2010 Squad",
     f"SELECT 1 FROM playerTeam WHERE player_id = {MESSI} AND team_id = 'fc_barcelona' AND year = 2010"),
    ("Ronaldo played for Manchester United (2007) and Real Madrid (2012)",
     f"""SELECT COUNT(*) = 2 FROM playerTeam WHERE player_id = {RONALDO}
         AND ((team_id = 'manchester_united' AND year = 2007) OR (team_id = 'real_madrid' AND year = 2012))"""),
    ("Iniesta is in Barcelona's 2008 Squad",
     f"SELECT 1 FROM playerTeam WHERE player_id = {INIESTA} AND team_id = 'fc_barcelona' AND year = 2008"),
    ("Henry is French", f"SELECT nationality = 'France' FROM players WHERE player_id = {HENRY}"),
    ("Bayern's 2012 Squad has 20 to 60 Players",
     "SELECT COUNT(*) BETWEEN 20 AND 60 FROM playerTeam WHERE team_id = 'fc_bayern_munchen' AND year = 2012"),
    ("The Premier League had 20 Teams in 2023",
     "SELECT COUNT(*) = 20 FROM teamSeason WHERE league_id = 'premier_league_GB1' AND year = 2023"),
    ("Real Madrid won the Champions League in 2016/17",
     """SELECT 1 FROM specialTeam WHERE special_id = 'uefa_champions_league_winner'
        AND team_id = 'real_madrid' AND year = 2016"""),
    ("Messi's peak market value is at least €100m",
     f"SELECT peak_value >= 100000000 FROM players WHERE player_id = {MESSI}"),
    ("Messi has at least 50 titles and awards",
     f"SELECT COUNT(*) >= 50 FROM playerHonour WHERE player_id = {MESSI}"),
    ("Messi plays for Argentina, with 100+ caps",
     f"SELECT national_team = 'argentinien' AND caps >= 100 FROM players WHERE player_id = {MESSI}"),
    ("Every League has at least 10 Teams in its latest Season",
     """SELECT EXISTS (SELECT 1 FROM leagues) AND NOT EXISTS (SELECT 1 FROM leagues l WHERE (SELECT COUNT(*) FROM teamSeason t
          WHERE t.league_id = l.league_id AND t.year = (SELECT MAX(year) FROM teamSeason u
          WHERE u.league_id = l.league_id)) < 10)"""),
    ("At least 80% of Players have a fame score",
     "SELECT 1.0 * SUM(fame > 0) / COUNT(*) >= 0.8 FROM players"),
]


def counts(conn: sqlite3.Connection) -> Dict[str, int]:
    return {table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in COUNTED}


def problems(conn: sqlite3.Connection, before: Optional[Dict[str, int]]) -> List[str]:
    """What is wrong with this database, given the counts of the Release it started from (None: unknown,
    so only the facts are checked). An empty list means it may be published."""
    found = []
    if before:
        now = counts(conn)
        for table, was in before.items():
            floor = was * (1 - MAY_SHRINK.get(table, 0))
            if now.get(table, 0) < floor:
                found.append(f"{table} shrank from {was:,} to {now.get(table, 0):,} rows")
    for fact, sql in FACTS:
        try:
            holds = conn.execute(sql).fetchone()
        except sqlite3.Error as e:
            found.append(f"{fact}: {e}")
            continue
        if not holds or not holds[0]:
            found.append(f"No longer true: {fact}")
    return found


def diff(before: Optional[Dict[str, int]], after: Dict[str, int]) -> str:
    """What a Release adds, for its notes: one line per table that changed."""
    if not before:
        return "No counts for the previous Release, so no diff."
    lines = [f"- {table}: {after[table] - before.get(table, 0):+,} ({after[table]:,})"
             for table in COUNTED if after.get(table, 0) != before.get(table, 0)]
    return "\n".join(lines) or "No rows added."

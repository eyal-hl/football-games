"""db.db as the scraper sees it: the schema, what to write, and what has been done.

All writes are INSERT OR IGNORE (or REPLACE where noted), so re-running a step never removes data.
"""
import sqlite3
from typing import Iterable, List, Optional, Tuple

from unidecode import unidecode

from pages import Membership, Player, Team

SCHEMA = """
CREATE TABLE IF NOT EXISTS leagues (
    name TEXT UNIQUE,
    league_id TEXT UNIQUE PRIMARY KEY,
    img_ref TEXT
);
CREATE TABLE IF NOT EXISTS teams (
    name TEXT UNIQUE,
    league_id TEXT,          -- the League of the Team's latest known Season
    ref TEXT,
    team_id TEXT UNIQUE PRIMARY KEY,
    img_ref TEXT
);
CREATE TABLE IF NOT EXISTS players (
    player_id INTEGER UNIQUE PRIMARY KEY,
    name TEXT,
    name_unaccented TEXT,
    img_ref TEXT,
    birth_date DATE,
    nationality TEXT,
    ref TEXT,
    fame INTEGER DEFAULT 0,  -- how well known, for ranking; set by Store.update_fame()
    peak_value INTEGER       -- highest Transfermarkt market value in euros; NULL if never scraped or none
);
CREATE TABLE IF NOT EXISTS playerTeam (
    player_id INTEGER,
    year INTEGER,
    player_number INTEGER,
    team_id TEXT,
    age_at_club INTEGER,
    position TEXT,
    PRIMARY KEY (player_id, year, team_id),
    FOREIGN KEY (player_id) REFERENCES players(player_id),
    FOREIGN KEY (team_id) REFERENCES teams(team_id)
);
CREATE INDEX IF NOT EXISTS playerTeam_team_year ON playerTeam (team_id, year);
CREATE TABLE IF NOT EXISTS teamSeason (
    team_id TEXT,
    year INTEGER,
    league_id TEXT,
    PRIMARY KEY (team_id, year),
    FOREIGN KEY (team_id) REFERENCES teams(team_id),
    FOREIGN KEY (league_id) REFERENCES leagues(league_id)
);
CREATE TABLE IF NOT EXISTS specials (
    name TEXT UNIQUE,
    special_id TEXT UNIQUE PRIMARY KEY,
    ref TEXT,
    img_ref TEXT,
    type TEXT
);
CREATE TABLE IF NOT EXISTS specialTeam (
    special_id TEXT,
    year INTEGER,
    team_id TEXT,
    PRIMARY KEY (special_id, year, team_id),
    FOREIGN KEY (special_id) REFERENCES specials(special_id),
    FOREIGN KEY (team_id) REFERENCES teams(team_id)
);
CREATE TABLE IF NOT EXISTS scrapeLog (   -- pages already scraped, so every step can resume
    page TEXT PRIMARY KEY,
    result INTEGER
);
"""


# The big five Leagues: a first-team Season there counts three times.
BIG_LEAGUES = ("premier_league_GB1", "primera_division_ES1", "serie_a_IT1", "bundesliga_L1", "ligue_1_FR1")

# Fame, for ranking Players: mainly the peak Transfermarkt market value, in thousands of euros (Messi's
# EUR 180m peak is 180000). Market values only exist from about 2004, so for older careers (and Players
# not scraped yet) a career score stands in: Seasons in a first-team shirt (numbers 1-23, so regulars beat
# long-serving reserves), 3000 each in the big five Leagues and 1000 elsewhere, plus every Season as a
# tie-break. It counts half, so a long solid career (Milner: ~69000 -> 34500) stays below real stars.
FAME_SQL = f"""
UPDATE players SET fame = MAX(COALESCE(peak_value, 0) / 1000, COALESCE((
    SELECT SUM(CASE WHEN pt.player_number BETWEEN 1 AND 23
                    THEN CASE WHEN ts.league_id IN {BIG_LEAGUES} THEN 3000 ELSE 1000 END
                    ELSE 0 END) + COUNT(*)
    FROM playerTeam pt
    LEFT JOIN teamSeason ts ON ts.team_id = pt.team_id AND ts.year = pt.year
    WHERE pt.player_id = players.player_id), 0) / 2)
"""

# Market values start in about 2004; Players in a first-team shirt in a scraped League since then can have one.
FIRST_VALUED_SEASON = 2003


class Store:
    def __init__(self, conn: sqlite3.Connection, only_league: Optional[str] = None):
        self.conn = conn
        self.only_league = only_league  # scrape just this League (a newly added one)
        conn.executescript(SCHEMA)
        columns = {row[1] for row in conn.execute("PRAGMA table_info(players)")}
        for column, kind in (("fame", "INTEGER DEFAULT 0"), ("peak_value", "INTEGER")):
            if column not in columns:  # databases made before the column existed
                conn.execute(f"ALTER TABLE players ADD COLUMN {column} {kind}")
        conn.execute("CREATE INDEX IF NOT EXISTS players_fame ON players (fame)")

    def _one(self, sql: str, *args):
        row = self.conn.execute(sql, args).fetchone()
        return row[0] if row else None

    def commit(self):
        self.conn.commit()

    def update_fame(self):
        """Recompute every Player's fame from their Squad Memberships (a few seconds)."""
        self.conn.execute(FAME_SQL)
        self.conn.commit()

    def set_peak_value(self, player_id: int, value: Optional[int]):
        self.conn.execute("UPDATE players SET peak_value = ? WHERE player_id = ?", (value, player_id))

    def value_candidates(self, since: int = FIRST_VALUED_SEASON) -> List[int]:
        """Players who wore a first-team shirt in a scraped League since `since`, best-known first."""
        return [row[0] for row in self.conn.execute("""
            SELECT p.player_id FROM players p WHERE p.player_id IN (
                SELECT pt.player_id FROM playerTeam pt
                JOIN teamSeason ts ON ts.team_id = pt.team_id AND ts.year = pt.year
                WHERE pt.year >= ? AND pt.player_number BETWEEN 1 AND 23)
            ORDER BY p.fame DESC, p.player_id""", (since,))]

    def active_players(self, limit: int = 2000) -> List[int]:
        """The best-known Players in a first-team shirt in a scraped League lately, whose value still moves."""
        return [row[0] for row in self.conn.execute("""
            SELECT p.player_id FROM players p WHERE p.player_id IN (
                SELECT pt.player_id FROM playerTeam pt
                JOIN teamSeason ts ON ts.team_id = pt.team_id AND ts.year = pt.year
                WHERE pt.year >= (SELECT MAX(year) FROM teamSeason) - 1 AND pt.player_number BETWEEN 1 AND 23)
            ORDER BY p.fame DESC LIMIT ?""", (limit,))]

    # ---------- reading ----------

    def leagues(self) -> List[Tuple[str, str]]:
        """(name, league_id) for every League we scrape, or only the one this run is limited to."""
        if self.only_league:
            return self.conn.execute("SELECT name, league_id FROM leagues WHERE league_id = ?",
                                     (self.only_league,)).fetchall()
        return self.conn.execute("SELECT name, league_id FROM leagues").fetchall()

    def add_league(self, name: str, league_id: str, img_ref: str):
        self.conn.execute("INSERT OR IGNORE INTO leagues (name, league_id, img_ref) VALUES (?, ?, ?)",
                          (name, league_id, img_ref))
        self.conn.commit()

    def specials(self) -> List[Tuple[str, str, str]]:
        """(special_id, ref, type) for every Special."""
        return self.conn.execute("SELECT special_id, ref, type FROM specials").fetchall()

    def latest_season(self, team_id: Optional[str] = None) -> Optional[int]:
        """The latest Season with a Squad, for one Team or overall."""
        if team_id is None:
            return self._one("SELECT max(year) FROM playerTeam")
        return self._one("SELECT max(year) FROM playerTeam WHERE team_id = ?", team_id)

    def latest_league_season(self) -> Optional[int]:
        return self._one("SELECT max(year) FROM teamSeason")

    def team_exists(self, team_id: str) -> bool:
        return self._one("SELECT 1 FROM teams WHERE team_id = ?", team_id) is not None

    def squad_size(self, team_id: str, year: int) -> int:
        return self._one("SELECT count(*) FROM playerTeam WHERE team_id = ? AND year = ?", team_id, year)

    def team_seasons_without_squad(self) -> List[Tuple[str, int, str]]:
        """(team_id, year, ref) for every Team-Season in teamSeason with no Squad Memberships, newest first."""
        return self.conn.execute("""
            SELECT ts.team_id, ts.year, t.ref FROM teamSeason ts JOIN teams t ON t.team_id = ts.team_id
            WHERE NOT EXISTS (SELECT 1 FROM playerTeam pt WHERE pt.team_id = ts.team_id AND pt.year = ts.year)
            ORDER BY ts.year DESC, ts.team_id""").fetchall()

    def team_seasons_since(self, first: int) -> List[Tuple[str, int, str]]:
        """(team_id, year, ref) for every Team-Season from `first` on, in teamSeason or with a Squad."""
        return self.conn.execute("""
            SELECT ts.team_id, ts.year, t.ref FROM (
                SELECT team_id, year FROM teamSeason WHERE year >= ?
                UNION SELECT team_id, year FROM playerTeam WHERE year >= ?
            ) ts JOIN teams t ON t.team_id = ts.team_id
            ORDER BY ts.year DESC, ts.team_id""", (first, first)).fetchall()

    # ---------- the scrape log ----------

    def logged(self, page: str) -> Optional[int]:
        """The result recorded for a page, or None if it hasn't been scraped."""
        return self._one("SELECT result FROM scrapeLog WHERE page = ?", page)

    def log(self, page: str, result: int):
        self.conn.execute("INSERT OR REPLACE INTO scrapeLog (page, result) VALUES (?, ?)", (page, result))

    # ---------- writing ----------

    def add_teams(self, teams: Iterable[Team]):
        self.conn.executemany(
            "INSERT OR IGNORE INTO teams (name, league_id, ref, team_id, img_ref) VALUES (?, ?, ?, ?, ?)", teams)

    def add_squad(self, players: Iterable[Player], memberships: Iterable[Membership]):
        self.conn.executemany(
            """INSERT OR IGNORE INTO players (player_id, name, name_unaccented, img_ref, birth_date, nationality, ref)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            [(p.player_id, p.name, unidecode(p.name or ""), p.img_ref, p.birth_date, p.nationality, p.ref)
             for p in players])
        self.conn.executemany(
            """INSERT OR IGNORE INTO playerTeam (player_id, year, player_number, team_id, age_at_club, position)
               VALUES (?, ?, ?, ?, ?, ?)""", memberships)

    def add_team_seasons(self, league_id: str, year: int, team_ids: Iterable[str]):
        self.conn.executemany("INSERT OR REPLACE INTO teamSeason (team_id, year, league_id) VALUES (?, ?, ?)",
                              [(t, year, league_id) for t in team_ids])

    def set_current_leagues(self):
        """A Team's `league_id` is the League of its latest known Season."""
        self.conn.execute("""
            UPDATE teams SET league_id = (
                SELECT ts.league_id FROM teamSeason ts WHERE ts.team_id = teams.team_id ORDER BY ts.year DESC LIMIT 1)
            WHERE EXISTS (SELECT 1 FROM teamSeason ts WHERE ts.team_id = teams.team_id)""")

    def add_special(self, name: str, special_id: str, ref: str, img_ref: str, type_: str):
        self.conn.execute("INSERT OR IGNORE INTO specials (name, special_id, ref, img_ref, type) VALUES (?, ?, ?, ?, ?)",
                          (name, special_id, ref, img_ref, type_))

    def add_special_teams(self, special_id: str, seasons: Iterable[Tuple[int, str]]):
        """seasons: (year, team_id) pairs."""
        self.conn.executemany("INSERT OR IGNORE INTO specialTeam (special_id, year, team_id) VALUES (?, ?, ?)",
                              [(special_id, year, team_id) for year, team_id in seasons])

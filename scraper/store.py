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
    ref TEXT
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


class Store:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn
        conn.executescript(SCHEMA)

    def _one(self, sql: str, *args):
        row = self.conn.execute(sql, args).fetchone()
        return row[0] if row else None

    def commit(self):
        self.conn.commit()

    # ---------- reading ----------

    def leagues(self) -> List[Tuple[str, str]]:
        """(name, league_id) for every League we scrape."""
        return self.conn.execute("SELECT name, league_id FROM leagues").fetchall()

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

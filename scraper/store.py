"""db.db as the scraper sees it: the schema, what to write, and what has been done.

All writes are INSERT OR IGNORE (or REPLACE where noted), so re-running a step never removes data.
"""
import sqlite3
from typing import Iterable, List, Optional, Tuple

from unidecode import unidecode

from pages import Honour, Membership, NationalTeam, Player, Team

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
    peak_value INTEGER,      -- highest Transfermarkt market value in euros; NULL if never scraped or none
    honours_known INTEGER DEFAULT 0,  -- 1 once their achievements page is in playerHonour (even if empty)
    national_team TEXT,      -- senior national team slug, e.g. 'argentinien'; NULL if none or not read yet
    national_name TEXT,      -- e.g. 'Argentina'
    caps INTEGER,            -- senior caps for it
    national_known INTEGER DEFAULT 0  -- 1 once national_team has been read (even if none)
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
CREATE TABLE IF NOT EXISTS playerHonour (  -- titles and awards from each Player's achievements page
    player_id INTEGER,
    honour TEXT,             -- Transfermarkt's trophy id, e.g. 'erfolge/13' (Serie A), 'titel/676' (Ballon d'Or)
    name TEXT,
    year INTEGER,            -- the Season it was won
    team_id TEXT,            -- the club it was won with, '' for none
    PRIMARY KEY (player_id, honour, year, team_id),
    FOREIGN KEY (player_id) REFERENCES players(player_id)
);
CREATE INDEX IF NOT EXISTS playerHonour_honour ON playerHonour (honour);
CREATE TABLE IF NOT EXISTS specialHonour (  -- which honours a title Special is, e.g. Serie A winner is 'erfolge/13'
    special_id TEXT,
    honour TEXT,
    PRIMARY KEY (special_id, honour),
    FOREIGN KEY (special_id) REFERENCES specials(special_id)
);
CREATE TABLE IF NOT EXISTS scrapeLog (   -- pages already scraped, so every step can resume
    page TEXT PRIMARY KEY,
    result INTEGER
);
"""


# The big five Leagues: a first-team Season there counts three times.
BIG_LEAGUES = ("premier_league_GB1", "primera_division_ES1", "serie_a_IT1", "bundesliga_L1", "ligue_1_FR1")

# Points for the honours that make a name, so legends from before market values rank with today's stars.
# Keyed by Transfermarkt's trophy id; anything else a Player won counts HONOUR_DEFAULT_POINTS.
HONOUR_POINTS = {
    "titel/676": 40000,   # Ballon d'Or
    "titel/195": 30000,   # The Best FIFA Men's Player
    "titel/152": 15000,   # UEFA Best Player in Europe
    "titel/207": 6000,    # European Golden Boot
    "erfolge/101": 30000,  # World Cup
    "erfolge/4": 8000,    # Champions League
    "erfolge/55": 8000,   # European Cup, the Champions League before 1992
    "erfolge/102": 15000,  # European Championship
    "erfolge/106": 6000,  # Copa America
    "erfolge/105": 4000,  # Africa Cup of Nations
    "erfolge/104": 2000,  # Asian Cup
    "erfolge/107": 2000,  # Gold Cup
    "erfolge/155": 4000,  # Copa Libertadores
    "erfolge/7": 2000, "erfolge/264": 2000,  # UEFA Cup / Europa League
    "erfolge/53": 2000,   # Cup Winners' Cup
    "titel/164": 10000,   # African Footballer of the Year
    "titel/1348": 3000,   # Golden Boy
    "titel/5": 1500,      # a League's top scorer
    "titel/4": 1500,      # a country's Footballer of the Year
    "erfolge/10": 4000, "erfolge/11": 4000, "erfolge/12": 4000, "erfolge/13": 4000, "erfolge/14": 4000,  # big five Leagues
}
# Honours Transfermarkt shows with a shared image, matched by name instead.
HONOUR_POINTS_BY_NAME = {
    "FIFA World Player of the Year": 30000,
    "European champion": 15000,
    "South American Footballer of the Year": 15000,
    "African Footballer of the Year": 10000,
}
HONOUR_DEFAULT_POINTS = 300
# Each senior international cap: a long international career marks a name (Maradona 90 caps, Maldini 126).
CAP_POINTS = 150

_honour_case = ("CASE " + " ".join(f"WHEN h.honour = '{k}' THEN {v}" for k, v in HONOUR_POINTS.items())
                + " " + " ".join(f"WHEN h.name = '{k}' THEN {v}" for k, v in HONOUR_POINTS_BY_NAME.items())
                + f" ELSE {HONOUR_DEFAULT_POINTS} END")

# Fame, for ranking Players: the larger of the peak Transfermarkt market value, in thousands of euros (Messi's
# EUR 180m peak is 180000), and a career score. Market values only exist from about 2004, so the career
# score is what ranks older Players: half of their Seasons (3000 each in the big five Leagues, 1000
# elsewhere, in a first-team shirt 1-23, or any Season before shirt numbers were recorded), plus points for
# their honours (HONOUR_POINTS) and caps (CAP_POINTS). Seasons alone keep a long solid career (Milner: ~34500) below real stars;
# honours lift the greats (Maradona's World Cup, Maldini's Champions Leagues).
FAME_SQL = f"""
UPDATE players SET fame = MAX(COALESCE(peak_value, 0) / 1000, COALESCE((
    SELECT SUM(CASE WHEN pt.player_number BETWEEN 1 AND 23 OR (pt.player_number IS NULL AND pt.year < 2004)
                    THEN CASE WHEN ts.league_id IN {BIG_LEAGUES} THEN 3000 ELSE 1000 END
                    ELSE 0 END) + COUNT(*)
    FROM playerTeam pt
    LEFT JOIN teamSeason ts ON ts.team_id = pt.team_id AND ts.year = pt.year
    WHERE pt.player_id = players.player_id), 0) / 2 + COALESCE((
    SELECT SUM({_honour_case}) FROM playerHonour h WHERE h.player_id = players.player_id), 0)
    + COALESCE(caps, 0) * {CAP_POINTS})
"""

# Title Specials that aren't Leagues (whose honour id comes from their trophy image): the Transfermarkt
# trophy ids each one covers. The UEFA Cup and the Europa League are one competition.
CUP_HONOURS = {
    "uefa_champions_league_winner": ("erfolge/4", "erfolge/55"),
    "europa_league_winner": ("erfolge/7", "erfolge/264"),
    "uefa_europa_conference_league_winner": ("erfolge/856",),
    "copa_libertadores_winner": ("erfolge/155",),
    "copa_sudamericana_winner": ("erfolge/154",),
}

# Market values start in about 2004; Players in a first-team shirt in a scraped League since then can have one.
FIRST_VALUED_SEASON = 2003


class Store:
    def __init__(self, conn: sqlite3.Connection, only_league: Optional[str] = None):
        self.conn = conn
        self.only_league = only_league  # scrape just this League (a newly added one)
        conn.executescript(SCHEMA)
        columns = {row[1] for row in conn.execute("PRAGMA table_info(players)")}
        for column, kind in (("fame", "INTEGER DEFAULT 0"), ("peak_value", "INTEGER"),
                             ("honours_known", "INTEGER DEFAULT 0"), ("national_team", "TEXT"),
                             ("national_name", "TEXT"), ("caps", "INTEGER"), ("national_known", "INTEGER DEFAULT 0")):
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

    def set_honours(self, player_id: int, honours: Iterable[Honour]):
        """Replace a Player's titles and awards with those on their achievements page."""
        self.conn.execute("DELETE FROM playerHonour WHERE player_id = ?", (player_id,))
        self.conn.executemany(
            "INSERT OR IGNORE INTO playerHonour (player_id, honour, name, year, team_id) VALUES (?, ?, ?, ?, ?)",
            [(player_id, *h) for h in honours])
        self.conn.execute("UPDATE players SET honours_known = 1 WHERE player_id = ?", (player_id,))

    def set_national_team(self, player_id: int, team: Optional[NationalTeam]):
        self.conn.execute("UPDATE players SET national_team = ?, national_name = ?, caps = ?, national_known = 1"
                          " WHERE player_id = ?", (*(team or (None, None, None)), player_id))

    def national_known(self, player_id: int) -> bool:
        return bool(self._one("SELECT national_known FROM players WHERE player_id = ?", player_id))

    def honour_candidates(self, best_known: int = 3000) -> List[Tuple[int, str]]:
        """(player_id, ref) for Players whose honours matter, best-known first: everyone in a Squad that won
        a title (to tell who really won it) and the `best_known` most famous (whose awards set their fame)."""
        return self.conn.execute("""
            SELECT p.player_id, p.ref FROM players p WHERE p.ref IS NOT NULL AND (p.player_id IN (
                SELECT pt.player_id FROM playerTeam pt
                JOIN specialTeam st ON st.team_id = pt.team_id AND st.year = pt.year
                JOIN specials s ON s.special_id = st.special_id AND s.type IN ('league_winner', 'cup_winner'))
              OR p.player_id IN (SELECT player_id FROM players ORDER BY fame DESC LIMIT ?))
            ORDER BY p.fame DESC, p.player_id""", (best_known,)).fetchall()

    def link_special_honours(self):
        """Fill specialHonour: a League winner is the trophy in its image (.../erfolge/verybigquad/13.png),
        the cups come from CUP_HONOURS."""
        rows = []
        for special_id, img_ref, type_ in self.conn.execute("SELECT special_id, img_ref, type FROM specials"):
            if type_ == "league_winner" and img_ref and "/erfolge/" in img_ref:
                rows.append((special_id, "erfolge/" + img_ref.split("?")[0].rsplit("/", 1)[1].rsplit(".", 1)[0]))
            rows += [(special_id, h) for h in CUP_HONOURS.get(special_id, ())]
        self.conn.executemany("INSERT OR IGNORE INTO specialHonour (special_id, honour) VALUES (?, ?)", rows)
        self.conn.commit()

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

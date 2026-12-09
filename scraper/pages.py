"""Transfermarkt pages: where each one lives, and what we read from it.

Pure functions: paths and HTML in, tuples out. No network, no database.
Every path is relative to BASE_URL. IDs are slugs: `/real-madrid/...` -> `real_madrid`.
"""
import json
import re
from datetime import datetime
from typing import List, NamedTuple, Optional, Tuple

from bs4 import BeautifulSoup


class Team(NamedTuple):
    name: str
    league_id: str
    ref: str  # e.g. /real-madrid/startseite/verein/418/saison_id/2023
    team_id: str
    img_ref: Optional[str]


class Player(NamedTuple):
    player_id: int
    name: str
    img_ref: Optional[str]
    birth_date: Optional[str]  # YYYY-MM-DD
    nationality: Optional[str]
    ref: str


class Membership(NamedTuple):
    """One Player in one Team's Squad for one Season."""
    player_id: int
    year: int
    player_number: Optional[int]
    team_id: str
    age_at_club: Optional[int]
    position: Optional[str]


class Spell(NamedTuple):
    """A manager's time at a Team. end is None while still in charge."""
    team_id: str
    start: int
    end: Optional[int]


class Honour(NamedTuple):
    """One title or award on a Player's achievements page, e.g. ('erfolge/13', 'Italian champion', 1989, 'ssc_neapel').
    `honour` is Transfermarkt's id for the trophy (its image), stable across languages and pages."""
    honour: str
    name: str
    year: Optional[int]
    team_id: str  # '' when the page names no club (most individual awards)


# ---------- where pages are ----------

def _split_league(league_id: str) -> Tuple[str, str]:
    """premier_league_GB1 -> ("premier_league", "GB1")"""
    name, code = league_id.rsplit("_", 1)
    return name, code


# Transfermarkt sometimes replaces a League's competition with a new one. From the given Season on,
# the League is read from its successor's pages but keeps our id, so its Criterion and history stay whole.
# Argentina: AR1N ended with 2023; since 2024 the top flight is split into Apertura (ARG1) and
# Clausura, with the same Teams, so the Apertura stands for the Season.
SUCCESSORS = {"professional_football_league_AR1N": (2024, "torneo-apertura", "ARG1")}


def league_path(league_id: str, year: Optional[int] = None) -> str:
    """The League's table of Teams; the current Season unless `year` is given."""
    name, code = _split_league(league_id)
    successor = SUCCESSORS.get(league_id)
    if successor and (year is None or year >= successor[0]):
        _, name, code = successor
    path = f"/{name}/startseite/wettbewerb/{code}"
    return path if year is None else f"{path}/saison_id/{year}"


def market_value_path(player_id: int) -> str:
    """Transfermarkt's market value history for one Player, as JSON (values exist from about 2004)."""
    return f"/ceapi/marketValueDevelopment/graph/{player_id}"


def peak_market_value(text: str) -> Optional[int]:
    """The highest market value in euros from market_value_path's JSON; None if the Player never had one."""
    try:
        points = json.loads(text).get("list") or []
    except (ValueError, AttributeError):
        return None
    values = [p.get("y") for p in points if isinstance(p, dict) and isinstance(p.get("y"), (int, float))]
    return int(max(values)) if values else None


def achievements_path(player_ref: str) -> str:
    """A Player's titles and awards, from their profile ref (/lionel-messi/profil/spieler/28003)."""
    return player_ref.replace("/profil/", "/erfolge/", 1)


def league_winners_path(league_id: str) -> str:
    name, code = _split_league(league_id)
    return f"/{name}/erfolge/wettbewerb/{code}"


def squad_path(team_ref: str, year: int) -> str:
    """A Team's Squad page for one Season, from any of its `.../saison_id/<year>` refs."""
    return team_ref.rsplit("/", 1)[0] + f"/{year}"


def season_of(team_ref: str) -> int:
    return int(team_ref.rsplit("/", 1)[1])


def slug(href: str) -> str:
    """/real-madrid/startseite/... -> real_madrid"""
    return href.split("/")[1].replace("-", "_")


# ---------- what is on them ----------

def _items_table(html: str):
    soup = BeautifulSoup(html, "html.parser")
    div = soup.find("div", class_="responsive-table")
    return div.find("table", class_="items") if div else None


def _text(elem) -> Optional[str]:
    return elem.text.strip() if elem else None


def _int(text: Optional[str]) -> Optional[int]:
    return int(text) if text and text.isdigit() else None


def _birth_date_and_age(text: Optional[str]) -> Tuple[Optional[str], Optional[int]]:
    """'22.07.1996 (27)' -> ('1996-07-22', 27). Unknown parts ('-', 'N/A') become None."""
    if not text:
        return None, None
    date_text, _, age_text = text.rpartition("(")
    if not _:
        date_text, age_text = text, ""
    birth_date = None
    for fmt in ("%d/%m/%Y", "%d.%m.%Y"):  # Transfermarkt has used both
        try:
            birth_date = datetime.strptime(date_text.strip(), fmt).strftime("%Y-%m-%d")
            break
        except ValueError:
            pass
    return birth_date, _int(age_text.strip().rstrip(")"))


def squad(html: str, team_id: str, year: int) -> Optional[Tuple[List[Player], List[Membership]]]:
    """The Players on a Squad page. None if the page has no Squad table."""
    table = _items_table(html)
    if table is None:
        return None
    players, memberships = [], []
    for row in table.find_all("tr", class_=["odd", "even"]):
        link = row.select_one(".hauptlink a")
        if link is None:
            continue
        ref = link["href"]
        player_id = int(ref.split("/")[-1])
        img = row.select_one(".bilderrahmen-fixed.lazy")
        flag = row.select_one(".flaggenrahmen")
        position_cells = row.select(".posrela table td:nth-of-type(1)")
        birth_date, age = _birth_date_and_age(_text(row.select_one("td.zentriert:nth-of-type(3)")))
        players.append(Player(player_id, _text(row.select_one(".hauptlink")), img["data-src"] if img else None,
                              birth_date, flag["title"] if flag else None, ref))
        memberships.append(Membership(player_id, year, _int(_text(row.select_one(".rn_nummer"))), team_id, age,
                                      _text(position_cells[-1]) if position_cells else None))
    return players, memberships


def league_teams(html: str, league_id: str, year: Optional[int] = None) -> List[Team]:
    """The Teams on a League page. [] if there is no table.

    For a Season before the League existed Transfermarkt silently serves the current
    Season instead, so when `year` is given every team link must carry it, or we return [].
    """
    table = _items_table(html)
    if table is None:
        return []
    teams = []
    for td in table.find_all("td", class_="zentriert no-border-rechts"):
        a = td.find("a")
        if a is None or not a.get("href"):
            continue
        href = a["href"]
        if year is not None and not href.endswith(f"/saison_id/{year}"):
            return []
        img = td.find("img")
        teams.append(Team(a.get("title"), league_id, href, slug(href), img["src"] if img else None))
    return teams


def trophy_winners(html: str, link_place: int = 0) -> List[Tuple[int, str]]:
    """(year, team_id) for each winner on a trophy's 'erfolge' page.

    `link_place` is which link in the row is the winning Squad: 0 for League titles, 1 for cups.
    """
    table = _items_table(html)
    if table is None:
        return []
    winners = []
    for row in table.find_all("tr", class_=["odd", "even"]):
        links = row.find_all("a")
        if len(links) <= link_place:
            continue
        href = links[link_place]["href"]
        winners.append((season_of(href), slug(href)))
    return winners


def _full_year(two_digits: str) -> int:
    """'23' -> 2023, '98' -> 1998"""
    y = int(two_digits)
    return 2000 + y if y < 50 else 1900 + y


def manager_spells(html: str) -> List[Spell]:
    """The Teams a manager was head coach of (not assistant), from their profile page."""
    table = _items_table(html)
    if table is None:
        return []
    spells = []
    for row in table.find_all("tr"):
        if "Manager" not in row.text or "Assistant" in row.text:
            continue
        a, tds = row.find("a"), row.find_all("td")
        if a is None or len(tds) < 4:
            continue
        start = tds[2].text.strip().split("/")[0]
        end = tds[3].text.strip()
        ongoing = "expected" in end or end.split("/")[0] == "-"
        spells.append(Spell(slug(a["href"]), _full_year(start), None if ongoing else _full_year(end.split("/")[0])))
    return spells


def league_title_image(html: str) -> Optional[str]:
    """The trophy image on a League's 'erfolge' page."""
    soup = BeautifulSoup(html, "html.parser")
    outer = soup.find("div", class_="large-4 columns")
    box = outer.find("div", class_="box") if outer else None
    img = box.find("img") if box else None
    return img["src"] if img else None


def achievements(html: str) -> List[Honour]:
    """Every title and award on an achievements page, one per season won (club honours carry the club)."""
    soup = BeautifulSoup(html, "html.parser")
    honours = []
    for box in soup.find_all("div", class_="box"):
        img = box.select_one(".erfolg_bild_box img")
        if img is None:
            continue
        parts = img["src"].split("?")[0].split("/")  # .../erfolge/medium/13.png
        name = img.get("title") or img.get("alt") or ""
        number = parts[-1].rsplit(".", 1)[0]
        honour = f"{parts[-3]}/{name if number == 'default' else number}"  # minor trophies share default.png
        for row in box.select("table tr"):
            season = row.find("td", class_="erfolg_table_saison")
            if season is None:
                continue
            link = row.find("a", href=lambda h: h and "/saison_id/" in h)
            team = link and "/verein/" in link["href"] and slug(link["href"]) or ""
            year = season_of(link["href"]) if link else _season_text(season.text.strip())
            honours.append(Honour(honour, name, year, team))
    return honours


def _season_text(text: str) -> Optional[int]:
    """'89/90' -> 1989, '2022' -> 2022; anything else None."""
    if "/" in text:
        start = text.split("/")[0]
        return _full_year(start) if start.isdigit() and len(start) == 2 else _int(start)
    return _int(text)


class NationalTeam(NamedTuple):
    """The senior national team a Player played for, from the header of any of their pages."""
    team_id: str  # e.g. 'argentinien'
    name: str     # e.g. 'Argentina'
    caps: int


def national_team(html: str) -> Optional[NationalTeam]:
    """The Player's senior national team and caps, or None if they never played for one (youth teams,
    'Argentina U20', don't count)."""
    soup = BeautifulSoup(html, "html.parser")
    team, caps = None, None
    for li in soup.select("li.data-header__label"):
        label = li.get_text(" ", strip=True)
        link = li.find("a", href=lambda h: h and "/verein/" in h)
        if label.lower().startswith(("current international", "former international")) and link:
            team = (slug(link["href"]), link.get_text(strip=True))
        elif label.lower().startswith("caps/goals"):
            caps = _int(label.split(":", 1)[1].split("/")[0].strip())
    if team is None or not caps or re.search(r"\bU\d{2}\b|olymp", f"{team[1]} {team[0]}", re.I):
        return None
    return NationalTeam(team[0], team[1], caps)

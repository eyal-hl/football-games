"""Grid Game Criteria: what they are, how they're shown, and which Players are Answers.

A Criterion is a condition a Player can satisfy (see CONTEXT.md). Each kind is defined
once here, as the set of Players who satisfy it. A Cell's Answers are the Players in both
sets; `matching` intersects any number of them. Criteria may be met in different Seasons.

Callers identify a Criterion by a reference, `(kind, code)`. This module turns references
into displayable Criteria and answers Cells. Nothing outside it should know how a kind
maps to tables, or how Transfermarkt image URLs are sized.
"""
import json
from datetime import date
from dataclasses import dataclass
import pathlib
from typing import Dict, Iterable, List, Optional, Tuple

from pydantic import BaseModel
from sqlalchemy import Select, and_, func, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from models.honours import PlayerHonourModel, SpecialHonourModel
from models.leagues import LeagueModel
from models.player_team import PlayerTeamModel
from models.players import PlayerModel
from models.special_team import SpecialTeamModel
from models.specials import SpecialsModel
from models.team_season import TeamSeasonModel
from models.teams import TeamModel
from services.player_team import POSITION_GROUPS
from services.players import best_known_first
from services.teammates import teammates_of

KINDS = ("nationality", "team", "league", "title", "manager", "player", "position", "number", "decade", "award",
         "national")
# A Player has only one of these, so two different ones can never share an Answer.
SINGLE_VALUED = ("nationality", "decade", "national")
NUMBERS = range(1, 100)
DECADES = range(1950, 2010, 10)
_SPECIAL_KIND = {"league_winner": "title", "cup_winner": "title", "manager": "manager"}
_FLAGS: Dict[str, str] = json.loads(
    (pathlib.Path(__file__).parent.parent / "data" / "flags.json").read_text(encoding="utf-8"))

Ref = Tuple[str, str]

# Individual awards and international trophies, read from Players' achievements pages (playerHonour): the
# code, the name shown, and the Transfermarkt honour ids that count. Only Players whose page was read have them.
AWARDS: Dict[str, Tuple[str, Tuple[str, ...]]] = {
    "ballon_dor": ("Ballon d'Or", ("titel/676",)),
    "the_best": ("The Best FIFA Men's Player", ("titel/195",)),
    "uefa_best_player": ("UEFA Best Player in Europe", ("titel/152",)),
    "golden_boot": ("European Golden Shoe", ("titel/207",)),
    "golden_boy": ("Golden Boy", ("titel/1348",)),
    "african_footballer": ("African Footballer of the Year", ("titel/164",)),
    "world_cup": ("World Cup winner", ("erfolge/101",)),
    "euros": ("European champion", ("erfolge/102",)),
    "copa_america": ("Copa América winner", ("erfolge/106",)),
    "africa_cup": ("Africa Cup of Nations winner", ("erfolge/105",)),
    "asian_cup": ("Asian Cup winner", ("erfolge/104",)),
    "gold_cup": ("Gold Cup winner", ("erfolge/107",)),
    "club_world_cup": ("Club World Cup winner", ("erfolge/318",)),
    "olympic_medal": ("Olympic medal", ("erfolge/451",)),
}
# A national team needs this many capped Players to be offered in the pickers.
NATIONAL_FEWEST = 5


def _award_image(honour: str) -> str:
    folder, number = honour.split("/", 1)
    return f"https://tmssl.akamaized.net/images/{folder}/verybigquad/{number}.png"


class InvalidCriterion(ValueError):
    """A reference names an unknown kind, or a pair of Criteria can never share an Answer."""


class Criterion(BaseModel):
    type: str
    code: str
    name: str
    image: Optional[str]


def parse_ref(ref: str) -> Ref:
    """'team:real_madrid' -> ('team', 'real_madrid'). The code may itself contain ':' or ','."""
    kind, sep, code = ref.partition(":")
    if not sep or kind not in KINDS or not code:
        raise InvalidCriterion(f"Not a Criterion reference: {ref!r}")
    return kind, code


async def resolve(session: AsyncSession, refs: Iterable[Ref]) -> List[Criterion]:
    """Displayable Criteria for `refs`, in the order given. Unknown codes are skipped."""
    refs = list(refs)
    found = await _lookup(session, refs)
    return [found[ref] for ref in refs if ref in found]


async def catalogue(session: AsyncSession) -> List[Criterion]:
    """Every Criterion except Players (there are too many of those to list)."""
    nationalities = await session.scalars(
        select(PlayerModel.nationality).where(PlayerModel.nationality.is_not(None)).distinct())
    teams = await session.scalars(select(TeamModel.team_id))
    leagues = await session.scalars(select(LeagueModel.league_id))
    specials = await session.execute(select(SpecialsModel.type, SpecialsModel.special_id))
    nationals = await session.scalars(  # senior teams only: B teams (England B) aren't offered
        select(PlayerModel.national_team).where(PlayerModel.national_team.is_not(None),
                                                ~PlayerModel.national_name.like("% B"),
                                                ~PlayerModel.national_team.like("%olympia%"))
        .group_by(PlayerModel.national_team).having(func.count() >= NATIONAL_FEWEST)
        .order_by(func.min(PlayerModel.national_name)))
    refs = ([("position", p) for p in POSITION_GROUPS]
            + [("number", str(n)) for n in NUMBERS]
            + [("decade", str(d)) for d in DECADES]
            + [("nationality", n) for n in sorted(nationalities.all())]
            + [("league", code) for code in leagues.all()]
            + [("team", code) for code in teams.all()]
            + [(_SPECIAL_KIND[t], code) for t, code in specials.all() if t in _SPECIAL_KIND]
            + [("award", code) for code in AWARDS]
            + [("national", code) for code in nationals.all()])
    return await resolve(session, refs)


@dataclass
class Matching:
    """Players who satisfy enough Criteria in a list: how many in all, and the list (most Criteria met
    first, then best-known first), with how many Criteria each one meets (`met[i]` for `players[i]`)."""
    total: int
    players: List[PlayerModel]
    met: List[int]
    which: List[List[int]]  # which of the Criteria players[i] meets, as indexes into the list asked for


async def matching(session: AsyncSession, refs: List[Ref], limit: Optional[int] = None,
                   at_least: Optional[int] = None, must: Optional[List[Ref]] = None) -> Matching:
    """Players who satisfy every Criterion in `must`, and at least `at_least` of the Criteria in `refs` (all of
    them by default). Each Criterion may be met in a different Season. `met[i]` counts the `refs` Criteria
    players[i] meets (not the musts), and `which[i]` names them. `limit` caps the list, not `total`."""
    must = list(must or [])
    if not refs and not must:
        raise InvalidCriterion("Give at least one Criterion")
    need = len(refs) if at_least is None else max(1, min(at_least, len(refs)))
    if need == len(refs):
        _check_compatible(must + refs)
        ids = _ids(must + refs)
        total = await session.scalar(select(func.count()).select_from(ids.subquery()))
        stmt = (select(PlayerModel).where(PlayerModel.player_id.in_(ids))
                .order_by(*best_known_first(), PlayerModel.name).limit(limit))
        players = list((await session.scalars(stmt)).all())
        return Matching(total=total or 0, players=players, met=[len(refs)] * len(players),
                        which=[list(range(len(refs)))] * len(players))

    _check_compatible(must)
    # One row per (Player, optional Criterion met), then keep the Players with enough rows who meet every must.
    each = [_satisfying(r).distinct().subquery() for r in refs]
    hits = union_all(*(select(s.c[0].label("player_id"), literal(i).label("i")) for i, s in enumerate(each))).subquery()
    counts = (select(hits.c.player_id, func.count().label("met"), func.group_concat(hits.c.i).label("which"))
              .where(*(hits.c.player_id.in_(_satisfying(m)) for m in must))
              .group_by(hits.c.player_id).having(func.count() >= need).subquery())
    total = await session.scalar(select(func.count()).select_from(counts))
    stmt = (select(PlayerModel, counts.c.met, counts.c.which)
            .join(counts, counts.c.player_id == PlayerModel.player_id)
            .order_by(counts.c.met.desc(), *best_known_first(), PlayerModel.name).limit(limit))
    rows = (await session.execute(stmt)).all()
    return Matching(total=total or 0, players=[r[0] for r in rows], met=[r[1] for r in rows],
                    which=[sorted(int(i) for i in str(r[2]).split(",")) for r in rows])


class Held(BaseModel):
    """A Criterion one Player satisfies, and the Seasons in which they did."""
    criterion: Criterion
    years: List[int]


async def held_by(session: AsyncSession, player_id: int, kind: str) -> List[Held]:
    """The titles, managers or awards one Player satisfies, by the same rule as `matching`, with the Seasons
    they were won in (or, for a manager, spent together); most Seasons first."""
    if kind not in ("title", "manager", "award"):
        raise InvalidCriterion(f"held_by covers titles, managers and awards, not {kind!r}")
    pt, ph, sh = PlayerTeamModel, PlayerHonourModel, SpecialHonourModel
    by_squad: Dict[str, List[int]] = {}
    by_page: Dict[str, List[int]] = {}  # from the achievements page, which knows better where we have it
    if kind in ("title", "manager"):
        rows = (await session.execute(
            select(SpecialsModel.special_id, SpecialsModel.type, pt.year)
            .join(SpecialTeamModel, SpecialTeamModel.special_id == SpecialsModel.special_id)
            .join(pt, and_(pt.team_id == SpecialTeamModel.team_id, pt.year == SpecialTeamModel.year))
            .where(pt.player_id == player_id))).all()
        for code, special_type, year in rows:
            if _SPECIAL_KIND.get(special_type) == kind:
                by_squad.setdefault(code, []).append(year)
    if kind == "title":
        rows = (await session.execute(
            select(sh.special_id, ph.year).join(ph, ph.honour == sh.honour).where(ph.player_id == player_id))).all()
        for code, year in rows:
            by_page.setdefault(code, []).append(year)
    if kind == "award":
        honour_award = {h: code for code, (_, honours) in AWARDS.items() for h in honours}
        rows = (await session.execute(select(ph.honour, ph.year).where(
            ph.player_id == player_id, ph.honour.in_(list(honour_award))))).all()
        for honour, year in rows:
            by_page.setdefault(honour_award[honour], []).append(year)
    years = {code: sorted({y for y in found if y is not None})
             for code, found in {**by_squad, **by_page}.items()}
    if not years:
        return []
    refs = [(kind, code) for code in years]
    # Squads only suggest; each Criterion's own rule decides (it may not count every Squad member).
    checks = [select(literal(i).label("i")).where(literal(player_id).in_(_satisfying(ref)))
              for i, ref in enumerate(refs)]
    met = set(await session.scalars(union_all(*checks)))
    criteria = await _lookup(session, refs)
    held = [Held(criterion=criteria[ref], years=years[ref[1]])
            for i, ref in enumerate(refs) if i in met and ref in criteria]
    held.sort(key=lambda h: (-len(h.years), h.criterion.name))
    return held


async def answers(session: AsyncSession, a: Ref, b: Ref) -> List[PlayerModel]:
    """Players who satisfy both Criteria, best-known first."""
    return (await matching(session, [a, b])).players


async def board(session: AsyncSession, rows: List[Ref], cols: List[Ref]) -> List[List[List[int]]]:
    """Answer ids for every Cell: result[r][c] are the Players satisfying rows[r] and cols[c].
    A Cell that can never have an Answer (two Nationalities) is empty rather than an error."""
    cells = []
    for row in rows:
        line = []
        for col in cols:
            try:
                line.append(await _cell_ids(session, row, col))
            except InvalidCriterion:
                line.append([])
        cells.append(line)
    return cells


async def _cell_ids(session: AsyncSession, a: Ref, b: Ref) -> List[int]:
    _check_compatible([a, b])
    return list((await session.scalars(_ids([a, b]).order_by(PlayerModel.player_id))).all())


def _check_compatible(refs: List[Ref]) -> None:
    for kind in SINGLE_VALUED:
        if len({code for k, code in refs if k == kind}) > 1:
            raise InvalidCriterion(f"A Player has only one {kind}")


def _ids(refs: List[Ref]) -> Select:
    """The ids of Players who satisfy every Criterion in `refs`."""
    return select(PlayerModel.player_id).where(*(PlayerModel.player_id.in_(_satisfying(r)) for r in refs))


async def is_answer(session: AsyncSession, player_id: int, a: Ref, b: Ref) -> bool:
    return player_id in await _cell_ids(session, a, b)


def _satisfying(ref: Ref) -> Select:
    """The ids of Players who satisfy one Criterion."""
    kind, code = ref
    pt = PlayerTeamModel
    match kind:
        case "nationality":
            return select(PlayerModel.player_id).where(PlayerModel.nationality == code)
        case "team":
            return select(pt.player_id).where(pt.team_id == code)
        case "league":
            # The League the Team was in that Season, not the one it is in today.
            return (select(pt.player_id)
                    .join(TeamSeasonModel, and_(TeamSeasonModel.team_id == pt.team_id,
                                                TeamSeasonModel.year == pt.year))
                    .where(TeamSeasonModel.league_id == code))
        case "title":
            return _title_winners(code)
        case "manager":
            return (select(pt.player_id)
                    .join(SpecialTeamModel, and_(SpecialTeamModel.team_id == pt.team_id,
                                                 SpecialTeamModel.year == pt.year))
                    .where(SpecialTeamModel.special_id == code))
        case "position":
            if code not in POSITION_GROUPS:
                raise InvalidCriterion(f"Unknown position {code!r}")
            return select(pt.player_id).where(pt.position.in_(POSITION_GROUPS[code]))
        case "number":
            if not code.isdigit():
                raise InvalidCriterion(f"A shirt number, got {code!r}")
            return select(pt.player_id).where(pt.player_number == int(code))
        case "decade":
            if not (code.isdigit() and int(code) % 10 == 0):
                raise InvalidCriterion(f"A decade like 1980, got {code!r}")
            start = int(code)
            return select(PlayerModel.player_id).where(PlayerModel.birth_date >= date(start, 1, 1),
                                                       PlayerModel.birth_date < date(start + 10, 1, 1))
        case "award":
            if code not in AWARDS:
                raise InvalidCriterion(f"Unknown award {code!r}")
            return select(PlayerHonourModel.player_id).where(PlayerHonourModel.honour.in_(AWARDS[code][1]))
        case "national":
            return select(PlayerModel.player_id).where(PlayerModel.national_team == code, PlayerModel.caps > 0)
        case "player":
            if not code.isdigit():
                raise InvalidCriterion(f"Player code must be a player_id, got {code!r}")
            return select(teammates_of(int(code)).c.player_id)
    raise InvalidCriterion(f"Unknown Criterion kind {kind!r}")


def _title_winners(special_id: str) -> Select:
    """Who won a title. A Player whose achievements page we have won it if it lists the title; that tells
    apart a Squad member who left before the season ended (Zlatan, Barcelona 2010/11). Anyone else, or a
    title with no known honour, falls back to being in the winning Squad that Season."""
    pt, st, sh, ph = PlayerTeamModel, SpecialTeamModel, SpecialHonourModel, PlayerHonourModel
    has_honour = select(sh.honour).where(sh.special_id == special_id).exists()
    by_honour = (select(ph.player_id).join(sh, sh.honour == ph.honour).where(sh.special_id == special_id))
    by_squad = (select(pt.player_id)
                .join(st, and_(st.team_id == pt.team_id, st.year == pt.year))
                .join(PlayerModel, PlayerModel.player_id == pt.player_id)
                .where(st.special_id == special_id, (PlayerModel.honours_known != 1) | ~has_honour))
    either = union_all(by_honour, by_squad).subquery()
    return select(either.c.player_id)


async def _lookup(session: AsyncSession, refs: List[Ref]) -> Dict[Ref, Criterion]:
    codes: Dict[str, List[str]] = {kind: [] for kind in KINDS}
    for kind, code in refs:
        codes[kind].append(code)
    found: Dict[Ref, Criterion] = {}

    def add(kind, code, name, image):
        found[(kind, code)] = Criterion(type=kind, code=code, name=name, image=image)

    for code in codes["position"]:
        if code in POSITION_GROUPS:
            add("position", code, code, None)
    for code in codes["number"]:
        if code.isdigit():
            add("number", code, f"#{int(code)}", None)
    for code in codes["decade"]:
        if code.isdigit():
            add("decade", code, f"{code}s", None)
    for code in codes["nationality"]:
        add("nationality", code, code, _FLAGS.get(code))
    if codes["team"]:
        for t in await session.scalars(select(TeamModel).where(TeamModel.team_id.in_(codes["team"]))):
            add("team", t.team_id, t.name, _resize(t.img_ref, "tiny"))
    if codes["league"]:
        for lg in await session.scalars(select(LeagueModel).where(LeagueModel.league_id.in_(codes["league"]))):
            add("league", lg.league_id, lg.name, _resize(lg.img_ref, "tiny"))
    special_codes = codes["title"] + codes["manager"]
    if special_codes:
        for s in await session.scalars(select(SpecialsModel).where(SpecialsModel.special_id.in_(special_codes))):
            kind = _SPECIAL_KIND.get(s.type)
            if kind and s.special_id in codes[kind]:
                add(kind, s.special_id, s.name, s.img_ref)
    for code in codes["award"]:
        if code in AWARDS:
            name, honours = AWARDS[code]
            add("award", code, name, _award_image(honours[0]))
    if codes["national"]:
        names = await session.execute(
            select(PlayerModel.national_team, func.min(PlayerModel.national_name))
            .where(PlayerModel.national_team.in_(codes["national"])).group_by(PlayerModel.national_team))
        for code, name in names.all():
            add("national", code, name, _FLAGS.get(name))
    player_ids = [int(c) for c in codes["player"] if c.isdigit()]
    if player_ids:
        for p in await session.scalars(select(PlayerModel).where(PlayerModel.player_id.in_(player_ids))):
            add("player", str(p.player_id), p.name, _resize(p.img_ref, "medium"))
    return found


def _resize(url: Optional[str], size: str) -> Optional[str]:
    """Transfermarkt serves logos and portraits in several sizes; the Grid shows the big one.
    Newer team logos (img.a.transfermarkt.technology) use /small/ instead of /tiny/."""
    if not url:
        return url
    for smaller in (f"/{size}/", "/small/"):
        url = url.replace(smaller, "/big/")
    return url

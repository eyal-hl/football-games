"""Grid Game Criteria: what they are, how they're shown, and which Players are Answers.

A Criterion is a condition a Player can satisfy (see CONTEXT.md). Each kind is defined
once here, as the set of Players who satisfy it. A Cell's Answers are the Players in both
sets; `matching` intersects any number of them. Criteria may be met in different Seasons.

Callers identify a Criterion by a reference, `(kind, code)`. This module turns references
into displayable Criteria and answers Cells. Nothing outside it should know how a kind
maps to tables, or how Transfermarkt image URLs are sized.
"""
import json
from dataclasses import dataclass
import pathlib
from typing import Dict, Iterable, List, Optional, Tuple

from pydantic import BaseModel
from sqlalchemy import Select, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from models.leagues import LeagueModel
from models.player_team import PlayerTeamModel
from models.players import PlayerModel
from models.special_team import SpecialTeamModel
from models.specials import SpecialsModel
from models.team_season import TeamSeasonModel
from models.teams import TeamModel
from services.teammates import teammates_of

KINDS = ("nationality", "team", "league", "title", "manager", "player")
_SPECIAL_KIND = {"league_winner": "title", "cup_winner": "title", "manager": "manager"}
_FLAGS: Dict[str, str] = json.loads(
    (pathlib.Path(__file__).parent.parent / "data" / "flags.json").read_text(encoding="utf-8"))

Ref = Tuple[str, str]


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
    refs = ([("nationality", n) for n in sorted(nationalities.all())]
            + [("league", code) for code in leagues.all()]
            + [("team", code) for code in teams.all()]
            + [(_SPECIAL_KIND[t], code) for t, code in specials.all() if t in _SPECIAL_KIND])
    return await resolve(session, refs)


@dataclass
class Matching:
    """Players who satisfy every Criterion in a list: how many in all, and the best-known first."""
    total: int
    players: List[PlayerModel]


async def matching(session: AsyncSession, refs: List[Ref], limit: Optional[int] = None) -> Matching:
    """Players who satisfy every Criterion in `refs` (each may be met in a different Season).
    Players with longer careers (more Squad Memberships) come first; `limit` caps the list, not `total`."""
    if not refs:
        raise InvalidCriterion("Give at least one Criterion")
    if len({code for kind, code in refs if kind == "nationality"}) > 1:
        raise InvalidCriterion("A Player has only one Nationality")
    ids = _ids(refs)
    total = await session.scalar(select(func.count()).select_from(ids.subquery()))
    career = (select(func.count()).where(PlayerTeamModel.player_id == PlayerModel.player_id)
              .correlate(PlayerModel).scalar_subquery())
    stmt = (select(PlayerModel).where(PlayerModel.player_id.in_(ids))
            .order_by(career.desc(), PlayerModel.name).limit(limit))
    return Matching(total=total or 0, players=list((await session.scalars(stmt)).all()))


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
    if a[0] == b[0] == "nationality" and a[1] != b[1]:
        raise InvalidCriterion("A Player has only one Nationality")
    return list((await session.scalars(_ids([a, b]).order_by(PlayerModel.player_id))).all())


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
        case "title" | "manager":
            return (select(pt.player_id)
                    .join(SpecialTeamModel, and_(SpecialTeamModel.team_id == pt.team_id,
                                                 SpecialTeamModel.year == pt.year))
                    .where(SpecialTeamModel.special_id == code))
        case "player":
            if not code.isdigit():
                raise InvalidCriterion(f"Player code must be a player_id, got {code!r}")
            return select(teammates_of(int(code)).c.player_id)
    raise InvalidCriterion(f"Unknown Criterion kind {kind!r}")


async def _lookup(session: AsyncSession, refs: List[Ref]) -> Dict[Ref, Criterion]:
    codes: Dict[str, List[str]] = {kind: [] for kind in KINDS}
    for kind, code in refs:
        codes[kind].append(code)
    found: Dict[Ref, Criterion] = {}

    def add(kind, code, name, image):
        found[(kind, code)] = Criterion(type=kind, code=code, name=name, image=image)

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

"""The Teammates rule and everything built on it: Connection, mass Connections, Path.

Two Players are Teammates when they were in the same Team's Squad in the same Season
(see CONTEXT.md and docs/adr/0002). This module is the only place that rule is written.
"""
from typing import Iterable, List, Sequence

from sqlalchemy import Select, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from models.player_team import PlayerTeamModel
from models.players import PlayerModel
from services.players import best_known_first
from models.teams import TeamModel
from schemas.teams import ConnectionSchema, MassConnectionSchema
from utils import format_team_years

# Stay well under SQLite's bound-parameter limit when expanding a large Path frontier.
_CHUNK = 500


def teammates_of(player_id: int, exclude_teams: Iterable[str] = ()) -> Select:
    """A subquery of the distinct `player_id`s who were Teammates of `player_id`, excluding themself."""
    me, other = aliased(PlayerTeamModel), aliased(PlayerTeamModel)
    stmt = (select(other.player_id)
            .join(me, and_(me.team_id == other.team_id, me.year == other.year))
            .where(me.player_id == player_id, other.player_id != player_id))
    exclude_teams = list(exclude_teams)
    if exclude_teams:
        stmt = stmt.where(me.team_id.not_in(exclude_teams))
    return stmt.distinct().subquery()


async def connection(session: AsyncSession, a: int, b: int) -> List[ConnectionSchema]:
    """Every Team-Season in which `a` and `b` were Teammates, grouped per Team into Season ranges."""
    return (await connections(session, a, [b]))[0].connections


async def connections(session: AsyncSession, a: int, others: Sequence[int]) -> List[MassConnectionSchema]:
    """The Connection between `a` and each of `others`, in the order given, using one query."""
    me, other = aliased(PlayerTeamModel), aliased(PlayerTeamModel)
    stmt = (select(other.player_id, TeamModel.team_id, TeamModel.name, me.year)
            .join(me, and_(me.team_id == other.team_id, me.year == other.year))
            .join(TeamModel, TeamModel.team_id == me.team_id)
            .where(me.player_id == a, other.player_id.in_(list(others)))
            .order_by(other.player_id, me.team_id, me.year))
    rows_by_player = {player_id: [] for player_id in others}
    for player_id, team_id, team_name, season in (await session.execute(stmt)).all():
        rows_by_player[player_id].append({"team_id": team_id, "team_name": team_name, "year": season})
    return [MassConnectionSchema(player_id=player_id,
                                 connections=[ConnectionSchema(**row) for row in format_team_years(rows)])
            for player_id, rows in rows_by_player.items()]


async def path(session: AsyncSession, a: int, b: int,
               exclude_players: Iterable[int] = (), exclude_teams: Iterable[str] = ()) -> List[int]:
    """The shortest chain of Teammates from `a` to `b` (inclusive), or [] if none exists.

    Excluded Players can't be stepped through; excluded Teams' Squads don't count.
    Bidirectional breadth-first search, expanding one whole level per query.
    """
    if a == b:
        return [a]
    blocked = set(exclude_players) - {a, b}
    exclude_teams = list(exclude_teams)
    # parent[player] = the Player we reached them from; depth[player] = steps from that side's start.
    parent = ({a: None}, {b: None})
    depth = ({a: 0}, {b: 0})
    frontier = ({a}, {b})

    while frontier[0] and frontier[1]:
        side = 0 if len(frontier[0]) <= len(frontier[1]) else 1
        other_side = 1 - side
        next_frontier = set()
        for player, came_from in await _neighbours(session, frontier[side], exclude_teams):
            if player in blocked or player in parent[side]:
                continue
            parent[side][player] = came_from
            depth[side][player] = depth[side][came_from] + 1
            next_frontier.add(player)
        frontier[side].clear()
        frontier[side].update(next_frontier)

        meetings = next_frontier & parent[other_side].keys()
        if meetings:
            meet = min(meetings, key=lambda p: (depth[other_side][p], p))
            return _walk(parent[0], meet)[::-1] + _walk(parent[1], meet)[1:]
    return []


async def _neighbours(session: AsyncSession, players: set, exclude_teams: List[str]) -> List[tuple]:
    """(teammate, one of `players` they were Teammates with) for every Teammate of the set."""
    me, other = aliased(PlayerTeamModel), aliased(PlayerTeamModel)
    found = []
    ordered = sorted(players)
    for i in range(0, len(ordered), _CHUNK):
        stmt = (select(other.player_id, func.min(me.player_id))
                .join(me, and_(me.team_id == other.team_id, me.year == other.year))
                .where(me.player_id.in_(ordered[i:i + _CHUNK]), other.player_id != me.player_id)
                .group_by(other.player_id))
        if exclude_teams:
            stmt = stmt.where(me.team_id.not_in(exclude_teams))
        found += (await session.execute(stmt)).all()
    return found


def _walk(parent: dict, player: int) -> List[int]:
    """`player` back to the start of its search side."""
    chain = []
    while player is not None:
        chain.append(player)
        player = parent[player]
    return chain


async def best_known_teammates(session: AsyncSession, player_id: int, limit: int) -> List[PlayerModel]:
    """`player_id`'s best-known Teammates, most famous first."""
    mates = teammates_of(player_id)
    stmt = (select(PlayerModel).where(PlayerModel.player_id.in_(select(mates.c.player_id)))
            .order_by(*best_known_first(), PlayerModel.player_id).limit(limit))
    return list(await session.scalars(stmt))

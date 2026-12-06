from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.session import create_session
from models.players import PlayerModel
from schemas.players import PlayersSlimSchema
from schemas.teams import ConnectionSchema, MassConnectionSchema
from services import teammates

router = APIRouter(prefix="/connect_players")


def _ids(csv: str) -> List[int]:
    return [int(x) for x in csv.split(',')] if csv else []


@router.get("/path", response_model=List[PlayersSlimSchema])
async def get_path(player1: int, player2: int, players_to_ignore: str = '', teams_to_ignore: str = '',
                   session: AsyncSession = Depends(create_session)):
    """Shortest chain of Teammates from player1 to player2. Comma-separated ids/slugs to exclude."""
    ids = await teammates.path(session, player1, player2,
                               exclude_players=_ids(players_to_ignore),
                               exclude_teams=teams_to_ignore.split(',') if teams_to_ignore else [])
    players = {p.player_id: p for p in await session.scalars(select(PlayerModel).where(PlayerModel.player_id.in_(ids)))}
    return [PlayersSlimSchema(**players[i].to_dict()) for i in ids]


@router.get("/connection_details", response_model=List[ConnectionSchema])
async def get_connection_details(player1: int = 0, player2: int = 0,
                                 session: AsyncSession = Depends(create_session)):
    return await teammates.connection(session, player1, player2)


@router.get("/mass_connection_details", response_model=List[MassConnectionSchema])
async def get_mass_connection_details(player_id: int, players: str,
                                      session: AsyncSession = Depends(create_session)):
    return await teammates.connections(session, player_id, _ids(players))

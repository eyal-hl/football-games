from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.session import create_session
from schemas.players import PlayerSchema, PlayersSlimSchema
from services.players import PlayerDataManager

router = APIRouter(prefix="/players")


@router.get("/search", response_model=List[PlayersSlimSchema])
async def search_players(
        name: str = '', search_from_middle: bool = False, session: Session = Depends(create_session)
) -> List[PlayersSlimSchema]:
    return await PlayerDataManager(session).search_players(name=name, search_from_middle=search_from_middle)


@router.get("/nationalities", response_model=List[str])
async def get_nationalities(
        session: Session = Depends(create_session)
) -> List[str]:
    return await PlayerDataManager(session).get_nationalities()


@router.get("/well_known", response_model=List[PlayersSlimSchema])
async def get_well_known(limit: int = Query(default=500, ge=1, le=5000), offset: int = Query(default=0, ge=0),
                         session: Session = Depends(create_session)) -> List[PlayersSlimSchema]:
    """The best-known Players, most famous first (by their stored fame)."""
    return await PlayerDataManager(session).well_known(limit, offset)


@router.get("/{player_id}", response_model=PlayersSlimSchema)
async def get_player(
        player_id: int, session: Session = Depends(create_session)
) -> PlayersSlimSchema:
    return await PlayerDataManager(session).get_player(player_id)


@router.get("/", response_model=List[PlayersSlimSchema])
async def get_players(
        session: Session = Depends(create_session)
) -> List[PlayersSlimSchema]:
    return await PlayerDataManager(session).get_players()

@router.get("/league/{league_id}/{year}", response_model=List[PlayersSlimSchema])
async def get_players_by_league(
        league_id: str, year: int, session: Session = Depends(create_session)
) -> List[PlayersSlimSchema]:
    return await PlayerDataManager(session).get_players_by_league(league_id, year)


@router.get("/team/{team_id}/{year}", response_model=List[PlayersSlimSchema])
async def get_players_by_team(
        team_id: str, year: int, session: Session = Depends(create_session)
) -> List[PlayersSlimSchema]:
    return await PlayerDataManager(session).get_players_by_team(team_id, year)
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.session import create_session
from schemas.players import PlayerSchema, PlayersSlimSchema
from models.players import PlayerModel
from services import criteria, teammates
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


class ProfileSchema(BaseModel):
    """One Player's page: who they are, what they won, who managed them, and their best-known Teammates.
    Their career, club by club, is GET /player_teams/team_history/{player_id}."""
    player: PlayerSchema
    titles: List[criteria.Held]
    awards: List[criteria.Held]
    national: Optional[criteria.Criterion]  # their senior national team, if they were capped
    caps: Optional[int]
    managers: List[criteria.Held]
    teammates: List[PlayersSlimSchema]


@router.get("/{player_id}/profile", response_model=ProfileSchema)
async def get_profile(player_id: int, session: Session = Depends(create_session)) -> ProfileSchema:
    player = await session.get(PlayerModel, player_id)
    if player is None:
        raise HTTPException(status_code=404, detail="No such player")
    return ProfileSchema(
        player=PlayerSchema(**player.to_dict()),
        titles=await criteria.held_by(session, player_id, "title"),
        awards=await criteria.held_by(session, player_id, "award"),
        national=next(iter(await criteria.resolve(session, [("national", player.national_team)])), None)
        if player.national_team and player.caps else None,
        caps=player.caps if player.national_team else None,
        managers=await criteria.held_by(session, player_id, "manager"),
        teammates=[PlayersSlimSchema(**p.to_dict()) for p in await teammates.best_known_teammates(session, player_id, 24)],
    )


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
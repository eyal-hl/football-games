from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from backend.session import create_session
from schemas.player_team import PlayerTeamHistorySchema, PlayerTeamSchema, SquadFilters, SquadSearchSchema
from services.player_team import PlayerTeamDataManager

router = APIRouter(prefix="/player_teams")


@router.get("/search", response_model=SquadSearchSchema)
async def search_squads(filters: SquadFilters = Depends(), session: Session = Depends(create_session)):
    """Players in a Squad matching every filter in the same Season (Team, League, Season, Nationality, shirt
    number, age, position or a group of them: Goalkeeper, Defender, Midfielder, Forward, part of the name).
    One result per Player and Team, most recent first; the first 100, and how many there are in all."""
    return await PlayerTeamDataManager(session).search_squads(filters)


@router.get("/{player_id}", response_model=List[PlayerTeamSchema])
async def get_player(
        player_id: int, session: Session = Depends(create_session)
) -> List[PlayerTeamSchema]:
    return await PlayerTeamDataManager(session).get_playerTeam(player_id)

@router.get("/team_history/{player_id}", response_model=List[PlayerTeamHistorySchema])
async def get_team_history(
        player_id: int, session: Session = Depends(create_session)
) -> List[PlayerTeamSchema]:
    return await PlayerTeamDataManager(session).get_team_history(player_id)
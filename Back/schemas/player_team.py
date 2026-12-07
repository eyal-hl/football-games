from pydantic import BaseModel
from datetime import date
from typing import List, Optional


class PlayerTeamSchema(BaseModel):
    player_id: int
    team_id: str
    year: int
    player_number: Optional[int]
    age_at_club: Optional[int]
    position: Optional[str]


class PlayerTeamHumanSchema(BaseModel):
    team_id: str
    name: str
    year: int
    player_number: Optional[int]
    age_at_club: Optional[int]
    position: Optional[str]
    nationality: Optional[str]
    birth_date: Optional[date]


class SquadFilters(BaseModel):
    """What a Squad search asks for; every given filter must hold in the same Season."""
    team_id: Optional[str] = None
    league_id: Optional[str] = None
    year: Optional[int] = None
    nationality: Optional[str] = None
    player_number: Optional[int] = None
    age_at_club: Optional[int] = None
    position: Optional[str] = None
    name: Optional[str] = None


class SquadMatchSchema(BaseModel):
    """A Player's time at one Team, counting only the Seasons that matched the search."""
    player_id: int
    name: str
    img_ref: str
    nationality: Optional[str]
    birth_date: Optional[date]
    team_id: str
    team: str
    team_img: str
    years: str
    numbers: List[int]
    position: Optional[str]


class SquadSearchSchema(BaseModel):
    total: int
    results: List[SquadMatchSchema]


class PlayerTeamHistorySchema(BaseModel):
    player_id: int
    team_id: str
    team: str
    team_img: str
    years: str
    league_id: Optional[str]
    league: Optional[str]
    league_img: Optional[str]
from pydantic import BaseModel
from datetime import date
from typing import Optional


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


class CombinedPlayerTeamSchema(BaseModel):
    name: str
    nationality: Optional[str]
    team: str
    years: str
    player_number: Optional[int]
    age_at_club: Optional[int]
    position: Optional[str]
    birth_date: Optional[date]
    league: Optional[str]
    player_id: int
    team_id: str
    league_id: Optional[str]

class PlayerTeamHistorySchema(BaseModel):
    player_id: int
    team_id: str
    team: str
    team_img: str
    years: str
    league_id: Optional[str]
    league: Optional[str]
    league_img: Optional[str]
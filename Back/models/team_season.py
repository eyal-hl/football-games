from sqlalchemy.orm import Mapped, mapped_column
from models.base import SQLModel


class TeamSeasonModel(SQLModel):
    """Which League a Team was in for one Season. Only Seasons in a scraped League have a row."""
    __tablename__ = "teamSeason"

    team_id: Mapped[str] = mapped_column("team_id", primary_key=True)
    year: Mapped[int] = mapped_column("year", primary_key=True)
    league_id: Mapped[str] = mapped_column("league_id")

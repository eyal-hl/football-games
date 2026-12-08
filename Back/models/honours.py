from sqlalchemy.orm import Mapped, mapped_column
from models.base import SQLModel


class PlayerHonourModel(SQLModel):
    """A title or award from a Player's Transfermarkt achievements page (scraper step `honours`)."""
    __tablename__ = "playerHonour"

    player_id: Mapped[int] = mapped_column("player_id", primary_key=True)
    honour: Mapped[str] = mapped_column("honour", primary_key=True)  # Transfermarkt's trophy id
    year: Mapped[int] = mapped_column("year", primary_key=True)
    team_id: Mapped[str] = mapped_column("team_id", primary_key=True)  # '' when no club
    name: Mapped[str] = mapped_column("name")


class SpecialHonourModel(SQLModel):
    """Which honours a title Special is (Serie A winner is 'erfolge/13')."""
    __tablename__ = "specialHonour"

    special_id: Mapped[str] = mapped_column("special_id", primary_key=True)
    honour: Mapped[str] = mapped_column("honour", primary_key=True)

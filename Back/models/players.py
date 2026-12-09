from typing import Optional

from sqlalchemy.orm import Mapped, mapped_column
from models.base import SQLModel
from datetime import date


class PlayerModel(SQLModel):
    __tablename__ = "players"

    player_id: Mapped[int] = mapped_column("player_id", primary_key=True)
    name: Mapped[str] = mapped_column("name")
    ref: Mapped[str] = mapped_column("ref")
    img_ref: Mapped[str] = mapped_column("img_ref")
    nationality: Mapped[Optional[str]] = mapped_column("nationality")
    birth_date: Mapped[Optional[date]] = mapped_column("birth_date")
    name_unaccented: Mapped[str] = mapped_column("name_unaccented")
    # How well known, for ranking: computed by the scraper (scraper/store.py, FAME_SQL) from the career.
    fame: Mapped[int] = mapped_column("fame", default=0)
    # 1 once the scraper has read their achievements page into playerHonour (even if they won nothing).
    honours_known: Mapped[int] = mapped_column("honours_known", default=0)
    # Their senior national team (Transfermarkt slug, e.g. 'argentinien', and name) and caps, from the same scrape.
    national_team: Mapped[Optional[str]] = mapped_column("national_team", default=None)
    national_name: Mapped[Optional[str]] = mapped_column("national_name", default=None)
    caps: Mapped[Optional[int]] = mapped_column("caps", default=None)

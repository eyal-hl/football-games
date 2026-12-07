from typing import List, Optional

from sqlalchemy import and_, case, func, or_, select
from unidecode import unidecode

from models.player_team import PlayerTeamModel
from models.players import PlayerModel
from models.team_season import TeamSeasonModel
from schemas.players import PlayerSchema, PlayersSlimSchema
from services.base import BaseDataManager


# The search box shows the top 30; a little more leaves room without sorting every match into the reply.
SEARCH_LIMIT = 50


class PlayerDataManager(BaseDataManager):
    async def get_player(self, player_id: int) -> PlayersSlimSchema:
        stmt = select(PlayerModel).where(PlayerModel.player_id == player_id)
        model = await self.get_one(stmt)

        return PlayersSlimSchema(**model.to_dict())

    async def get_players(self) -> List[PlayersSlimSchema]:
        schemas: List[PlayersSlimSchema] = list()

        stmt = select(PlayerModel).order_by(PlayerModel.birth_date.desc())

        for model in await self.get_all(stmt):
            schemas += [PlayersSlimSchema(**model.to_dict())]

        return schemas

    async def search_players(self, name: str, search_from_middle: bool) -> List[PlayersSlimSchema]:
        """Players whose name contains `name` (or starts with it), best match first.

        Ranked by how the name matches: a whole word of it, or all of it ("Messi" in "Lionel Messi"), then the
        start of the name, then the start of a later word, then anywhere. Within a rank, longer
        careers (more Squad Memberships) first, so the well-known Player comes before his namesakes.
        """
        query = unidecode(name).strip().lower()
        full = func.lower(PlayerModel.name_unaccented)
        career = (select(func.count()).where(PlayerTeamModel.player_id == PlayerModel.player_id)
                  .correlate(PlayerModel).scalar_subquery())
        rank = case(
            (or_(full == query, full.like(f"{query} %"), full.like(f"% {query}"), full.like(f"% {query} %")), 1),
            (full.like(f"{query}%"), 2),
            (full.like(f"% {query}%"), 3),
            else_=4,
        )
        stmt = (select(PlayerModel)
                .where(full.like(("%" if search_from_middle else "") + query + "%"))
                .order_by(rank, career.desc(), PlayerModel.name)
                .limit(SEARCH_LIMIT))
        return [PlayersSlimSchema(**model.to_dict()) for model in await self.get_all(stmt)]

    async def get_nationalities(self) -> list[str]:
        stmt = select(PlayerModel.nationality).group_by(
            PlayerModel.nationality)
        result = await self.get_all(stmt)
        result.remove(None)
        return result

    async def get_players_by_league(self, league_id: str, year: int) -> List[PlayersSlimSchema]:
        schemas: List[PlayersSlimSchema] = list()
        stmt = (select(PlayerModel)
                .join(PlayerTeamModel, onclause=PlayerModel.player_id == PlayerTeamModel.player_id)
                .join(TeamSeasonModel, onclause=and_(TeamSeasonModel.team_id == PlayerTeamModel.team_id,
                                                     TeamSeasonModel.year == PlayerTeamModel.year))
                .where(TeamSeasonModel.league_id == league_id, PlayerTeamModel.year == year)).distinct()
        for model in await self.get_all(stmt):
            schemas += [PlayersSlimSchema(**model.to_dict())]
        return schemas

    async def get_players_by_team(self, team_id: str, year: int) -> List[PlayersSlimSchema]:
        schemas: List[PlayersSlimSchema] = list()
        stmt = (select(PlayerModel)
                .join(PlayerTeamModel, onclause=PlayerModel.player_id == PlayerTeamModel.player_id)
                .where(PlayerTeamModel.team_id == team_id, PlayerTeamModel.year == year)).distinct()
        for model in await self.get_all(stmt):
            schemas += [PlayersSlimSchema(**model.to_dict())]
        return schemas

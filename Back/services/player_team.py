from typing import List

from sqlalchemy import select, and_, desc, func

from unidecode import unidecode
from models.player_team import PlayerTeamModel
from schemas.player_team import (PlayerTeamHistorySchema, PlayerTeamSchema, SquadFilters, SquadMatchSchema,
                                 SquadSearchSchema)
from models.players import PlayerModel
from models.teams import TeamModel
from models.leagues import LeagueModel
from models.team_season import TeamSeasonModel
from services.base import BaseDataManager
from utils import format_number_ranges, format_team_years

# Transfermarkt's positions, under the four a fan would search by. A position not listed here matches only itself.
POSITION_GROUPS = {
    "Goalkeeper": ["Goalkeeper"],
    "Defender": ["Centre-Back", "Right-Back", "Left-Back", "Defender", "Sweeper"],
    "Midfielder": ["Central Midfield", "Defensive Midfield", "Attacking Midfield", "Right Midfield",
                   "Left Midfield", "Midfielder", "Mittelfeld"],
    "Forward": ["Centre-Forward", "Striker", "Right Winger", "Left Winger", "Second Striker"],
}


class PlayerTeamDataManager(BaseDataManager):
    async def get_playerTeam(self, player_id: int) -> List[PlayerTeamSchema]:
        stmt = select(PlayerTeamModel).where(
            PlayerTeamModel.player_id == player_id)
        schemas = []
        for model in await self.get_all(stmt):
            schemas += [PlayerTeamSchema(**model.to_dict())]
        return schemas

    async def search_squads(self, filters: SquadFilters, limit: int = 100) -> SquadSearchSchema:
        """Players who were in a Squad matching every filter in the same Season: one result per Player and
        Team, with the matching Seasons. Most recent first. No filters, no results (it would be everyone)."""
        pt, p, t, ts = PlayerTeamModel, PlayerModel, TeamModel, TeamSeasonModel
        conditions = []
        if filters.team_id:
            conditions.append(pt.team_id == filters.team_id)
        if filters.league_id:
            conditions.append(ts.league_id == filters.league_id)
        if filters.year is not None:
            conditions.append(pt.year == filters.year)
        if filters.nationality:
            conditions.append(p.nationality == filters.nationality)
        if filters.player_number is not None:
            conditions.append(pt.player_number == filters.player_number)
        if filters.age_at_club is not None:
            conditions.append(pt.age_at_club == filters.age_at_club)
        if filters.position:
            conditions.append(pt.position.in_(POSITION_GROUPS.get(filters.position, [filters.position])))
        if filters.name:
            conditions.append(func.lower(p.name_unaccented).like(f"%{unidecode(filters.name).strip().lower()}%"))
        if not conditions:
            return SquadSearchSchema(total=0, results=[])

        grouped = (select(pt.player_id, pt.team_id, p.name, p.img_ref, p.nationality, p.birth_date,
                          t.name.label("team"), t.img_ref.label("team_img"),
                          func.group_concat(pt.year).label("years"),
                          func.group_concat(pt.player_number.distinct()).label("numbers"),
                          func.max(pt.position).label("position"),
                          func.max(pt.year).label("last"), func.count().label("seasons"))
                   .join(p, p.player_id == pt.player_id)
                   .join(t, t.team_id == pt.team_id)
                   .outerjoin(ts, and_(ts.team_id == pt.team_id, ts.year == pt.year))
                   .where(*conditions)
                   .group_by(pt.player_id, pt.team_id))
        total = await self.session.scalar(select(func.count()).select_from(grouped.subquery()))
        rows = await self.session.execute(
            grouped.order_by(desc("last"), desc("seasons"), p.name).limit(limit))
        results = [SquadMatchSchema(
            player_id=r.player_id, team_id=r.team_id, name=r.name, img_ref=r.img_ref,
            nationality=r.nationality, birth_date=r.birth_date, team=r.team, team_img=r.team_img,
            years=format_number_ranges(sorted({int(y) for y in r.years.split(",")})),
            numbers=sorted({int(n) for n in (r.numbers or "").split(",") if n}),
            position=r.position or None) for r in rows]
        return SquadSearchSchema(total=total or 0, results=results)

    async def get_team_history(self, player_id: int) -> List[PlayerTeamHistorySchema]:
        stmt = (
            select(PlayerTeamModel, TeamModel, LeagueModel)
            .join(TeamModel, onclause=PlayerTeamModel.team_id == TeamModel.team_id)
            .outerjoin(TeamSeasonModel, onclause=and_(TeamSeasonModel.team_id == PlayerTeamModel.team_id,
                                                      TeamSeasonModel.year == PlayerTeamModel.year))
            .outerjoin(LeagueModel, onclause=TeamSeasonModel.league_id == LeagueModel.league_id)
            .where(PlayerTeamModel.player_id == player_id)
            .order_by(PlayerTeamModel.year)
        )
        combined_list = []
        schemas = []
        result = await self.session.execute(stmt)
        for row in result.fetchall():
            playerTeam: dict = row[0].to_dict()
            team: dict = row[1].to_dict()
            league = row[2]
            combined = {'player_id': player_id, 'team_id': playerTeam['team_id'],
                        'team': team['name'], 'team_img': team['img_ref'],
                        'year': playerTeam['year'],
                        'league_id': league.league_id if league else None,
                        'league': league.name if league else None,
                        'league_img': league.img_ref if league else None}
            combined_list.append(combined)
        formatted = format_team_years(combined_list)
        for combined in formatted:
            schemas += [
                PlayerTeamHistorySchema(**combined)]
        return schemas
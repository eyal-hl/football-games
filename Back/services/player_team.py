from typing import List

from sqlalchemy import select, and_, desc, asc

from unidecode import unidecode
from models.player_team import PlayerTeamModel
from schemas.player_team import PlayerTeamHistorySchema, PlayerTeamSchema, CombinedPlayerTeamSchema
from models.players import PlayerModel
from models.teams import TeamModel
from models.leagues import LeagueModel
from models.team_season import TeamSeasonModel
from services.base import BaseDataManager
from datetime import date
from utils import format_team_years


class PlayerTeamDataManager(BaseDataManager):
    async def get_playerTeam(self, player_id: int) -> List[PlayerTeamSchema]:
        stmt = select(PlayerTeamModel).where(
            PlayerTeamModel.player_id == player_id)
        schemas = []
        for model in await self.get_all(stmt):
            schemas += [PlayerTeamSchema(**model.to_dict())]
        return schemas

    async def search_playerTeams(self, player_id: str, name: str, nationality: str, year: str, player_number: str,
                                 age_at_club: str,
                                 position: str, team: str, team_id: str, league: str, league_id: str) -> List[
            CombinedPlayerTeamSchema]:
        schemas: List[CombinedPlayerTeamSchema] = []
        combined_list = []
        conditions = []

        # Add conditions based on input values
        if player_id:
            conditions.append(PlayerTeamModel.player_id == player_id)
        if name:
            conditions.append(PlayerModel.name_unaccented.ilike(
                '%' + unidecode(name) + '%'))

        if nationality:
            conditions.append(PlayerModel.nationality.ilike(
                '%' + nationality + '%'))

        if year:
            conditions.append(PlayerTeamModel.year.like(year))

        if player_number:
            conditions.append(
                PlayerTeamModel.player_number.like(player_number))

        if age_at_club:
            conditions.append(PlayerTeamModel.age_at_club.like(age_at_club))

        if position:
            conditions.append(PlayerTeamModel.position.like(position))

        if team:
            conditions.append(TeamModel.name.ilike('%' + team + "%"))

        if team_id:
            conditions.append(
                PlayerTeamModel.team_id.ilike('%' + team_id + "%"))

        if league:
            conditions.append(LeagueModel.name.ilike('%' + league + "%"))

        if league_id:
            conditions.append(TeamSeasonModel.league_id.ilike('%' + league_id + "%"))

        # Build the final where clause

        if len(conditions) == 0:
            return [CombinedPlayerTeamSchema(name='name', nationality='nationality',
                                             team='name', player_number=0, age_at_club=0,
                                             position='Attacking Midfield, Central Midfield, Centre-Back, Centre-Forward, Defender, Defensive Midfield, Goalkeeper, Left Midfield, Left Winger, Left-Back, Mittelfeld, Right Midfield, Right Winger, Right-Back, Second Striker, Striker, Sweeper',
                                             birth_date=date(2001, 4, 3), years="year", league='name',
                                             team_id='team_id',
                                             league_id='league_id', player_id=0
                                             )]

        where_clause = and_(*conditions)

        stmt = (
            select(PlayerTeamModel, PlayerModel, TeamModel, LeagueModel)
            .join(PlayerModel, onclause=PlayerTeamModel.player_id == PlayerModel.player_id)
            .join(TeamModel, onclause=PlayerTeamModel.team_id == TeamModel.team_id)
            .outerjoin(TeamSeasonModel, onclause=and_(TeamSeasonModel.team_id == PlayerTeamModel.team_id,
                                                      TeamSeasonModel.year == PlayerTeamModel.year))
            .outerjoin(LeagueModel, onclause=TeamSeasonModel.league_id == LeagueModel.league_id)
            .where(where_clause)
            .order_by(desc(PlayerTeamModel.year), asc(PlayerTeamModel.player_number))
            .limit(100)
        )
        result = await self.session.execute(stmt)
        for row in result.fetchall():
            playerTeam: dict = row[0].to_dict()
            player: dict = row[1].to_dict()
            team: dict = row[2].to_dict()
            league = row[3]
            combined = {'player_id': playerTeam['player_id'], 'team_id': playerTeam['team_id'],
                        'year': playerTeam['year'],
                        'player_number': playerTeam['player_number'],
                        'age_at_club': playerTeam['age_at_club'], 'position': playerTeam['position'],
                        'name': player['name'], 'nationality': player['nationality'],
                        'team': team['name'],
                        'birth_date': player['birth_date'],
                        'league_id': league.league_id if league else None,
                        'league': league.name if league else None}
            combined_list.append(combined)
        formatted = format_team_years(combined_list)
        for combined in formatted:
            schemas += [
                CombinedPlayerTeamSchema(**combined)]
        return schemas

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
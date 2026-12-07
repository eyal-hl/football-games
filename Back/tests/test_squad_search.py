"""Squad search: every filter must hold in the same Season (see the world in conftest.py)."""
from sqlalchemy import update

from models.player_team import PlayerTeamModel
from schemas.player_team import SquadFilters
from services.player_team import PlayerTeamDataManager


async def search(session, **filters):
    found = await PlayerTeamDataManager(session).search_squads(SquadFilters(**filters))
    return {(r.player_id, r.team_id, r.years) for r in found.results}


async def test_one_result_per_player_and_team_with_the_matching_seasons(session):
    assert await search(session, team_id="a") == {(1, "a", "2010"), (2, "a", "2010-2012"), (3, "a", "2011-2012")}


async def test_filters_must_hold_in_the_same_season(session):
    assert await search(session, team_id="a", year=2011) == {(2, "a", "2011"), (3, "a", "2011")}
    # Player 1 is Argentine and played for B, but only in l2 (2015); B's l1 Season had no Argentines.
    assert await search(session, nationality="Argentina", league_id="l1", team_id="b") == set()
    assert await search(session, nationality="Argentina", league_id="l2") == {(1, "b", "2015"), (6, "b", "2015")}


async def test_a_position_group_covers_its_positions(session):
    await session.execute(update(PlayerTeamModel).where(PlayerTeamModel.player_id == 5).values(position="Left Winger"))
    await session.execute(update(PlayerTeamModel).where(PlayerTeamModel.player_id == 4, PlayerTeamModel.year == 2013)
                          .values(position="Centre-Back", player_number=4))
    assert await search(session, team_id="d", position="Forward") == {(5, "d", "2013")}
    assert await search(session, team_id="d", position="Centre-Back") == {(4, "d", "2013")}
    assert await search(session, player_number=4) == {(4, "d", "2013")}


async def test_no_filters_finds_nothing_rather_than_everyone(session):
    found = await PlayerTeamDataManager(session).search_squads(SquadFilters())
    assert found.total == 0 and found.results == []

"""A Player's history and league listings use the League of each Season."""
from services.player_team import PlayerTeamDataManager
from services.players import PlayerDataManager


async def test_history_splits_a_team_by_league_and_keeps_unknown_leagues(session):
    history = await PlayerTeamDataManager(session).get_team_history(1)
    assert [(h.team_id, h.league_id, h.years) for h in history] == [("a", "l1", "2010"), ("b", "l2", "2015")]
    history = await PlayerTeamDataManager(session).get_team_history(2)
    assert [(h.team_id, h.league_id, h.years) for h in history] == [("a", "l1", "2010-2012"), ("e", None, "2016")]


async def test_players_by_league_and_season(session):
    players = await PlayerDataManager(session).get_players_by_league("l2", 2015)
    assert {p.player_id for p in players} == {1, 6}
    assert await PlayerDataManager(session).get_players_by_league("l1", 2015) == []

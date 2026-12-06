"""Grid Answers for Criteria that involve another Player (the Teammates rule)."""
from services.games.grid import GridDataManager


async def answers(session, type1, value1, type2, value2):
    result = await GridDataManager(session).all_answers(type1=type1, value1=value1, type2=type2, value2=value2)
    return {p.player_id for p in result}


async def test_nationality_and_player_excludes_that_player(session):
    assert await answers(session, "nationality", "Argentina", "player", "1") == {2, 6}


async def test_player_and_player_means_teammates_of_both(session):
    assert await answers(session, "player", "2", "player", "4") == {3}


async def test_team_and_player_can_be_met_in_different_seasons(session):
    # Player 1 played for B in 2015 but was a teammate of 2 at A in 2010.
    assert await answers(session, "team", "b", "player", "2") == {1, 3}


async def test_manager_and_player(session):
    # The Boss managed B in 2012: Players 3 and 4. Teammates of 5: 4 (D 2013) and 6.
    assert await answers(session, "manager", "boss", "player", "5") == {4}


async def test_argument_order_does_not_matter(session):
    assert await answers(session, "player", "5", "manager", "boss") == {4}

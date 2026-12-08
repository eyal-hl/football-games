"""Grid Answers: Players who satisfy both Criteria of a Cell (see the world in conftest.py)."""
import pytest

from services import criteria


async def answers(session, a, b):
    return {p.player_id for p in await criteria.answers(session, a, b)}


async def test_nationality_and_player_excludes_that_player(session):
    assert await answers(session, ("nationality", "Argentina"), ("player", "1")) == {2, 6}


async def test_player_and_player_means_teammates_of_both(session):
    assert await answers(session, ("player", "2"), ("player", "4")) == {3}


async def test_team_and_player_can_be_met_in_different_seasons(session):
    # Player 1 played for B in 2015 but was a teammate of 2 at A in 2010.
    assert await answers(session, ("team", "b"), ("player", "2")) == {1, 3}


async def test_manager_means_played_for_the_team_in_a_season_they_managed(session):
    # The Boss managed B in 2012 only: Players 3 and 4, not Players 1 and 6 (B 2015).
    assert await answers(session, ("manager", "boss"), ("nationality", "Spain")) == {3, 4}
    assert await answers(session, ("manager", "boss"), ("nationality", "Argentina")) == set()


async def test_title_goes_by_the_achievements_page_where_we_have_one(session):
    # A won the Cup in 2010 with 1 and 2 in its Squad. 2's achievements page doesn't list it (left early);
    # 1 has no page read, so their Squad counts. 5's page lists it, won with a club we don't scrape.
    assert await answers(session, ("title", "cup"), ("team", "a")) == {1}
    assert await answers(session, ("title", "cup"), ("nationality", "Brazil")) == {5}


async def test_league_counts_every_team_in_it(session):
    assert await answers(session, ("league", "l1"), ("nationality", "Brazil")) == {5}


async def test_league_uses_the_league_the_team_was_in_that_season(session):
    # B was in l1 in 2012 (Players 3, 4) and in l2 in 2015 (Players 1, 6).
    assert await answers(session, ("league", "l2"), ("team", "b")) == {1, 6}
    assert await answers(session, ("league", "l2"), ("nationality", "Spain")) == set()


async def test_a_season_outside_every_scraped_league_counts_for_no_league(session):
    # E 2016 (Players 2 and 3) belongs to no League; neither Player was ever in l2.
    assert await answers(session, ("league", "l2"), ("team", "e")) == set()


async def test_order_of_criteria_does_not_matter(session):
    assert await answers(session, ("player", "5"), ("manager", "boss")) == {4}
    assert await answers(session, ("manager", "boss"), ("player", "5")) == {4}


async def test_two_different_nationalities_are_rejected(session):
    with pytest.raises(criteria.InvalidCriterion):
        await answers(session, ("nationality", "Spain"), ("nationality", "Brazil"))


async def test_is_answer(session):
    assert await criteria.is_answer(session, 3, ("team", "b"), ("player", "2"))
    assert not await criteria.is_answer(session, 4, ("team", "b"), ("player", "2"))


async def test_board_answers_every_cell_and_leaves_impossible_cells_empty(session):
    result = await criteria.board(session, [("team", "b"), ("nationality", "Spain")],
                                  [("player", "2"), ("nationality", "Brazil")])
    assert result == [[[1, 3], []], [[3], []]]


async def test_matching_satisfies_every_criterion(session):
    # Played for A, for B, and with Player 4: only 3.
    result = await criteria.matching(session, [("team", "a"), ("team", "b"), ("player", "4")])
    assert result.total == 1 and [p.player_id for p in result.players] == [3]


async def test_matching_puts_longer_careers_first_and_limit_keeps_the_total(session):
    # Argentina: 1 (2 Seasons), 2 (4 Seasons), 6 (2 Seasons).
    result = await criteria.matching(session, [("nationality", "Argentina")], limit=2)
    assert result.total == 3
    assert [p.player_id for p in result.players] == [2, 1]


async def test_matching_rejects_two_nationalities_and_no_criteria(session):
    with pytest.raises(criteria.InvalidCriterion):
        await criteria.matching(session, [("nationality", "Spain"), ("team", "a"), ("nationality", "Brazil")])
    with pytest.raises(criteria.InvalidCriterion):
        await criteria.matching(session, [])


async def test_position_number_and_decade(session):
    from sqlalchemy import update
    from datetime import date
    from models.player_team import PlayerTeamModel
    from models.players import PlayerModel
    await session.execute(update(PlayerTeamModel).where(PlayerTeamModel.player_id == 3, PlayerTeamModel.year == 2012,
                                                        PlayerTeamModel.team_id == "b")
                          .values(position="Goalkeeper", player_number=1))
    await session.execute(update(PlayerModel).where(PlayerModel.player_id.in_([2, 3])).values(birth_date=date(1985, 5, 1)))
    # Wore #1 and played for A, at any time: only 3 (who wore it at B).
    assert await answers(session, ("number", "1"), ("team", "a")) == {3}
    assert await answers(session, ("position", "Goalkeeper"), ("nationality", "Spain")) == {3}
    assert await answers(session, ("decade", "1980"), ("team", "e")) == {2, 3}
    with pytest.raises(criteria.InvalidCriterion):
        await answers(session, ("decade", "1980"), ("decade", "1990"))


async def test_new_kinds_have_names(session):
    found = await criteria.resolve(session, [("number", "10"), ("decade", "1980"), ("position", "Forward")])
    assert [c.name for c in found] == ["#10", "1980s", "Forward"]


async def test_at_least_some_of_the_criteria(session):
    # A: 1, 2, 3. B: 1, 3, 4, 6. C: 5, 6. Two of the three: 1 (A, B), 3 (A, B), 6 (B, C).
    refs = [("team", "a"), ("team", "b"), ("team", "c")]
    result = await criteria.matching(session, refs, at_least=2)
    assert {p.player_id for p in result.players} == {1, 3, 6} and result.total == 3 and result.met == [2, 2, 2]
    which = {p.player_id: w for p, w in zip(result.players, result.which)}
    assert which == {1: [0, 1], 3: [0, 1], 6: [1, 2]}
    one = await criteria.matching(session, refs, at_least=1)
    assert one.total == 6


async def test_at_least_allows_criteria_that_cannot_all_hold(session):
    # Two Nationalities can't both hold, but "one of them" can.
    result = await criteria.matching(session, [("nationality", "Spain"), ("nationality", "Brazil")], at_least=1)
    assert {p.player_id for p in result.players} == {3, 4, 5}


async def test_musts_hold_whatever_at_least_says(session):
    # Must be Argentine (1, 2, 6), and play for one of A, C: 1 and 2 (A), 6 (C).
    result = await criteria.matching(session, [("team", "a"), ("team", "c")], at_least=1,
                                     must=[("nationality", "Argentina")])
    assert {p.player_id for p in result.players} == {1, 2, 6}
    # Without the must, 3 (A) and 5 (C) would fit too.
    assert (await criteria.matching(session, [("team", "a"), ("team", "c")], at_least=1)).total == 5
    # Only musts: every one of them.
    only = await criteria.matching(session, [], must=[("nationality", "Argentina"), ("team", "b")])
    assert {p.player_id for p in only.players} == {1, 6}

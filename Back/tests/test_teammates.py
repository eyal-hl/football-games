import pytest

from services import teammates


async def test_connection_lists_shared_team_seasons_grouped_into_ranges(session):
    result = await teammates.connection(session, 2, 3)
    assert [(c.team_name, c.years) for c in result] == [("Team A", "2011-2012"), ("Team E", "2016")]


async def test_connection_is_empty_when_players_never_shared_a_squad(session):
    assert await teammates.connection(session, 1, 3) == []


async def test_connections_answers_each_other_player_in_the_order_asked(session):
    result = await teammates.connections(session, 2, [3, 1, 99])
    assert [m.player_id for m in result] == [3, 1, 99]
    assert [[(c.team_name, c.years) for c in m.connections] for m in result] == [
        [("Team A", "2011-2012"), ("Team E", "2016")],
        [("Team A", "2010")],
        [],
    ]


async def test_path_finds_the_shortest_chain_of_teammates(session):
    assert await teammates.path(session, 1, 5) == [1, 6, 5]


async def test_path_always_runs_from_first_to_second_player(session):
    assert await teammates.path(session, 5, 1) == [5, 6, 1]


async def test_path_to_self_is_just_the_player(session):
    assert await teammates.path(session, 4, 4) == [4]


async def test_path_avoids_excluded_teams(session):
    assert await teammates.path(session, 1, 5, exclude_teams=["c"]) == [1, 2, 3, 4, 5]


async def test_path_avoids_excluded_players(session):
    assert await teammates.path(session, 1, 5, exclude_players=[6]) == [1, 2, 3, 4, 5]


async def test_path_is_empty_when_no_chain_exists(session):
    assert await teammates.path(session, 1, 5, exclude_players=[6], exclude_teams=["d"]) == []


@pytest.mark.parametrize("player, expected", [(1, {2, 6}), (4, {3, 5}), (3, {2, 4})])
async def test_teammates_of_excludes_the_player_themself(session, player, expected):
    from sqlalchemy import select
    rows = await session.scalars(select(teammates.teammates_of(player).c.player_id))
    assert set(rows.all()) == expected


async def test_best_known_teammates_come_most_famous_first(session):
    mates = await teammates.best_known_teammates(session, 2, 10)
    assert {p.player_id for p in mates} == {1, 3}

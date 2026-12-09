"""Turning Criterion references into displayable Criteria."""
import pytest

from services import criteria


async def test_resolve_keeps_order_and_skips_unknown_codes(session):
    result = await criteria.resolve(session, [("player", "3"), ("team", "a"), ("team", "nope"),
                                              ("manager", "boss"), ("title", "cup"), ("league", "l1"),
                                              ("nationality", "England")])
    assert [(c.type, c.code, c.name) for c in result] == [
        ("player", "3", "P3"), ("team", "a", "Team A"), ("manager", "boss", "The Boss"),
        ("title", "cup", "The Cup"), ("league", "l1", "League One"), ("nationality", "England", "England")]


async def test_images_are_the_big_size(session):
    [league] = await criteria.resolve(session, [("league", "l1")])
    assert league.image == "https://x/big/l1.png"


async def test_nationality_image_is_its_flag(session):
    [england] = await criteria.resolve(session, [("nationality", "England")])
    assert england.image.startswith("https://")


async def test_a_special_is_only_found_under_its_own_kind(session):
    assert await criteria.resolve(session, [("title", "boss"), ("manager", "cup")]) == []


async def test_catalogue_lists_every_kind_but_players(session):
    kinds = {c.type for c in await criteria.catalogue(session)}
    # National teams need NATIONAL_FEWEST capped Players to be listed; the tiny world has fewer.
    assert kinds == {"nationality", "league", "team", "title", "manager", "position", "number", "decade", "award"}


@pytest.mark.parametrize("ref, expected", [("team:real_madrid", ("team", "real_madrid")),
                                           ("nationality:Korea, South", ("nationality", "Korea, South"))])
def test_parse_ref(ref, expected):
    assert criteria.parse_ref(ref) == expected


@pytest.mark.parametrize("ref", ["real_madrid", "club:x", "team:"])
def test_parse_ref_rejects_malformed(ref):
    with pytest.raises(criteria.InvalidCriterion):
        criteria.parse_ref(ref)


async def test_a_player_holds_the_titles_and_managers_of_their_squads(session):
    titles = await criteria.held_by(session, 1, "title")
    assert [(h.criterion.code, h.years) for h in titles] == [("cup", [2010])]
    managers = await criteria.held_by(session, 3, "manager")
    assert [(h.criterion.code, h.years) for h in managers] == [("boss", [2012])]
    assert await criteria.held_by(session, 4, "title") == []


async def test_awards_and_national_teams_are_criteria(session):
    world_cup = await criteria.matching(session, [("award", "world_cup")])
    assert {p.player_id for p in world_cup.players} == {1, 3}
    argentina = await criteria.matching(session, [("national", "argentinien")])
    assert {p.player_id for p in argentina.players} == {1, 2, 6}
    both = await criteria.matching(session, [("award", "world_cup"), ("national", "argentinien")])
    assert [p.player_id for p in both.players] == [1]
    [shown] = await criteria.resolve(session, [("national", "argentinien")])
    assert shown.name == "Argentina"


async def test_a_player_has_one_national_team(session):
    with pytest.raises(criteria.InvalidCriterion):
        await criteria.matching(session, [("national", "argentinien"), ("national", "spanien")])


async def test_a_title_won_abroad_still_shows_on_the_players_page(session):
    titles = await criteria.held_by(session, 5, "title")
    assert [h.criterion.code for h in titles] == ["cup"]


async def test_a_player_holds_their_awards(session):
    assert [(h.criterion.code, h.years) for h in await criteria.held_by(session, 1, "award")] == [("world_cup", [2014])]
    assert await criteria.held_by(session, 2, "award") == []

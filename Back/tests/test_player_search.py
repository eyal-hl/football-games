"""Player search: best match first, then the best-known Player."""
from models.player_team import PlayerTeamModel
from models.players import PlayerModel
from services.players import PlayerDataManager


async def add(session, pid, name, seasons=0, unaccented=None, fame=None):
    session.add(PlayerModel(player_id=pid, name=name, name_unaccented=unaccented or name, ref="", img_ref="",
                            nationality=None, birth_date=None, fame=seasons if fame is None else fame))
    for year in range(2000, 2000 + seasons):
        session.add(PlayerTeamModel(player_id=pid, team_id="a", year=year, player_number=None,
                                    age_at_club=None, position=None))
    await session.commit()


async def names(session, query, from_middle=True):
    return [p.name for p in await PlayerDataManager(session).search_players(query, from_middle)]


async def test_a_whole_word_beats_a_name_that_only_starts_with_it(session):
    await add(session, 101, "Messias Conceicao", seasons=9)
    await add(session, 102, "René Messinger", seasons=9, unaccented="Rene Messinger")
    await add(session, 103, "Lionel Messi", seasons=3)
    assert (await names(session, "messi"))[0] == "Lionel Messi"


async def test_the_longer_career_comes_first_among_equal_matches(session):
    await add(session, 104, "Ronaldo", seasons=2)
    await add(session, 105, "Cristiano Ronaldo", seasons=20)
    await add(session, 106, "Ronaldo Vanin", seasons=1)
    assert await names(session, "Ronaldo") == ["Cristiano Ronaldo", "Ronaldo", "Ronaldo Vanin"]


async def test_accents_and_case_do_not_matter(session):
    await add(session, 107, "Luka Modrić", seasons=15, unaccented="Luka Modric")
    assert await names(session, "MODRIĆ") == ["Luka Modrić"]


async def test_without_from_middle_only_names_that_start_with_it(session):
    await add(session, 108, "Lionel Messi", seasons=3)
    await add(session, 109, "Messias", seasons=1)
    assert await names(session, "messi", from_middle=False) == ["Messias"]


async def test_the_better_known_player_comes_first(session):
    await add(session, 107, "Ben Amos", seasons=10, fame=10)
    await add(session, 108, "Wayne Amos", seasons=6, fame=6000)
    assert await names(session, "Amos") == ["Wayne Amos", "Ben Amos"]


async def test_well_known_lists_the_most_famous_first(session):
    await add(session, 107, "Ben Amos", fame=10)
    await add(session, 108, "Wayne Amos", fame=6000)
    found = await PlayerDataManager(session).well_known(limit=2)
    assert [p.name for p in found] == ["Wayne Amos", "Ben Amos"]


async def test_a_later_word_starting_with_it_counts_as_much_as_the_first(session):
    await add(session, 110, "Demba Ba", fame=10000)
    await add(session, 111, "Ousmane Dembélé", fame=150000, unaccented="Ousmane Dembele")
    assert await names(session, "demb") == ["Ousmane Dembélé", "Demba Ba"]

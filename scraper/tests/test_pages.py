"""Parsing saved Transfermarkt pages (tests/pages/, trimmed to the parts we read)."""
from pathlib import Path

import pages
from pages import Membership, Player, Spell

PAGES = Path(__file__).parent / "pages"


def page(name: str) -> str:
    return (PAGES / f"{name}.html").read_text(encoding="utf-8")


def test_paths():
    assert pages.league_path("premier_league_GB1") == "/premier_league/startseite/wettbewerb/GB1"
    assert pages.league_path("2_bundesliga_L2", 1999) == "/2_bundesliga/startseite/wettbewerb/L2/saison_id/1999"
    assert pages.league_winners_path("premier_league_GB1") == "/premier_league/erfolge/wettbewerb/GB1"
    ref = "/real-madrid/startseite/verein/418/saison_id/2023"
    assert pages.squad_path(ref, 2020) == "/real-madrid/startseite/verein/418/saison_id/2020"
    assert pages.season_of(ref) == 2023
    assert pages.slug(ref) == "real_madrid"


def test_squad_reads_every_player_and_membership():
    players, memberships = pages.squad(page("squad_real_madrid_2023"), "real_madrid", 2023)
    assert len(players) == len(memberships) == 37
    assert players[0] == Player(108390, "Thibaut Courtois",
                                "https://img.a.transfermarkt.technology/portrait/medium/108390-1717280733.jpg?lm=4711",
                                "1992-05-11", "Belgium", "/thibaut-courtois/profil/spieler/108390")
    assert memberships[0] == Membership(108390, 2023, 1, "real_madrid", 32, "Goalkeeper")


def test_squad_of_an_old_season():
    players, memberships = pages.squad(page("squad_hapoel_tel_aviv_1999"), "hapoel_tel_aviv", 1999)
    assert len(players) == 24
    assert players[0].birth_date == "1971-09-07"
    assert memberships[0] == Membership(44877, 1999, 1, "hapoel_tel_aviv", 28, "Goalkeeper")


def test_squad_page_without_a_squad_table_is_none():
    assert pages.squad(page("squad_hapoel_tel_aviv_1975"), "hapoel_tel_aviv", 1975) is None


def test_birth_dates_in_either_format():
    assert pages._birth_date_and_age("11/05/1992 (32)") == ("1992-05-11", 32)
    assert pages._birth_date_and_age("11.05.1992 (32)") == ("1992-05-11", 32)
    assert pages._birth_date_and_age("- (-)") == (None, None)
    assert pages._birth_date_and_age("N/A (N/A)") == (None, None)
    assert pages._birth_date_and_age(None) == (None, None)


def test_league_teams_for_a_season():
    teams = pages.league_teams(page("league_GB1_2010"), "premier_league_GB1", 2010)
    assert len(teams) == 20
    assert teams[0].team_id == "fc_chelsea"
    assert teams[0].ref == "/fc-chelsea/startseite/verein/631/saison_id/2010"
    assert {t.league_id for t in teams} == {"premier_league_GB1"}


def test_league_season_before_the_league_existed_is_empty():
    # Transfermarkt serves the current Season instead; its links carry the wrong saison_id.
    html = page("league_MLS1_1980")
    assert pages.league_teams(html, "major_league_soccer_MLS1", 1980) == []
    assert len(pages.league_teams(html, "major_league_soccer_MLS1")) == 30


def test_trophy_winners():
    league = pages.trophy_winners(page("winners_GB1"), link_place=0)
    assert league[:3] == [(2025, "fc_arsenal"), (2024, "fc_liverpool"), (2023, "manchester_city")]
    cup = pages.trophy_winners(page("winners_CL"), link_place=1)
    assert cup[2] == (2023, "real_madrid")


def test_league_title_image():
    assert "/erfolge/verybigquad/12.png" in pages.league_title_image(page("winners_GB1"))


def test_manager_spells_skip_assistant_roles():
    spells = pages.manager_spells(page("manager_ten_hag"))
    assert spells[:3] == [Spell("bayer_04_leverkusen", 2025, 2025), Spell("manchester_united", 2022, 2024),
                          Spell("ajax_amsterdam", 2017, 2021)]


def test_a_replaced_league_is_read_from_its_successor():
    assert pages.league_path("professional_football_league_AR1N", 2023) ==         "/professional_football_league/startseite/wettbewerb/AR1N/saison_id/2023"
    assert pages.league_path("professional_football_league_AR1N", 2024) ==         "/torneo-apertura/startseite/wettbewerb/ARG1/saison_id/2024"


def test_peak_market_value():
    text = (PAGES / "market_value_messi.json").read_text(encoding="utf-8")
    assert pages.peak_market_value(text) == 180_000_000
    assert pages.peak_market_value('{"list": []}') is None
    assert pages.peak_market_value("<html>not json</html>") is None


def test_achievements_reads_every_honour_with_season_and_club():
    honours = pages.achievements(page("achievements_8024"))
    assert pages.Honour("erfolge/101", "World Cup winner", 1986, "argentinien") in honours
    assert pages.Honour("erfolge/297", "Argentinian champion", 1980, "club_atletico_boca_juniors") in honours
    assert [h.year for h in honours if h.honour == "erfolge/13"] == [1989, 1986]
    assert pages.Honour("titel/5", "Top goal scorer", 1987, "") in honours
    assert pages.achievements_path("/diego-maradona/profil/spieler/8024") == "/diego-maradona/erfolge/spieler/8024"


def test_achievements_has_no_champions_league_for_zlatan():
    honours = pages.achievements(page("achievements_3455"))
    assert not [h for h in honours if h.honour == "erfolge/4"]
    assert ("erfolge/4", 2014, "fc_barcelona") in [(h.honour, h.year, h.team_id)
                                                    for h in pages.achievements(page("achievements_28003"))]


def test_national_team_from_the_player_header():
    assert pages.national_team(page("header_28003")) == pages.NationalTeam("argentinien", "Argentina", 208)
    assert pages.national_team(page("achievements_8024")) is None  # a page without the header

"""The scrape steps, with a fake fetch serving saved pages and an in-memory Store."""
import sqlite3
from datetime import date
from pathlib import Path

import pytest

import pages
import steps
from store import Store

PAGES = Path(__file__).parent / "pages"
MADRID_REF = "/real-madrid/startseite/verein/418/saison_id/2023"


def page(name: str) -> str:
    return (PAGES / f"{name}.html").read_text(encoding="utf-8")


class FakeFetch:
    """Serves `site[path]`, or None (a failed page). Records every path asked for."""

    def __init__(self, site):
        self.site, self.calls = site, []

    def __call__(self, path):
        self.calls.append(path)
        return self.site.get(path)


@pytest.fixture
def store():
    s = Store(sqlite3.connect(":memory:"))
    s.conn.execute("INSERT INTO leagues VALUES ('Premier League', 'premier_league_GB1', NULL)")
    return s


def rows(store, sql):
    return store.conn.execute(sql).fetchall()


def test_league_seasons_walks_back_until_the_league_did_not_exist(store):
    fetch = FakeFetch({
        pages.league_path("premier_league_GB1", 2010): page("league_GB1_2010"),
        pages.league_path("premier_league_GB1", 2009): page("league_MLS1_1980"),  # wrong Season served
    })
    steps.league_seasons(fetch, store, last_year=2010)
    assert rows(store, "SELECT count(*), min(year), max(year) FROM teamSeason") == [(20, 2010, 2010)]
    assert rows(store, "SELECT league_id FROM teams WHERE team_id = 'fc_chelsea'") == [("premier_league_GB1",)]
    assert store.logged("league:premier_league_GB1:2010") == 20
    assert store.logged("league:premier_league_GB1:2009") == 0
    assert len(fetch.calls) == 2

    fetch.calls.clear()
    steps.league_seasons(fetch, store, last_year=2010)  # resumes: nothing left to fetch
    assert fetch.calls == []


def test_team_history_stops_at_the_latest_season_we_have(store):
    store.conn.execute("INSERT INTO playerTeam VALUES (1, 2021, NULL, 'real_madrid', NULL, NULL)")
    madrid = page("squad_real_madrid_2023")
    fetch = FakeFetch({pages.squad_path(MADRID_REF, y): madrid for y in range(1950, 2024)})
    team = pages.Team("Real Madrid", "primera_division_ES1", MADRID_REF, "real_madrid", None)
    steps.team_history(fetch, store, team)
    assert [pages.season_of(c) for c in fetch.calls] == [2023, 2022, 2021]
    assert rows(store, "SELECT year, count(*) FROM playerTeam GROUP BY year") == [(2021, 38), (2022, 37), (2023, 37)]


def test_team_history_of_a_new_team_walks_back_to_the_oldest_season(store):
    fetch = FakeFetch({pages.squad_path(MADRID_REF, 2023): page("squad_real_madrid_2023")})
    team = pages.Team("Real Madrid", "primera_division_ES1", MADRID_REF, "real_madrid", None)
    steps.team_history(fetch, store, team)
    assert pages.season_of(fetch.calls[-1]) == steps.OLDEST_SEASON
    assert rows(store, "SELECT count(*) FROM players") == [(37,)]


def test_missing_squads_then_refresh(store):
    store.conn.execute("INSERT INTO teams VALUES ('Real Madrid', 'primera_division_ES1', ?, 'real_madrid', NULL)",
                       (MADRID_REF,))
    store.add_team_seasons("primera_division_ES1", 2023, ["real_madrid"])
    fetch = FakeFetch({pages.squad_path(MADRID_REF, 2023): page("squad_real_madrid_2023")})

    steps.missing_squads(fetch, store)
    assert store.logged("squad:real_madrid:2023") == 37
    steps.missing_squads(fetch, store)
    assert len(fetch.calls) == 1

    steps.refresh_squads(fetch, store, seasons=1, today=date(2026, 12, 7))
    assert store.logged("refresh-2026-W50:real_madrid:2023") == 0  # nobody new
    # A week later the same page is fetched again.
    calls = len(fetch.calls)
    steps.refresh_squads(fetch, store, seasons=1, today=date(2026, 12, 14))
    assert len(fetch.calls) > calls
    assert store.squad_size("real_madrid", 2023) == 37


def test_a_squad_page_that_cannot_be_fetched_is_retried_next_run(store):
    store.conn.execute("INSERT INTO teams VALUES ('Real Madrid', 'x', ?, 'real_madrid', NULL)", (MADRID_REF,))
    store.add_team_seasons("x", 2023, ["real_madrid"])
    fetch = FakeFetch({})
    steps.missing_squads(fetch, store)
    assert store.logged("squad:real_madrid:2023") is None
    fetch.site[pages.squad_path(MADRID_REF, 2023)] = page("squad_real_madrid_2023")
    steps.missing_squads(fetch, store)
    assert store.logged("squad:real_madrid:2023") == 37
    assert len(fetch.calls) == 2


def test_league_seasons_skips_missing_seasons_at_the_top(store):
    wrong = page("league_MLS1_1980")  # Transfermarkt serves another Season: no table for this one
    fetch = FakeFetch({
        pages.league_path("premier_league_GB1", 2012): wrong,
        pages.league_path("premier_league_GB1", 2011): wrong,
        pages.league_path("premier_league_GB1", 2010): page("league_GB1_2010"),
        pages.league_path("premier_league_GB1", 2009): wrong,
    })
    steps.league_seasons(fetch, store, last_year=2012)
    assert rows(store, "SELECT min(year), max(year) FROM teamSeason") == [(2010, 2010)]
    assert len(fetch.calls) == 4

    fetch.calls.clear()
    steps.league_seasons(fetch, store, last_year=2012)  # resumes from the log, same answer
    assert fetch.calls == []


def test_specials(store):
    store.conn.executemany("INSERT INTO specials VALUES (?, ?, ?, NULL, ?)", [
        ("Erik ten Hag", "erik_ten_hag", "/erik-ten-hag/profil/trainer/3816", "manager"),
        ("Champions League winner", "ucl_winner", "/uefa-champions-league/erfolge/pokalwettbewerb/CL", "cup_winner"),
    ])
    store.conn.execute("INSERT INTO teams (team_id) VALUES ('ajax_amsterdam')")  # the only Team we know
    store.conn.execute("INSERT INTO playerTeam VALUES (1, 2025, NULL, 'x', NULL, NULL)")
    fetch = FakeFetch({"/erik-ten-hag/profil/trainer/3816": page("manager_ten_hag"),
                       "/uefa-champions-league/erfolge/pokalwettbewerb/CL": page("winners_CL")})
    steps.specials(fetch, store)
    assert rows(store, "SELECT year, team_id FROM specialTeam WHERE special_id = 'erik_ten_hag' ORDER BY year") == [
        (y, "ajax_amsterdam") for y in range(2017, 2022)]
    assert (2023, "real_madrid") in rows(store, "SELECT year, team_id FROM specialTeam WHERE special_id = 'ucl_winner'")


def test_league_winners(store):
    fetch = FakeFetch({pages.league_winners_path("premier_league_GB1"): page("winners_GB1")})
    steps.league_winners(fetch, store)
    [(special_id, ref, type_)] = store.specials()
    assert (special_id, ref, type_) == ("premier_league_GB1_winner", "/premier_league/erfolge/wettbewerb/GB1",
                                        "league_winner")


def test_fame_counts_first_team_seasons_tripled_in_the_big_five(store):
    store.conn.execute("INSERT INTO leagues VALUES ('Liga Two', 'l2', NULL)")
    store.add_squad(
        [pages.Player(1, "Regular", None, None, None, ""), pages.Player(2, "Reserve", None, None, None, ""),
         pages.Player(3, "Abroad", None, None, None, "")],
        [pages.Membership(1, 2020, 8, "t", None, None), pages.Membership(2, 2020, 40, "t", None, None),
         pages.Membership(2, 2021, 40, "t", None, None), pages.Membership(3, 2020, 9, "u", None, None)])
    store.add_team_seasons("premier_league_GB1", 2020, ["t"])
    store.add_team_seasons("l2", 2020, ["u"])
    store.update_fame()
    assert rows(store, "SELECT player_id, fame FROM players ORDER BY player_id") == [(1, 1500), (2, 1), (3, 500)]


def test_market_values_drive_fame_and_resume(store):
    store.add_squad([pages.Player(1, "Star", None, None, None, ""), pages.Player(2, "Veteran", None, None, None, "")],
                    [pages.Membership(1, 2020, 10, "t", None, None), pages.Membership(2, 2020, 5, "t", None, None)])
    store.add_team_seasons("premier_league_GB1", 2020, ["t"])
    site = {pages.market_value_path(1): '{"list": [{"y": 5000000}, {"y": 90000000}]}',
            pages.market_value_path(2): '{"list": []}'}
    fetch = FakeFetch(site)
    steps.market_values(fetch, store)
    store.update_fame()
    assert rows(store, "SELECT player_id, peak_value, fame FROM players ORDER BY player_id") == [
        (1, 90_000_000, 90_000), (2, None, 1500)]
    calls = len(fetch.calls)
    steps.market_values(fetch, store)  # everything logged: nothing fetched again
    assert len(fetch.calls) == calls


def test_an_old_database_gets_the_fame_column():
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE players (player_id INTEGER PRIMARY KEY, name TEXT, name_unaccented TEXT, img_ref TEXT,"
                 " birth_date DATE, nationality TEXT, ref TEXT)")
    Store(conn)
    assert "fame" in {row[1] for row in conn.execute("PRAGMA table_info(players)")}


def test_a_run_can_be_limited_to_one_league():
    s = Store(sqlite3.connect(":memory:"), only_league="saudi_pro_league_SA1")
    s.conn.execute("INSERT INTO leagues VALUES ('Premier League', 'premier_league_GB1', NULL)")
    s.add_league("Saudi Pro League", "saudi_pro_league_SA1", "logo.png")
    assert s.leagues() == [("Saudi Pro League", "saudi_pro_league_SA1")]


def test_honours_tell_who_really_won_and_lift_fame(store):
    store.add_squad([pages.Player(8024, "Diego Maradona", None, None, None, "/diego-maradona/profil/spieler/8024"),
                     pages.Player(9, "Squad filler", None, None, None, "/squad-filler/profil/spieler/9")],
                    [pages.Membership(8024, 1986, None, "ssc_neapel", None, None),
                     pages.Membership(9, 1986, None, "ssc_neapel", None, None)])
    store.add_special("Serie A winner", "serie_a_IT1_winner", "/serie_a/erfolge/wettbewerb/IT1",
                      "https://tmssl.akamaized.net/images/erfolge/verybigquad/13.png?lm=1", "league_winner")
    store.add_special_teams("serie_a_IT1_winner", [(1986, "ssc_neapel")])
    site = {"/diego-maradona/erfolge/spieler/8024": page("achievements_8024")}  # the filler's page fails
    steps.honours(FakeFetch(site), store)
    assert rows(store, "SELECT * FROM specialHonour") == [("serie_a_IT1_winner", "erfolge/13")]
    assert rows(store, "SELECT year, team_id FROM playerHonour WHERE player_id = 8024 AND honour = 'erfolge/13'"
                       " ORDER BY year") == [(1986, "ssc_neapel"), (1989, "ssc_neapel")]
    assert rows(store, "SELECT player_id, honours_known FROM players ORDER BY player_id") == [(9, 0), (8024, 1)]
    assert rows(store, "SELECT national_known FROM players WHERE player_id = 8024") == [(1,)]
    maradona, filler = (f for (f,) in rows(store, "SELECT fame FROM players ORDER BY player_id DESC"))
    assert maradona > filler + 30000  # the World Cup counts

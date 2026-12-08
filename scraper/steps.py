"""The scrape steps. Each takes `fetch` (path -> HTML or None) and a Store.

Tests pass a fake `fetch` that serves saved pages, and a Store over an in-memory database.
"""
import time
from datetime import date
from typing import Callable, Optional

import pages
from store import Store

Fetch = Callable[[str], Optional[str]]

OLDEST_SEASON = 1960  # walking a Team's history back stops after a failed page at or before this
# How many Seasons at the top of a League's walk back may be missing before we give up on it.
LEADING_GAP = 3


def squads(fetch: Fetch, store: Store):
    """Every Team in every League's current Season, walking back through its Seasons
    until the latest one we already have (re-scraped once more), or to OLDEST_SEASON for a new Team."""
    for name, league_id in store.leagues():
        print(f"---------- {name} ----------")
        html = fetch(pages.league_path(league_id))
        teams = pages.league_teams(html, league_id) if html else []
        if not teams:
            print(f"No Teams found for {league_id}; skipping")
            continue
        store.add_teams(teams)
        store.commit()
        for team in teams:
            team_history(fetch, store, team)


def team_history(fetch: Fetch, store: Store, team: pages.Team):
    stop_at = store.latest_season(team.team_id)
    year = pages.season_of(team.ref)
    print("Starting with", team.ref)
    while year > 1800:
        html = fetch(pages.squad_path(team.ref, year))
        result = pages.squad(html, team.team_id, year) if html else None
        if result is not None:
            store.add_squad(*result)
            store.commit()  # short transactions, so readers (the backend) aren't locked out
        if stop_at is not None and year <= stop_at:
            break
        if result is None and year <= OLDEST_SEASON:
            break
        year -= 1
    store.commit()


def league_winners(fetch: Fetch, store: Store):
    """A 'League winner' Special per League, with the trophy image."""
    for name, league_id in store.leagues():
        path = pages.league_winners_path(league_id)
        html = fetch(path)
        image = pages.league_title_image(html) if html else None
        if image is None:
            print(f"No trophy image for {league_id}; skipping")
            continue
        store.add_special(f"{name} winner", f"{league_id}_winner", path, image, "league_winner")
    store.commit()


def specials(fetch: Fetch, store: Store):
    """The Team-Seasons of every Special: trophy winners, and the Teams a manager coached."""
    for special_id, ref, type_ in store.specials():
        print(f"---------- {special_id} ----------")
        html = fetch(ref)
        if html is None:
            print(f"Could not fetch {ref}; skipping")
            continue
        if type_ == "league_winner":
            seasons = pages.trophy_winners(html, link_place=0)
        elif type_ == "cup_winner":
            seasons = pages.trophy_winners(html, link_place=1)
        elif type_ == "manager":
            latest = store.latest_season()
            seasons = [(year, spell.team_id) for spell in pages.manager_spells(html) if store.team_exists(spell.team_id)
                       for year in range(spell.start, (spell.end or latest) + 1)]
        else:
            print(f"Unknown Special type {type_} for {special_id}")
            continue
        store.add_special_teams(special_id, seasons)
        store.commit()


def league_seasons(fetch: Fetch, store: Store, first_year: int = 1960, last_year: Optional[int] = None):
    """Record which League every Team was in, Season by Season (teamSeason).

    Walks each League back from `last_year` and stops at the first Season Transfermarkt
    doesn't have. Up to LEADING_GAP Seasons at the top may be missing (a calendar-year
    League whose next Season hasn't started), so those are skipped, not taken as the end.
    Teams found this way that weren't known yet are added to `teams`.
    """
    last_year = last_year or store.latest_season()
    for name, league_id in store.leagues():
        print(f"---------- {name} ----------")
        found = False
        for year in range(last_year, first_year - 1, -1):
            page = f"league:{league_id}:{year}"
            count = store.logged(page)
            if count is None:
                html = fetch(pages.league_path(league_id, year))
                if html is None:
                    print(f"Could not fetch {page}; will retry next run")
                    continue
                teams = pages.league_teams(html, league_id, year)
                count = len(teams)
                store.log(page, count)
                store.add_teams(teams)
                store.add_team_seasons(league_id, year, [t.team_id for t in teams])
                store.commit()
                print(league_id, year, count, "teams")
            if count:
                found = True
            elif found or year <= last_year - LEADING_GAP:
                break
    store.set_current_leagues()
    store.commit()


def _scrape_squads(fetch: Fetch, store: Store, todo, prefix: str, label: str):
    """Scrape each (team_id, year, ref) Squad once, logging `<prefix>:<team>:<year>` with how many Players were new
    (-1 if the page has no Squad).
    A page that can't be fetched isn't logged, so the next run retries it."""
    print(len(todo), label)
    for i, (team_id, year, ref) in enumerate(todo, 1):
        page = f"{prefix}:{team_id}:{year}"
        if store.logged(page) is not None:
            continue
        before = store.squad_size(team_id, year)
        html = fetch(pages.squad_path(ref, year))
        if html is None:
            print(f"Could not fetch {page}; will retry next run")
            continue
        result = pages.squad(html, team_id, year)
        if result is None:
            store.log(page, -1)
        else:
            store.add_squad(*result)
            store.log(page, store.squad_size(team_id, year) - before)
        store.commit()
        if i % 50 == 0:
            print(f"{i}/{len(todo)}")


def missing_squads(fetch: Fetch, store: Store):
    """The Squad of every Team-Season in teamSeason that has none yet."""
    _scrape_squads(fetch, store, store.team_seasons_without_squad(), "squad", "Team-Seasons without a Squad")


def market_values(fetch: Fetch, store: Store, hours: Optional[float] = None):
    """Every candidate Player's peak market value (store.value_candidates), best-known first, once each.
    Logged as `value:<player_id>` (the peak in thousands of euros, or -1 for none), so it resumes. With
    `hours`, stops after that long, so a time-limited run (CI) still ends cleanly and keeps what it got."""
    _scrape_values(fetch, store, store.value_candidates(), "value", hours)


def honours(fetch: Fetch, store: Store, hours: Optional[float] = None):
    """Every candidate Player's titles and awards (store.honour_candidates), and their senior national team
    from the same page's header, best-known first, once each.
    Logged as `honours:<player_id>` (how many), so it resumes; with `hours`, stops after that long."""
    store.link_special_honours()
    deadline = time.monotonic() + hours * 3600 if hours else None
    # Players read before the national team was read from the same page are read again.
    todo = [(pid, ref) for pid, ref in store.honour_candidates()
            if store.logged(f"honours:{pid}") is None or not store.national_known(pid)]
    print(f"{len(todo)} Players' achievements to fetch")
    for i, (pid, ref) in enumerate(todo, 1):
        if deadline and time.monotonic() > deadline:
            print(f"Time is up after {i - 1}; the rest next run")
            break
        html = fetch(pages.achievements_path(ref))
        if html is None:
            continue  # not logged: retried next run
        found = pages.achievements(html)
        store.set_honours(pid, found)
        store.set_national_team(pid, pages.national_team(html))
        store.log(f"honours:{pid}", len(found))
        store.commit()
        if i % 500 == 0:
            store.update_fame()
            print(f"{i}/{len(todo)}")
    store.update_fame()


def refresh_values(fetch: Fetch, store: Store, today: Optional[date] = None):
    """Peak values again for the best-known active Players, once a month: their values still rise."""
    month = (today or date.today()).strftime("%Y-%m")
    _scrape_values(fetch, store, store.active_players(), f"value-{month}", None)


def _scrape_values(fetch: Fetch, store: Store, player_ids, prefix: str, hours: Optional[float]):
    deadline = time.monotonic() + hours * 3600 if hours else None
    todo = [pid for pid in player_ids if store.logged(f"{prefix}:{pid}") is None]
    print(f"{len(todo)} Players' market values to fetch ({prefix})")
    for i, pid in enumerate(todo, 1):
        if deadline and time.monotonic() > deadline:
            print(f"Time is up after {i - 1}; the rest next run")
            break
        text = fetch(pages.market_value_path(pid))
        if text is None:
            continue  # not logged: retried next run
        peak = pages.peak_market_value(text)
        store.set_peak_value(pid, peak)
        store.log(f"{prefix}:{pid}", peak // 1000 if peak else -1)
        store.commit()
        if i % 500 == 0:
            store.update_fame()  # so a long run improves the rankings as it goes
            print(f"{i}/{len(todo)}")


def refresh_squads(fetch: Fetch, store: Store, seasons: int = 2, today: Optional[date] = None):
    """Re-scrape the latest Seasons' Squads to pick up Players who joined after the last scrape.
    Only adds Squad Memberships; nobody is removed. Logged per ISO week, so each week's run re-fetches
    every page once, and a run stopped midway resumes where it was that week."""
    first = (store.latest_league_season() or store.latest_season()) - seasons + 1
    week = (today or date.today()).strftime("%G-W%V")
    _scrape_squads(fetch, store, store.team_seasons_since(first), f"refresh-{week}",
                   f"Team-Seasons to refresh (from {first})")

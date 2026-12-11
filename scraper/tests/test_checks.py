"""The checks a database must pass before it is published."""
import sqlite3

import checks
from store import Store


def db():
    return Store(sqlite3.connect(":memory:")).conn


def test_an_empty_scrape_breaks_the_known_facts():
    found = checks.problems(db(), None)
    assert "No longer true: Messi is in Barcelona's 2010 Squad" in found
    assert len(found) == len(checks.FACTS)


def test_a_table_that_shrank_is_reported_but_honours_may_lose_a_little():
    conn = db()
    before = {**checks.counts(conn), "players": 3, "playerHonour": 0}
    found = [p for p in checks.problems(conn, before) if "shrank" in p]
    assert found == ["players shrank from 3 to 0 rows"]
    assert not [p for p in checks.problems(conn, {"playerHonour": 0}) if "shrank" in p]
    honours = {"playerHonour": 1000}
    conn.executemany("INSERT INTO playerHonour (player_id, honour, year, team_id, name) VALUES (?, 'h', ?, '', 'x')",
                     [(1, y) for y in range(995)])
    assert not [p for p in checks.problems(conn, honours) if "shrank" in p]  # 0.5% fewer: fine


def test_the_diff_lists_what_was_added():
    assert checks.diff({"players": 1, "teams": 2}, {**dict.fromkeys(checks.COUNTED, 2), "players": 4}).startswith(
        "- leagues: +2 (2)")
    assert checks.diff(None, {}) == "No counts for the previous Release, so no diff."

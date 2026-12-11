"""scripts/db_release.py's publish rules: one writer at a time, and only what passes the checks."""
import importlib.util
import sqlite3
from pathlib import Path

import pytest

import checks
from store import Store

spec = importlib.util.spec_from_file_location("db_release", Path(__file__).parents[2] / "scripts" / "db_release.py")
db_release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(db_release)


@pytest.fixture
def world(tmp_path, monkeypatch):
    """A fetched db.db (Release data-1) and a fake GitHub whose latest Release is data-1."""
    db = tmp_path / "db.db"
    conn = Store(sqlite3.connect(db)).conn
    conn.execute("INSERT INTO players (player_id, name) VALUES (1, 'P1'), (2, 'P2')")
    db_release.stamp(conn, "data-1")
    conn.close()
    calls = []
    github = {"latest": "data-1"}

    def gh(*args):
        calls.append(args)
        return github["latest"] + "\n" if args[:2] == ("release", "view") else ""

    monkeypatch.setattr(db_release, "gh", gh)
    monkeypatch.setattr(checks, "FACTS", [])  # the tiny world has no Messi
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    return db, calls, github


def meta(db):
    conn = sqlite3.connect(db)
    found = db_release.read_meta(conn)
    conn.close()
    return found


def test_publishing_on_top_of_the_latest_release_works_and_restamps_the_file(world, tmp_path):
    db, calls, _ = world
    conn = sqlite3.connect(db)
    conn.execute("INSERT INTO players (player_id, name) VALUES (3, 'P3')")
    conn.commit()
    conn.close()
    db_release.publish(db)
    create = next(c for c in calls if c[:2] == ("release", "create"))
    notes = create[create.index("--notes") + 1]
    assert "Added since data-1:" in notes and "- players: +1 (3)" in notes
    tag = create[2]
    assert meta(db)["data_release"] == tag  # so the next publish from this file isn't refused
    assert (tmp_path / "out").read_text() == f"tag={tag}\n"


def test_a_newer_release_means_another_writer_so_nothing_is_published(world):
    db, calls, github = world
    github["latest"] = "data-2"
    with pytest.raises(db_release.Refused, match="latest Release is data-2"):
        db_release.publish(db)
    assert not [c for c in calls if c[:2] == ("release", "create")]
    db_release.publish(db, force=True)
    assert [c for c in calls if c[:2] == ("release", "create")]


def test_a_shrunken_table_is_not_published(world):
    db, calls, _ = world
    conn = sqlite3.connect(db)
    conn.execute("DELETE FROM players WHERE player_id = 2")
    conn.commit()
    conn.close()
    with pytest.raises(db_release.Refused, match="players shrank from 2 to 1"):
        db_release.publish(db)
    with pytest.raises(db_release.Refused):
        db_release.check(db)
    assert not [c for c in calls if c[:2] == ("release", "create")]

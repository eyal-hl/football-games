"""/health: which data Release db.db is."""
from sqlalchemy import text

from services.health import data_release


async def test_a_file_never_released_has_no_tag(session):
    assert await data_release(session) is None


async def test_the_stamped_release_is_reported(session):
    await session.execute(text("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)"))
    await session.execute(text("INSERT INTO meta VALUES ('data_release', 'data-2026-12-07-1200')"))
    assert await data_release(session) == "data-2026-12-07-1200"

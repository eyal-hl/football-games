"""What is running: the data Release db.db came from (stamped by scripts/db_release.py)."""
from typing import Optional

from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession


async def data_release(session: AsyncSession) -> Optional[str]:
    """The Release tag db.db carries, or None for a file that was never fetched or published (a fresh
    scrape). Raises if the database can't be read at all."""
    try:
        return await session.scalar(text("SELECT value FROM meta WHERE key = 'data_release'"))
    except OperationalError as e:
        if "no such table" in str(e):
            return None
        raise

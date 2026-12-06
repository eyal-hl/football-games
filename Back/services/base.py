from typing import Any, List

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.expression import Executable


class BaseDataManager:
    """Read-only queries over db.db, run on one request's session."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_one(self, select_stmt: Executable) -> Any:
        return await self.session.scalar(select_stmt)

    async def get_all(self, select_stmt: Executable) -> List[Any]:
        return list((await self.session.scalars(select_stmt)).all())

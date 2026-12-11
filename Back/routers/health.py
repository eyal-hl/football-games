from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from backend.session import create_session
from const import COMMIT
from services.health import data_release

router = APIRouter()


@router.get("/health")
async def health(response: Response, session: AsyncSession = Depends(create_session)) -> dict:
    """What is running right now: the code's commit and the data Release. A 500 means db.db can't be read."""
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok", "commit": COMMIT, "data_release": await data_release(session)}

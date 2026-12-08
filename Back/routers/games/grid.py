from typing import List, Optional

from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from backend.session import create_session
from schemas.players import PlayersSlimSchema
from services import criteria

router = APIRouter(prefix="/grid")


@router.get("/criteria", response_model=List[criteria.Criterion])
async def get_criteria(ref: List[str] = Query(default=[], description="Repeat for each 'kind:code', e.g. ref=team:real_madrid"),
                       session: AsyncSession = Depends(create_session)):
    """Displayable Criteria for the given references, in order. With no `ref`, every Criterion except Players."""
    if not ref:
        return await criteria.catalogue(session)
    try:
        return await criteria.resolve(session, [criteria.parse_ref(r) for r in ref])
    except criteria.InvalidCriterion as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/board", response_model=List[List[List[int]]])
async def get_board(row: List[str] = Query(default=[], description="Row Criteria, 'kind:code', repeated"),
                    col: List[str] = Query(default=[], description="Column Criteria, 'kind:code', repeated"),
                    session: AsyncSession = Depends(create_session)):
    """Answer player_ids for every Cell: result[r][c] for row r and column c."""
    try:
        return await criteria.board(session, [criteria.parse_ref(r) for r in row], [criteria.parse_ref(c) for c in col])
    except criteria.InvalidCriterion as e:
        raise HTTPException(status_code=400, detail=str(e))


class MatchingSchema(BaseModel):
    total: int
    players: List[PlayersSlimSchema]
    met: List[int]  # how many of the Criteria players[i] meets
    which: List[List[int]]  # which ones: indexes into `ref`


@router.get("/matching", response_model=MatchingSchema)
async def get_matching(ref: List[str] = Query(default=[], description="Criteria to satisfy, 'kind:code', repeated"),
                       must: List[str] = Query(default=[], description="Criteria every Player must satisfy, whatever at_least says"),
                       limit: int = Query(default=200, le=1000),
                       at_least: Optional[int] = Query(default=None, ge=1, description="Meet only this many of `ref`"),
                       session: AsyncSession = Depends(create_session)):
    """Players who satisfy every `must` Criterion and every `ref` Criterion, or `at_least` of the `ref` ones (in any
    Seasons): the count, and the first `limit` (most Criteria met first, then best-known)."""
    try:
        result = await criteria.matching(session, [criteria.parse_ref(r) for r in ref], limit, at_least,
                                         [criteria.parse_ref(m) for m in must])
    except criteria.InvalidCriterion as e:
        raise HTTPException(status_code=400, detail=str(e))
    return MatchingSchema(total=result.total, players=[PlayersSlimSchema(**p.to_dict()) for p in result.players],
                          met=result.met, which=result.which)


@router.get("/all_answers", response_model=List[PlayersSlimSchema])
async def get_all_answers(type1: str, value1: str, type2: str, value2: str,
                          session: AsyncSession = Depends(create_session)):
    """Every Answer for the Cell where Criterion (type1, value1) meets (type2, value2)."""
    try:
        players = await criteria.answers(session, (type1, value1), (type2, value2))
    except criteria.InvalidCriterion as e:
        raise HTTPException(status_code=400, detail=str(e))
    return [PlayersSlimSchema(**p.to_dict()) for p in players]


@router.get("/is_currect", response_model=bool)
async def get_is_currect(player_id: int, type1: str, value1: str, type2: str, value2: str,
                         session: AsyncSession = Depends(create_session)):
    try:
        return await criteria.is_answer(session, player_id, (type1, value1), (type2, value2))
    except criteria.InvalidCriterion as e:
        raise HTTPException(status_code=400, detail=str(e))

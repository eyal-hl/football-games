from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from backend.session import create_session
from const import SITE_URL
from services import previews

router = APIRouter(prefix="/s", include_in_schema=False)


@router.get("/{route:path}", response_class=HTMLResponse)
async def shared(route: str, request: Request, session: AsyncSession = Depends(create_session)):
    """A shared link: preview tags for chat apps, then straight on to the page on the site."""
    query = request.url.query
    site = SITE_URL or str(request.base_url).rstrip("/")
    target = f"{site}/{route}" + (f"?{query}" if query else "")
    title, description, image = await previews.describe(session, route.strip("/"), query)
    return HTMLResponse(previews.page(title, description, image, target),
                        headers={"Cache-Control": "public, max-age=3600"})

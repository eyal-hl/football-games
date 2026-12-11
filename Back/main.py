from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import uvicorn

from guard import ALLOWED_ORIGINS, Guard
import error_reports
import logs

from const import (
    FRONT_DIST,
    SITE_URL,
    OPEN_API_DESCRIPTION,
    OPEN_API_TITLE,
)
from routers import (
    leagues,
    players,
    player_team,
    teams,
    games,
    specials,
    share,
    health,
)

logs.setup()
error_reports.setup()

app = FastAPI(
    title=OPEN_API_TITLE,
    description=OPEN_API_DESCRIPTION,
    version='0.4',
    swagger_ui_parameters={"defaultModelsExpandDepth": -1}
)

if (FRONT_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=FRONT_DIST / "assets"), name="assets")

# Order matters: the last added runs first, so CORS answers preflights before the Guard counts them.
app.add_middleware(Guard)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET"],
    allow_headers=["*"],
)
app.add_middleware(logs.RequestLog)  # outermost, so refused (403, 429) requests are logged too


app.include_router(leagues.router)
app.include_router(players.router)
app.include_router(player_team.router)
app.include_router(teams.router)
app.include_router(specials.router)
app.include_router(games.router)
app.include_router(share.router)
app.include_router(health.router)

@app.get("/{full_path:path}", include_in_schema=False)
async def frontend(full_path: str, request: Request):
    """The built frontend: a file from its root (favicon.svg), else index.html, for client-side routes.
    With SITE_URL set (production), pages move to the frontend's real home instead."""
    if SITE_URL:
        query = f"?{request.url.query}" if request.url.query else ""
        return RedirectResponse(f"{SITE_URL}/{full_path}{query}", status_code=302)
    if not (FRONT_DIST / "index.html").is_file():
        raise HTTPException(404, "No built frontend. Run `npm run build` in Front/, or use the Vite dev server.")
    file = (FRONT_DIST / full_path).resolve()
    if full_path and file.is_file() and file.is_relative_to(FRONT_DIST.resolve()):
        return FileResponse(file)
    # Always ask again for index.html, so a deploy reaches every browser at once (its assets have hashed names).
    return FileResponse(FRONT_DIST / "index.html", headers={"Cache-Control": "no-cache"})


if __name__=="__main__":
    uvicorn.run("main:app",host='0.0.0.0', port=80, reload=True, workers=1)
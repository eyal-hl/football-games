from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import uvicorn

from guard import ALLOWED_ORIGINS, Guard

from const import (
    FRONT_DIST,
    OPEN_API_DESCRIPTION,
    OPEN_API_TITLE,
)
from routers import (
    leagues,
    players,
    player_team,
    teams,
    games,
    specials
)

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


app.include_router(leagues.router)
app.include_router(players.router)
app.include_router(player_team.router)
app.include_router(teams.router)
app.include_router(specials.router)
app.include_router(games.router)

@app.get("/{full_path:path}", include_in_schema=False)
async def frontend(full_path: str):
    """The built frontend: a file from its root (favicon.svg), else index.html, for client-side routes."""
    if not (FRONT_DIST / "index.html").is_file():
        raise HTTPException(404, "No built frontend. Run `npm run build` in Front/, or use the Vite dev server.")
    file = (FRONT_DIST / full_path).resolve()
    if full_path and file.is_file() and file.is_relative_to(FRONT_DIST.resolve()):
        return FileResponse(file)
    # Always ask again for index.html, so a deploy reaches every browser at once (its assets have hashed names).
    return FileResponse(FRONT_DIST / "index.html", headers={"Cache-Control": "no-cache"})


if __name__=="__main__":
    uvicorn.run("main:app",host='0.0.0.0', port=80, reload=True, workers=1)
from enum import Enum
import os
from typing import (
    Final,
    List,
)
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# The repo layout, in the Docker image too: db.db and Front/dist sit beside Back/.
DB_PATH = os.environ.get("FOOTBALL_DB", str(ROOT / "db.db"))
# The built frontend (`npm run build`), served by the backend in production.
FRONT_DIST = Path(os.environ.get("FOOTBALL_FRONT", ROOT / "Front" / "dist"))
# Where the frontend lives in production (GitHub Pages). When set, this server redirects page visits there.
SITE_URL = os.environ.get("FOOTBALL_SITE", "").rstrip("/")
# The git commit this server was built from (the Dockerfile sets it); None when run from a checkout.
COMMIT = os.environ.get("FOOTBALL_COMMIT") or None

# # Open API parameters
OPEN_API_TITLE: Final = "what"
OPEN_API_DESCRIPTION: Final = "what2"

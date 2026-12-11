"""Ask the API a few real questions against a database file, without starting a server. The weekly refresh
runs it on a new db.db before publishing it (ADR 0006); any answer that's wrong fails the run.

    python scripts/api_smoke.py [path/to/db.db]
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ["FOOTBALL_DB"] = str(Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "db.db")
sys.path.insert(0, str(ROOT / "Back"))
os.chdir(ROOT / "Back")

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

client = TestClient(main.app)
MESSI = 28003

QUESTIONS = [
    ("/health", lambda r: r["status"] == "ok"),
    ("/players/search?name=messi&search_from_middle=true", lambda r: r[0]["player_id"] == MESSI),  # as the site asks
    (f"/players/{MESSI}/profile", lambda r: len(str(r)) > 1000),
    ("/games/grid/all_answers?type1=team&value1=real_madrid&type2=nationality&value2=Spain", lambda r: len(r) >= 50),
    ("/games/grid/matching?ref=team:fc_barcelona&ref=team:real_madrid", lambda r: r["total"] >= 10),
]

failed = []
for path, ok in QUESTIONS:
    response = client.get(path)
    try:
        good = response.status_code == 200 and ok(response.json())
    except Exception as e:  # a shape we didn't expect is a failure too
        good = False
        print(f"{path}: {e!r}")
    print(f"{'ok  ' if good else 'FAIL'} {response.status_code} {path}")
    if not good:
        failed.append(path)
sys.exit(f"{len(failed)} API answers were wrong" if failed else 0)

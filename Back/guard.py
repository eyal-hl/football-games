"""Who may call the API, and how often.

A public website's API can't be locked to its own frontend: anything the browser sends, a script can send
too. What we can do: browsers on other websites are refused (CORS, plus a 403 for a foreign Origin, so
their requests don't even run), and every client gets a fair rate (a token bucket per IP), so nobody can
scrape the database or run up the bill. Cloud Run runs one instance (deploy.yml), so the buckets in memory
here see every request.
"""
import os
import time
from typing import Dict, Iterable, Tuple

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

# Our frontends: GitHub Pages, the Cloud Run site itself (same origin, sends no Origin on GETs), and dev.
ALLOWED_ORIGINS = os.environ.get(
    "FOOTBALL_ORIGINS", "https://eyal-hl.github.io,http://localhost:5173,http://127.0.0.1:5173").split(",")

# Per IP: a burst of up to BURST requests, refilled at RATE a second (a Grid search types a few a second;
# a full page load is about 10).
BURST, RATE = 120, 3.0


class Guard:
    """ASGI middleware: 403 for another website's browser, 429 for a client over its rate. The frontend's
    own files (/assets) are free."""

    def __init__(self, app: ASGIApp, origins: Iterable[str] = ALLOWED_ORIGINS, burst: float = BURST,
                 rate: float = RATE, clock=time.monotonic):
        self.app, self.origins = app, set(origins)
        self.burst, self.rate, self.clock = burst, rate, clock
        self.buckets: Dict[str, Tuple[float, float]] = {}  # ip -> (tokens, when)

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http" or scope["path"].startswith("/assets/"):
            return await self.app(scope, receive, send)
        headers = {k.decode().lower(): v.decode() for k, v in scope["headers"]}
        origin = headers.get("origin")
        if origin and origin not in self.origins and origin != _own_origin(headers, scope):
            return await JSONResponse({"detail": "Not from this site"}, 403)(scope, receive, send)
        if not self._take(_client_ip(headers, scope)):
            return await JSONResponse({"detail": "Too many requests; slow down"}, 429,
                                      headers={"Retry-After": "5"})(scope, receive, send)
        await self.app(scope, receive, send)

    def _take(self, ip: str) -> bool:
        now = self.clock()
        tokens, then = self.buckets.get(ip, (self.burst, now))
        tokens = min(self.burst, tokens + (now - then) * self.rate)
        if len(self.buckets) > 50_000:  # forget idle clients now and then
            self.buckets = {k: v for k, v in self.buckets.items() if now - v[1] < 600}
        if tokens < 1:
            self.buckets[ip] = (tokens, now)
            return False
        self.buckets[ip] = (tokens - 1, now)
        return True


def _client_ip(headers: Dict[str, str], scope: Scope) -> str:
    """Cloud Run's front end appends the real client to X-Forwarded-For, so the last entry is the one a
    client can't forge."""
    forwarded = headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[-1].strip()
    return scope["client"][0] if scope.get("client") else "?"


def _own_origin(headers: Dict[str, str], scope: Scope) -> str:
    proto = headers.get("x-forwarded-proto", scope.get("scheme", "http"))
    return f"{proto}://{headers.get('host', '')}"

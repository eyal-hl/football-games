"""Logs as one JSON object a line, the shape Cloud Logging reads: `severity`, `message`, and the request's
trace, so a request's own lines group under Cloud Run's request log entry. Errors carry their traceback in
`message`, which Error Reporting picks up. Locally (no K_SERVICE, which Cloud Run sets) logs stay plain text.

Each request adds one line: method, route (the pattern, so `/players/{player_id}` counts as one route),
status and milliseconds.
"""
import json
import logging
import os
import sys
import time
import traceback
from typing import Optional

from starlette.types import ASGIApp, Message, Receive, Scope, Send

ON_CLOUD_RUN = bool(os.environ.get("K_SERVICE"))
# Needed to link a line to its trace; deploy.yml sets it.
PROJECT = os.environ.get("FOOTBALL_GCP_PROJECT", "")

log = logging.getLogger("football")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        message = record.getMessage()
        if record.exc_info:
            message += "\n" + "".join(traceback.format_exception(*record.exc_info))
        entry = {"severity": record.levelname, "message": message, "logger": record.name}
        entry.update(getattr(record, "fields", {}))
        trace = getattr(record, "trace", None)
        if trace and PROJECT:
            entry["logging.googleapis.com/trace"] = f"projects/{PROJECT}/traces/{trace}"
        return json.dumps(entry, default=str)


def setup() -> None:
    """Call once at start-up, after uvicorn set up its own logging (it does before importing the app)."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter() if ON_CLOUD_RUN else logging.Formatter("%(levelname)s %(message)s"))
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(logging.INFO)
    for name in ("uvicorn", "uvicorn.error"):  # startup lines and tracebacks of unhandled errors
        logging.getLogger(name).handlers[:] = []
        logging.getLogger(name).propagate = True
    # Cloud Run already logs every request; ours below adds the route and joins the trace.
    logging.getLogger("uvicorn.access").disabled = ON_CLOUD_RUN


def trace_id(scope: Scope) -> Optional[str]:
    for key, value in scope.get("headers", []):
        if key == b"x-cloud-trace-context":  # TRACE_ID/SPAN_ID;o=1
            return value.decode().split("/")[0] or None
    return None


class RequestLog:
    """ASGI middleware: one line per API request. The frontend's own files (/assets) aren't logged."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http" or scope["path"].startswith("/assets/"):
            return await self.app(scope, receive, send)
        start, status = time.perf_counter(), 500

        async def send_status(message: Message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_status)
        finally:
            route = getattr(scope.get("route"), "path", None) or "(no route)"
            ms = round((time.perf_counter() - start) * 1000)
            log.info("%s %s %s %dms", scope["method"], route, status, ms, extra={
                "trace": trace_id(scope),
                "fields": {"method": scope["method"], "route": route, "status": status, "ms": ms},
            })

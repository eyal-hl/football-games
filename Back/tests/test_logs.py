"""Logs: one JSON line a request, in the shape Cloud Logging reads."""
import json
import logging

from fastapi import FastAPI
from fastapi.testclient import TestClient

import logs


def test_a_request_is_logged_with_its_route_pattern_status_and_trace(caplog, monkeypatch):
    monkeypatch.setattr(logs, "PROJECT", "proj")
    app = FastAPI()
    app.get("/players/{player_id}")(lambda player_id: player_id)
    app.add_middleware(logs.RequestLog)
    with caplog.at_level(logging.INFO, logger="football"):
        TestClient(app).get("/players/7", headers={"X-Cloud-Trace-Context": "abc123/1;o=1"})
    entry = json.loads(logs.JsonFormatter().format(caplog.records[-1]))
    assert entry["route"] == "/players/{player_id}" and entry["status"] == 200 and entry["method"] == "GET"
    assert entry["severity"] == "INFO"
    assert entry["logging.googleapis.com/trace"] == "projects/proj/traces/abc123"


def test_an_unhandled_error_is_logged_as_a_500(caplog):
    app = FastAPI()

    @app.get("/boom")
    def boom():
        raise ValueError("no")

    app.add_middleware(logs.RequestLog)
    with caplog.at_level(logging.INFO, logger="football"):
        assert TestClient(app, raise_server_exceptions=False).get("/boom").status_code == 500
    assert caplog.records[-1].fields["status"] == 500


def test_an_error_carries_its_traceback():
    try:
        raise ValueError("bad")
    except ValueError:
        record = logging.LogRecord("x", logging.ERROR, "", 0, "failed", None, exc_info=__import__("sys").exc_info())
    entry = json.loads(logs.JsonFormatter().format(record))
    assert entry["severity"] == "ERROR" and "ValueError: bad" in entry["message"]

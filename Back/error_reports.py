"""Sentry: unhandled errors in the API, with the commit and data Release that were running. Off unless
SENTRY_DSN is set (deploy.yml passes the SENTRY_DSN_API repo variable). No personal data is sent: no IPs,
cookies or headers, and no performance tracing (the free plan's quota goes to errors)."""
import os
import sqlite3

from const import COMMIT, DB_PATH

DSN = os.environ.get("SENTRY_DSN", "")


def data_release() -> str:
    """The data Release db.db is (see scripts/db_release.py), read once at start-up."""
    try:
        conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
        try:
            row = conn.execute("SELECT value FROM meta WHERE key = 'data_release'").fetchone()
        finally:
            conn.close()
        return row[0] if row else "unknown"
    except sqlite3.Error:
        return "unknown"


def setup() -> None:
    if not DSN:
        return
    import sentry_sdk

    sentry_sdk.init(
        dsn=DSN,
        release=COMMIT,
        environment=os.environ.get("K_SERVICE", "local"),
        # No IPs or user info, cookies, request headers or bodies; the URL and its query stay (they say which
        # Players and Criteria broke).
        data_collection={"user_info": False, "cookies": {"mode": "off"},
                         "http_headers": {"request": {"mode": "off"}}, "http_bodies": []},
        traces_sample_rate=0,
    )
    sentry_sdk.get_global_scope().set_tag("data_release", data_release())

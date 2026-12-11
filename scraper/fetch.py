"""Polite page fetching from Transfermarkt.

One request at a time, SLEEP_TIME between requests, and a long pause on 503.
Never parallelise this or work around Transfermarkt's rate limiting.

A page given up on because we were refused (403, 429, 503, or no connection) counts as refused; a page that
doesn't exist (404 and the like) doesn't. After REFUSED_IN_A_ROW refused pages in a row we're blocked, and
the run stops (Blocked) instead of spending hours retrying.
"""
import time
from typing import Optional

import requests

from const import BASE_URL, HEADERS, SLEEP_TIME


REFUSED = {403, 429, 503}
REFUSED_IN_A_ROW = 5


class Blocked(Exception):
    """Transfermarkt refused several pages in a row: stop, and publish nothing from this run."""


class Fetcher:
    """Call with a path (relative to BASE_URL) to get the page's HTML, or None after `retries` failures."""

    def __init__(self, delay: float = SLEEP_TIME, retries: int = 10, backoff: float = 60):
        self.delay, self.retries, self.backoff = delay, retries, backoff
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        self.pages = self.refused = self.refused_in_a_row = 0

    def __call__(self, path: str) -> Optional[str]:
        url = BASE_URL + path
        self.pages += 1
        refused = False
        for attempt in range(1, self.retries + 1):
            time.sleep(self.delay)
            try:
                response = self.session.get(url, timeout=60)
            except requests.RequestException as e:
                print(f"Attempt {attempt}: error fetching {url}: {e}")
                refused = True
                continue
            if response.status_code == 200:
                self.refused_in_a_row = 0
                return response.text
            print(f"Attempt {attempt}: {url} returned {response.status_code}")
            refused = response.status_code in REFUSED
            if response.status_code == 503:
                time.sleep(self.backoff)
        print(f"Gave up fetching {url} after {self.retries} attempts")
        if refused:
            self.refused += 1
            self.refused_in_a_row += 1
            if self.refused_in_a_row >= REFUSED_IN_A_ROW:
                raise Blocked(f"{self.refused_in_a_row} pages in a row refused; last {url}")
        else:
            self.refused_in_a_row = 0
        return None

    def refused_share(self) -> float:
        return self.refused / self.pages if self.pages else 0.0

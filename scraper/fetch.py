"""Polite page fetching from Transfermarkt.

One request at a time, SLEEP_TIME between requests, and a long pause on 503.
Never parallelise this or work around Transfermarkt's rate limiting.
"""
import time
from typing import Optional

import requests

from const import BASE_URL, HEADERS, SLEEP_TIME


class Fetcher:
    """Call with a path (relative to BASE_URL) to get the page's HTML, or None after `retries` failures."""

    def __init__(self, delay: float = SLEEP_TIME, retries: int = 10, backoff: float = 60):
        self.delay, self.retries, self.backoff = delay, retries, backoff
        self.session = requests.Session()
        self.session.headers.update(HEADERS)

    def __call__(self, path: str) -> Optional[str]:
        url = BASE_URL + path
        for attempt in range(1, self.retries + 1):
            time.sleep(self.delay)
            try:
                response = self.session.get(url, timeout=60)
            except requests.RequestException as e:
                print(f"Attempt {attempt}: error fetching {url}: {e}")
                continue
            if response.status_code == 200:
                return response.text
            print(f"Attempt {attempt}: {url} returned {response.status_code}")
            if response.status_code == 503:
                time.sleep(self.backoff)
        print(f"Gave up fetching {url} after {self.retries} attempts")
        return None

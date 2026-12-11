"""The Fetcher tells a missing page from being refused, and stops when it's blocked."""
import pytest
import requests

from fetch import Blocked, Fetcher


class Response:
    def __init__(self, status, text=""):
        self.status_code, self.text = status, text


def fetcher(statuses):
    """A Fetcher whose every request gets the next status in `statuses` (an exception class is raised)."""
    f = Fetcher(delay=0, retries=2, backoff=0)
    answers = iter(statuses)

    def get(url, timeout):
        answer = next(answers)
        if isinstance(answer, type):
            raise answer("down")
        return Response(answer, "<html>")

    f.session.get = get
    return f


def test_a_missing_page_is_not_refused():
    f = fetcher([404, 404])
    assert f("/x") is None
    assert (f.pages, f.refused) == (1, 0)


def test_a_page_refused_on_every_attempt_counts_and_a_success_resets_the_run():
    f = fetcher([403, 403, 200])
    assert f("/x") is None and f("/y") == "<html>"
    assert (f.pages, f.refused, f.refused_in_a_row) == (2, 1, 0)
    assert f.refused_share() == 0.5


def test_five_refused_pages_in_a_row_mean_blocked():
    f = fetcher([429, requests.ConnectionError] * 5)
    for _ in range(4):
        assert f("/x") is None
    with pytest.raises(Blocked):
        f("/x")

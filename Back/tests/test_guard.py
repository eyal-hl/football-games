"""The Guard: other websites' browsers are refused, and each client gets a fair rate."""
from fastapi import FastAPI
from fastapi.testclient import TestClient

from guard import Guard


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def client(clock, burst=3, rate=1.0):
    app = FastAPI()
    app.get("/ping")(lambda: "pong")
    app.get("/assets/x.js")(lambda: "js")
    app.add_middleware(Guard, origins=["https://eyal-hl.github.io"], burst=burst, rate=rate, clock=clock)
    return TestClient(app)


def test_our_frontends_and_scripts_without_an_origin_pass_other_websites_dont():
    c = client(Clock(), burst=10)
    assert c.get("/ping", headers={"Origin": "https://eyal-hl.github.io"}).status_code == 200
    assert c.get("/ping").status_code == 200
    assert c.get("/ping", headers={"Origin": "http://testserver"}).status_code == 200  # the site itself
    assert c.get("/ping", headers={"Origin": "https://copycat.example"}).status_code == 403


def test_each_client_gets_a_burst_then_the_rate():
    clock = Clock()
    c = client(clock)
    me, other = {"X-Forwarded-For": "1.1.1.1"}, {"X-Forwarded-For": "2.2.2.2"}
    assert [c.get("/ping", headers=me).status_code for _ in range(4)] == [200, 200, 200, 429]
    assert c.get("/ping", headers=other).status_code == 200
    assert c.get("/assets/x.js", headers=me).status_code == 200  # the frontend's files are free
    clock.now += 1  # one more token
    assert [c.get("/ping", headers=me).status_code for _ in range(2)] == [200, 429]


def test_a_forged_forwarded_for_does_not_buy_a_new_bucket():
    c = client(Clock(), burst=1)
    assert c.get("/ping", headers={"X-Forwarded-For": "9.9.9.9, 1.1.1.1"}).status_code == 200
    assert c.get("/ping", headers={"X-Forwarded-For": "8.8.8.8, 1.1.1.1"}).status_code == 429

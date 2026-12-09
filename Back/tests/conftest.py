"""Shared fixtures: an in-memory SQLite database with a tiny, hand-built football world.

Squads (Team, Season: Players):
    A 2010: 1, 2        A 2011: 2, 3        A 2012: 2, 3
    B 2012: 3, 4        D 2013: 4, 5        B 2015: 1, 6
    C 2014: 6, 5        E 2016: 2, 3

Shortest Path 1 -> 5 is 1-6-5. Without Team C or Player 6 it is 1-2-3-4-5.

Leagues per Team-Season: every Squad above is in League l1, except B 2015 (League l2,
B was relegated) and E 2016 (in no scraped League).
"""
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from models.base import SQLModel
from models.honours import PlayerHonourModel, SpecialHonourModel
from models.leagues import LeagueModel
from models.player_team import PlayerTeamModel
from models.players import PlayerModel
from models.special_team import SpecialTeamModel
from models.specials import SpecialsModel
from models.team_season import TeamSeasonModel
from models.teams import TeamModel

SQUADS = {
    ("a", 2010): [1, 2],
    ("a", 2011): [2, 3],
    ("a", 2012): [2, 3],
    ("b", 2012): [3, 4],
    ("d", 2013): [4, 5],
    ("b", 2015): [1, 6],
    ("c", 2014): [6, 5],
    ("e", 2016): [2, 3],
}
NATIONALITY = {1: "Argentina", 2: "Argentina", 3: "Spain", 4: "Spain", 5: "Brazil", 6: "Argentina"}


@pytest.fixture
async def session():
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
    factory = async_sessionmaker(bind=engine, expire_on_commit=False)
    async with factory() as s:
        s.add(LeagueModel(league_id="l1", name="League One", img_ref="https://x/tiny/l1.png"))
        s.add(LeagueModel(league_id="l2", name="League Two", img_ref=""))
        for t in "abcde":
            s.add(TeamModel(team_id=t, name=f"Team {t.upper()}", league_id="l1", ref="", img_ref=""))
        for pid, nat in NATIONALITY.items():
            seasons = sum(pid in players for players in SQUADS.values())  # stands in for the scraper's fame
            s.add(PlayerModel(player_id=pid, name=f"P{pid}", name_unaccented=f"P{pid}", ref="", img_ref="",
                              nationality=nat, birth_date=None, fame=seasons))
        for (team, season), players in SQUADS.items():
            for pid in players:
                s.add(PlayerTeamModel(player_id=pid, team_id=team, year=season, player_number=None,
                                      age_at_club=None, position=None))
        for (team, season) in SQUADS:
            league = {("b", 2015): "l2", ("e", 2016): None}.get((team, season), "l1")
            if league:
                s.add(TeamSeasonModel(team_id=team, year=season, league_id=league))
        s.add(SpecialsModel(special_id="boss", name="The Boss", ref="", img_ref="", type="manager"))
        s.add(SpecialTeamModel(special_id="boss", team_id="b", year=2012))
        s.add(SpecialsModel(special_id="cup", name="The Cup", ref="", img_ref="cup.png", type="cup_winner"))
        s.add(SpecialTeamModel(special_id="cup", team_id="a", year=2010))
        # Achievements pages: Player 2 left A before it won the Cup; Player 5 won it abroad (no Squad here).
        s.add(SpecialHonourModel(special_id="cup", honour="erfolge/9"))
        for pid in (2, 5):
            (await s.get(PlayerModel, pid)).honours_known = 1
        s.add(PlayerHonourModel(player_id=5, honour="erfolge/9", year=2013, team_id="", name="Cup winner"))
        # World Cup winners 1 and 3; Argentina internationals 1, 2 and 6, Spain 3.
        for pid in (1, 3):
            s.add(PlayerHonourModel(player_id=pid, honour="erfolge/101", year=2014, team_id="", name="World Cup winner"))
        for pid, team, name, caps in ((1, "argentinien", "Argentina", 10), (2, "argentinien", "Argentina", 3),
                                      (6, "argentinien", "Argentina", 1), (3, "spanien", "Spain", 40)):
            player = await s.get(PlayerModel, pid)
            player.national_team, player.national_name, player.caps = team, name, caps
        await s.commit()
        yield s
    await engine.dispose()

"""Shared links: preview tags for chat apps, and a way on to the site."""
from services import previews


async def test_a_chain_pair_names_both_players(session):
    title, text, image = await previews.describe(session, "chain", "from=1&to=5&avoid=6")
    assert title == "Chain: P1 to P5"
    assert "Without P6." in text


async def test_a_solved_chain_says_how_long(session):
    _, text, _ = await previews.describe(session, "chain", "from=1&to=5&route=6")
    assert text.startswith("Linked in 2 handshakes")


async def test_who_fits_names_the_conditions(session):
    title, _, image = await previews.describe(session, "who-fits", "c=team:a&c=title:cup")
    assert title == "Who fits? Team A + The Cup" and image == "cup.png"


async def test_anything_else_gets_the_site(session):
    assert (await previews.describe(session, "grid", ""))[0] == "Football Explorer"
    assert (await previews.describe(session, "who-fits", "c=nonsense"))[0] == "Football Explorer"


def test_the_page_escapes_and_forwards():
    html = previews.page('A "quoted" <title>', "d", None, "https://x/chain?from=1&to=2")
    assert "&quot;quoted&quot; &lt;title&gt;" in html
    assert 'url=https://x/chain?from=1&amp;to=2' in html

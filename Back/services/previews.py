"""Link previews: what a shared link shows in WhatsApp, Telegram, Twitter and the like.

Chat apps read <meta> tags without running JavaScript, and the frontend on GitHub Pages is one static
page for every route. So shared links point at a small page here, `/s/<route>?<query>`, that names what
is shared (the pair, the conditions) and sends people straight on to the site.
"""
from html import escape
from typing import List, Optional, Tuple
from urllib.parse import parse_qs, urlencode

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.players import PlayerModel
from services import criteria

SITE_NAME = "Football Explorer"
DEFAULT = ("Football Explorer", "Football trivia built on every squad, season by season.", None)


def _ids(text: str) -> List[int]:
    return [int(x) for x in text.split(",") if x.isdigit()]


async def _players(session: AsyncSession, ids: List[int]) -> dict:
    if not ids:
        return {}
    found = await session.scalars(select(PlayerModel).where(PlayerModel.player_id.in_(ids)))
    return {p.player_id: p for p in found}


async def describe(session: AsyncSession, route: str, query: str) -> Tuple[str, str, Optional[str]]:
    """(title, description, image URL) for a shared page; the site's own when there's nothing to name."""
    q = {k: v[0] if len(v) == 1 else v for k, v in parse_qs(query).items()}
    if route == "chain" and "from" in q and "to" in q:
        start, end = (_ids(str(q["from"])) or [0])[0], (_ids(str(q["to"])) or [0])[0]
        route_ids, avoid = _ids(str(q.get("route", ""))), _ids(str(q.get("avoid", "")))
        found = await _players(session, [start, end, *avoid])
        if start in found and end in found:
            a, b = found[start], found[end]
            title = f"Chain: {a.name} to {b.name}"
            if "route" in q:
                steps = len(route_ids) + 1
                text = f"Linked in {steps} handshake{'s' if steps != 1 else ''}. Can you match it?"
            else:
                text = "Get from one to the other through teammates, one shared squad at a time."
            if avoid:
                text += " Without " + ", ".join(found[i].name for i in avoid if i in found) + "."
            return title, text, a.img_ref
    if route in ("who-fits", "combos"):
        refs = q.get("c", [])
        refs = [refs] if isinstance(refs, str) else refs
        try:
            shown = await criteria.resolve(session, [criteria.parse_ref(r) for r in refs])
        except criteria.InvalidCriterion:
            shown = []
        if shown:
            names = " + ".join(c.name for c in shown)
            image = next((c.image for c in shown if c.image), None)
            if route == "who-fits":
                return f"Who fits? {names}", "Name every player who ticks all of these. How many can you get?", image
            return f"Combos: {names}", "Every player who ticks all of these, at any point in their career.", image
    return DEFAULT


def page(title: str, description: str, image: Optional[str], target: str) -> str:
    """A page with the preview tags that sends a person on to `target` at once."""
    t, d, u = escape(title), escape(description), escape(target)
    img = f'<meta property="og:image" content="{escape(image)}">' if image else ""
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>{t}</title>
<meta name="description" content="{d}">
<meta property="og:site_name" content="{SITE_NAME}">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:type" content="website">
<meta property="og:url" content="{u}">
{img}
<meta name="twitter:card" content="summary">
<meta http-equiv="refresh" content="0; url={u}">
<link rel="canonical" href="{u}">
</head><body><a href="{u}">{t}</a><script>location.replace({target!r})</script></body></html>"""

# The site and the API move to our own domain, with the API same-origin

> **Open:** which host sits in front (Firebase Hosting or a Cloudflare Worker) is not decided yet. It is settled when the domain is bought. Everything else here is decided.

Today the site is on `eyal-hl.github.io` and the API on a `run.app` address. Two unrelated origins force CORS, block first-party cookies, and break Firebase's redirect sign-in (ADR 0007). And everything tied to the origin (stats in `localStorage`, installed apps, shared links) gets harder to move the longer it stays on `github.io`.

So the site moves to a domain we own, DNS on Cloudflare, and the API is served from the same origin under `/api`. The API keeps its routes; the front door strips the prefix, and `VITE_API_BASE` becomes `/api`. The front door also serves `/__/auth/*` for Firebase, caches public football answers until the next data deploy, and never caches `/api/me/*`. The old `github.io` site becomes a redirect that carries each visitor's stats across once.

## Considered Options

- **Firebase Hosting in front of Cloud Run** (leaning this way): same Google project, rewrites `/api/**` to Cloud Run, CDN caching through `Cache-Control`, preview channels, and `/__/auth` built in. Nothing extra to run or secure.
- **Cloudflare Pages plus a Worker as the front door**: keeps a later move of the API to Cloudflare Containers a one-line change, but adds a Worker, a shared secret header so Cloud Run refuses direct calls, and a 100k-requests-a-day free limit that every API call counts against.
- **Stay on GitHub Pages**: keeps every problem above.
- **Cloud Run domain mapping on an `api.` subdomain**: Google calls it Preview and not recommended for production, and it is still cross-origin.
- **A Google load balancer**: costs money every month.

## Consequences

- A domain to renew, about $10 to $15 a year.
- `Back/guard.py` must take the client IP from the front door's header (trusted only from the front door) and add the new origin to `ALLOWED_ORIGINS`.
- Per-link chat previews (`/s/...`) can come back, because links are on our own domain.
- Share links, `deploy.yml`'s Pages job and `FOOTBALL_SITE` change with the move.

# Playing stays anonymous; Firebase Auth with Google only, checked as a token

Every game works without an account. Signing in exists only to keep results and saved things across devices. On the first sign-in, the site uploads the stats already in `localStorage`, once.

Sign-in is Firebase Auth with Google as the only method: no passwords to store, reset or leak. Other providers can be added in Firebase without touching the API. The browser sends `Authorization: Bearer <ID token>` on `/me/*` routes. One `current_user` dependency checks the token with PyJWT against Google's public keys (audience, issuer, expiry), then finds or creates the `users` row for `(firebase, uid)`. Football routes ignore auth and stay public and cacheable. Rate limits become per user for writes and per IP for anonymous reads.

Personal stats stay judged by the browser: cheating only fools yourself. Anything competitive (leaderboards, a ranked daily puzzle) needs server-issued puzzles, server-checked answers, and `GET /games/grid/all_answers` closed for those games.

## Considered Options

- **Clerk, Supabase Auth**: another vendor and account; Firebase is free to 50k monthly users and sits in the same Google project.
- **Self-hosted auth**: passwords and emails become ours to protect.
- **`firebase-admin` to verify tokens**: heavier, and ties the check to Firebase. With PyJWT only the issuer and key URL are Firebase-specific.
- **Session cookies**: need CSRF defence and a shared domain; bearer tokens work wherever the API is served.

## Consequences

- Firebase's redirect sign-in breaks in browsers that block third-party storage unless its `authDomain` is our own domain, so sign-in waits for ADR 0008.
- `DELETE /me` removes a person's rows and their Firebase user, from day one. A short privacy note ships before launch.
- Moving off Firebase later means re-linking accounts; our own `users.id` keeps that contained.

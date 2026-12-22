# Smart SpaceBasics

Multi-user tool that books tomorrow's mess on [SpaceBasic](https://portal.spacebasic.com/login)
automatically, every day, with each student's own meal preferences.

> **Status: MVP with mock adapter.** The real SpaceBasic endpoints are not verified yet —
> nobody has logged in during development. The app runs end-to-end in demo mode today;
> the real adapter is a skeleton that plugs in after one supervised discovery session
> (see below). Nothing here claims the real portal flow works yet.

## Stack

Node.js (≥20), **zero dependencies** — built-in `http`, `crypto` (AES-256-GCM + scrypt),
`node:test`, and a JSON-file store. Chosen so the MVP runs anywhere with `node` alone,
no install step, and the security-critical code is small enough to audit. Swap the JSON
store for Postgres/SQLite and add a framework when scaling past friends.

## How multi-account works

1. Student registers on this tool (own password, scrypt-hashed).
2. Student connects SpaceBasic: email + password are forwarded **once** to SpaceBasic
   to obtain a JWT. **Only the JWT is stored, AES-256-GCM encrypted. The SpaceBasic
   password is never stored or logged.**
3. Student sets meal type per weekday (breakfast/lunch/dinner) and pause dates.
4. Daily worker (configurable time, default 18:00) queues every connected, unpaused
   user and books tomorrow's mess with that user's own token — one at a time, with
   spacing, retries with backoff, and a per-user audit record.
5. JWT expires (~every 2 months): user is marked `token_expired`, dashboard prompts
   reconnect, other users are unaffected.
6. Admin view lists users and booking status (admin = `ADMIN_EMAIL` at registration).

## Run it (demo mode)

```bash
cp .env.example .env   # fill ENCRYPTION_KEY, SESSION_SECRET, ADMIN_EMAIL
export $(grep -v '^#' .env | xargs)
npm test               # core logic tests
npm start              # http://localhost:3000
npm run worker -- --once   # one booking run now (mock adapter)
```

Demo: register, connect SpaceBasic with any email/password (mock accepts all except
password `wrong`), set preferences, hit "Book tomorrow now".

## Security model

- SpaceBasic passwords: forwarded once, never stored.
- JWTs: AES-256-GCM at rest, key only in env (`ENCRYPTION_KEY`), never committed.
- Tool passwords: scrypt + per-user salt.
- Disconnect deletes the stored token immediately.
- Before opening beyond friends: HTTPS, rate limiting, DPDPA consent wording,
  account/data deletion, and a check of college/portal rules on automation.

## Discovery steps (needed before real bookings)

One supervised session with a real account — record from the logged-in UI/network tab,
never copy token values into files or chat:

- [ ] Login request: endpoint, payload (incl. DPDPA consent field), where the JWT
      returns (body / cookie / localStorage), expiry.
- [ ] Mess booking: path/endpoint, how "tomorrow" is selected, date format.
- [ ] Meal types per meal (veg/non-veg/egg/…), confirm step, success response.
- [ ] Cutoff time; can a booking be changed/cancelled, until when; advance window.
- [ ] Already-booked behaviour (idempotency) and expired-JWT signal (401 vs redirect).
- [ ] First real booking together; verify on a fresh page load.
- [ ] Implement `RealAdapter` in `src/spacebasic.js` against the verified endpoints,
      set `SPACEBASIC_ADAPTER=real`, prove on one account 3–4 days, then invite friends.

## Roadmap

- Real adapter after discovery; confirmation notifications (WhatsApp/email)
- Re-login reminder before token expiry; pause/resume shortcuts
- Postgres + proper sessions + HTTPS deployment; queue scaling for 100+ users
- Per-user booking history page; admin failure alerts

## Layout

```
src/server.js      HTTP API + serves the UI
src/worker.js      daily booking worker
src/scheduler.js   due-user selection, queue, retries
src/spacebasic.js  adapter layer (mock + real skeleton) — only portal-touching code
src/crypto.js      AES-GCM token encryption, scrypt passwords
src/db.js          JSON store + user model
public/index.html  single-page UI
test/core.test.js  node:test suite
```

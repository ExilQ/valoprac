# VALOPRAC ranking service (Railway)

Checks the scores of today's challenge and keeps the leaderboard. It is separate
from the 1:1 relay on purpose: a check uses a whole CPU for up to 5 s, which
would freeze matches. How the challenge works and what the check can and cannot
find: `docs/LEADERBOARD.md`.

**Not deployed yet.** The site's `RANKING_URL` is empty, so the challenge is
practice only and nothing is sent.

- `server.js` starts it, `app.js` answers requests, `checker.js` works through
  the queue one run at a time in `check-worker.js`, `store.js` is the SQLite file.
- `dist/verifier.js` is the game's own simulation and rules, bundled from `src`
  by `pnpm build:ranking`. No packages at run time.
- Tests: `pnpm test:ranking` (plays real runs and tries to cheat).

## Going live

1. Railway service in the project `valoprac`, source this repository, variable
   `RAILWAY_DOCKERFILE_PATH=server/ranking/Dockerfile`, health check `/health`,
   one replica, a volume (any mount path; the service reads
   `RAILWAY_VOLUME_MOUNT_PATH`). Watch paths: `/server/ranking/**`, `/src/**`,
   `/packages/**`.
2. Variables: `RANKING_SECRET` (32 random bytes; signs tickets and makes the
   day's seed; without it one is made and kept in the database) and
   `ADMIN_TOKEN` (for the review list; without it that is off).
   `ALLOWED_ORIGINS` (comma separated) replaces the site's own two addresses.
3. Site: set `RANKING_URL` in `src/ranking/api.ts`, and add the same address to
   `connect-src` in `worker/headers.js` and `public/_headers`.
4. A usage limit in Railway covers the whole workspace: reaching it also stops
   the 1:1 relay and the other projects.

Deploy the service before a site version that changes the ruleset or
`CHALLENGE_CONDITIONS`. Raising `CHALLENGE_CONDITIONS` closes that day's
challenge until midnight.

## Reviewing

`RANKING_URL=… ADMIN_TOKEN=… npm run review` lists hidden runs and reported
names. `npm run review -- keep run ID`, `hide run ID`, `keep name TAG`,
`hide name TAG`, and `file ID` to save a replay that the site can open.

Local run: `pnpm build:ranking && cd server/ranking && ALLOW_LOCAL_ORIGINS=1 npm start`,
then `VITE_RANKING_URL=http://localhost:8090 pnpm dev`.

# VALOPRAC ranking service (Railway)

Checks the scores of today's challenge and keeps the leaderboard. It is separate
from the 1:1 relay on purpose: a check uses a whole CPU for up to 5 s, which
would freeze matches. How the challenge works and what the check can and cannot
find: `docs/LEADERBOARD.md`.

Public address: `https://ranking-production-5abade99.up.railway.app`. The site uses it from
`src/ranking/api.ts` (`RANKING_URL`), and the page policy (`worker/headers.js`,
`public/_headers`) allows it in `connect-src`.

- `server.js` starts it, `app.js` answers requests, `checker.js` works through
  the queue one run at a time in `check-worker.js`, `store.js` is the SQLite file.
- `dist/verifier.js` is the game's own simulation and rules, bundled from `src`
  by `pnpm build:ranking`. No packages at run time.
- Tests: `pnpm test:ranking` (plays real runs and tries to cheat).

## Deployment

- Railway project `valoprac`, service `ranking`, this repository, Dockerfile
  `server/ranking/Dockerfile` (built from the repository root), health check
  `/health`, one replica with at most 1 vCPU and 0.5 GB, volume `ranking-data` at
  `/data`. Watch paths: `/server/ranking/**`, `/src/**`, `/packages/**`.
- Variables: `RANKING_SECRET` (32 characters or more) signs tickets and makes
  each run's seed; without it one is made and kept in the database, and
  start-up and `/health` (`ok no-secret`) say so. Without a volume `/health`
  says `no-volume`. `/version` gives the running commit. `ADMIN_TOKEN` opens the review list;
  without it that is off. `ALLOWED_ORIGINS` (comma separated) replaces the site's
  own two addresses.
- A usage limit in Railway covers the whole workspace: reaching it also stops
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

# VALOPRAC 1:1 relay (Railway)

The real-time 1:1 mode (13.10) needs a small server that pairs two browsers in a
room and forwards their messages. It runs on Railway, not on a Cloudflare
Durable Object.

- Railway project `valoprac`, service `versus-relay`, root directory
  `/server/versus-relay`, start command `npm start`, health check `/health`.
- Public address: `wss://versus-relay-production.up.railway.app/api/versus?room=CODE`.
  The client uses it from `src/versus/link.ts` (`VERSUS_RELAY_URL`), and the
  page policy (`worker/headers.js`, `public/_headers`) allows it in `connect-src`.
- `ALLOWED_ORIGINS` (comma separated) lists the sites that may connect. Without
  it only `https://valoprac.trade` and `https://www.valoprac.trade` can.
  `ALLOW_LOCAL_ORIGINS=1` also lets `http://localhost` pages connect.

The relay reads no message. It assigns host and guest, turns away a third
player, forwards text up to 1024 characters, drops a socket that sends more
than 90 messages a second, and pings every 25 s to clear dead sockets. Rooms
live in memory only.

Local run: `npm install && ALLOW_LOCAL_ORIGINS=1 npm start`, then start the
site with `VITE_VERSUS_URL=ws://localhost:8080 pnpm dev`. Tests: `npm test`.

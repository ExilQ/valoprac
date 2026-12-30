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

Quick match (open rooms): `/api/versus?queue=1&v=PROTOCOL` puts the player in a
waiting line for that protocol version (`VERSUS_PROTOCOL` in
`src/versus/protocol.ts`). The relay pairs the two who waited longest, the
earlier one as host, in a room whose name is not a party code, so nobody else
can join it. It sends `{t:'queued'}` while a player waits and
`{t:'hello',role,peer:true,open:true}` when it pairs them.

- Cancel: closing the socket leaves the line.
- No opponent: after 120 s the relay sends `{t:'timeout'}` and closes with 4003.
- Opponent leaves: the other player gets `{t:'peer',present:false}` and is
  closed with 4002; a quick-match room cannot be rejoined.
- Abuse limits: two sockets from one address are never paired with each other
  (players on one network can use a party code), one address may have at most
  2 players waiting, and the whole line holds at most 2000. The per-address
  socket and connection-rate limits apply as for party rooms.

Coming back (13.70): a page that adds `r=1` to a room or queue address gets a
seat `token` in its `hello`. If its socket breaks (any close but 1000 or the
flood close) while it is in a room where every player asked for a token, the
relay keeps the seat for 20 s (`RESUME_MS`) and tells the other player
`{t:'peer',present:false,away:true}`. The page comes back at
`/api/versus?resume=TOKEN` and gets `{t:'hello',...,resumed:true}`; the other
player gets `{t:'peer',present:true,back:true}`. A resume replaces a socket the
relay still thinks is open. A kept seat counts as taken, so nobody else can
join it. When the wait runs out the relay lets the seat go as if the player had
left (`{t:'peer',present:false}`, and 4002 in a quick-match room); a token
without a seat is closed with 4004. A page may send `{"t":"z"}` to check its own
connection: the relay answers the sender with the same text and forwards
nothing.

Local run: `npm install && ALLOW_LOCAL_ORIGINS=1 npm start`, then start the
site with `VITE_VERSUS_URL=ws://localhost:8080 pnpm dev`. Tests: `npm test`.

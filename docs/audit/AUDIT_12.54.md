# 12.54 code audit — pass 1

Scope: the whole repository. That covers the web app (React/Three.js), both
workers (Cloudflare and the ChatGPT Sites response worker), the usage API and
D1 schema, the Pixel Streaming broker, token handling and the build scripts.

## Method
- `pnpm audit`, a secret-pattern scan of tracked files and the built output.
- A static import-graph walk from `src/main.tsx` to see what every page downloads first.
- Grep audits for risky APIs (`innerHTML`, `eval`, `new Function`, `window.open`,
  `postMessage`), unchecked `JSON.parse`, file and URL inputs, and listeners or
  timers without cleanup.
- Allocation counts in per-frame methods.
- The real Cloudflare worker under `wrangler dev`, loaded in Chrome on every
  page: response headers, `crossOriginIsolated`, console, failed requests and
  training start.

## Already sound (no change needed)
- **Workers:** hash-based CSP for inline scripts and `frame-ancestors 'none'`.
  Unknown documents return a real 404, and hidden files are refused.
- **Usage API:** checks the origin and `Sec-Fetch-Site`, honours GPC/DNT, caps
  and streams the request body, rate-limits by network and session, signs
  tokens bound to the network, and commits to D1 in one atomic batch.
- **GPU grants:** not served on Cloudflare, where the identity header could be
  forged. Grants are single-use (`jti`) and expire after 60 s.
- **Broker:** compares tokens in constant time, checks `Origin` on HTTP and on
  WebSocket upgrades, trusts forwarding headers only from loopback, and rate-limits.
- **Client:** no HTML injection sinks. Every import is size-limited and
  validated; replay gzip is capped both compressed and decompressed. All
  `JSON.parse` of stored data is guarded.
- **Runtime:** the error boundary and WebGL context-loss handling work, and
  per-frame allocation is low (scratch objects are reused).

## Fixed in 12.54
| Area | Finding | Fix |
|---|---|---|
| Dependencies | 2 critical, 1 high and 4 moderate advisories: tinypool and @vitest/mocker (dev), vite 6.4.4 `fs.deny` (dev), ws DoS | vitest 4.1.12, vite 6.4.6, `ws` overridden to ^8.23.1. `pnpm audit`: none |
| Isolation | No cross-origin isolation; `performance.now()` coarsened | COOP same-origin, COEP require-corp, CORP same-origin, Origin-Agent-Cluster. Verified `crossOriginIsolated === true` on every page; timer resolution 5 µs |
| Headers | Policy defined three times (two workers and `_headers`) and could drift | `worker/headers.js` shared by both workers; a test keeps `_headers` identical. Added `frame-src 'none'`, `form-action`, `manifest-src`, `upgrade-insecure-requests` and a wider Permissions-Policy |
| Routing (Cloudflare) | `/guide`, `/aim-methodology`, `/footsteps`, `/tactical-guide`, `/valorant-aim-trainer` and `/migration` redirected forever | Removed the bare `X → X.html` rewrites; a test rejects that rule shape |
| First load | Every page preloaded all of Three.js (152 KB gz, ~600 KB parsed) because the menu imported level geometry for a 2D plan | Plan drawn from `public/map-plans.json` (8 KB gz); peek-zone summary without geometry; duel math without Three.js. First load 354 → 193 KB gz (−46%). A test forbids Three.js in the entry graph |
| Polish | Three pages had no icon link (favicon.ico 404) | Icon link added |

## Next (pass 2)
- Settings, maps, statistics, Unreal and tools still load Three.js lazily
  through their page code.
- The response worker is at 94% of its compressed size budget.

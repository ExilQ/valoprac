# VALOPRAC 12.60 — code audit pass 3

Follows [AUDIT_12.55.md](./AUDIT_12.55.md) and reviews everything added in 12.56–12.59 (enemy audio and vitals, map moods, footwork, aspect ratio, motion). Training rules, replay checksums and settings are unchanged.

## Method

- Dependency audit (`pnpm audit`): no known vulnerabilities.
- Type check with `noUnusedParameters` as a probe: 3 hits (2 cosmetic, 1 test); left as is.
- Browser runs: 11 pages smoke-tested for console errors, axe-core on 7 pages × 2 themes, a 40 s in-game heap trace, AudioContext ownership tracing.
- Deploy size: compressed bytes per top-level folder of the built site.

## Findings and fixes

| Area | Finding | Fix | Guard |
|---|---|---|---|
| Deploy size | The response worker was at 95% of its 10 MiB compressed budget; 3.7 MB of that was documentation screenshots (interface and physics comparisons). | Re-encoded the 17 WebP screenshots at q74 (3.7 MB → 1.5 MB, no visible change at page size). Validation PNGs were kept lossless: 256-colour quantisation banded their gradients. | `audit-1260.test.ts` caps the two folders at 2 MB. |
| Error text | A refused drill save (quota full, private browsing) showed the browser's raw English `QuotaExceededError` in the editor. | `writeDrills` throws a Korean explanation with a next step (English in the catalogue). | `audit-1260.test.ts`. |
| Weapon motion | A one-frame view reset (new duel round, respawn, replay seek) counted as a very fast turn and kicked the gun sideways. | Steps over 1.2 rad in one frame are treated as a reset. | `motion-1259.test.ts`. |

## Checked with no defects

- Console: no errors on 11 pages. The only warning is a one-time `ReadPixels` stall from the deliberate graphics benchmark and light-capture measurement at start.
- Accessibility: 0 axe violations (7 pages × light/dark).
- Memory: heap flat at ~59 MB over 40 s of play (the replay input log grows by ~0.1 MB per 5 s, by design). Leaving a session navigates to another page, which frees the WebGL context.
- AudioContexts: three per training page — menu music (suspended), interface clicks (suspends when idle) and training audio — each owned and closed by its module.
- Audio load: enemy fire is now always audible, but voices stay capped at 48 with oldest-first release.
- Aspect ratio: no simulation code depends on FOV or aspect; only the renderer's cameras do.

# VALOPRAC 12.55 — code audit pass 2

Follows [AUDIT_12.54.md](./AUDIT_12.54.md). Training rules, replay checksums and settings are unchanged.

## Findings and fixes

| Area | Finding | Fix | Guard |
|---|---|---|---|
| Load weight | `SettingsPanel` statically imported `benchmarks/footstepComparison`, which pulls `three` (153 KB gzip) into the settings and streaming routes. | `FootstepSettings` loads the comparison with `import()` only when the button is pressed. | `audit-1255.test.ts`: SettingsPanel, StreamingStage, History, WeaponSelection and AimDashboard have no static path to `three`. Built chunks checked as well. |
| Module boundaries | `History` imported `Trend`/`ResultDetails` from `Results`, dragging the whole results screen (and its geometry imports) into history. | Moved to `ui/ResultDetails.tsx`; `Results` re-exports them. | Same test (History). |
| Dead code | 23 unused locals/imports (18 in app code, 5 in tests), including two never-read renderer fields and an unused `toggle` helper in advanced settings. | Removed. | `noUnusedLocals: true` in `tsconfig.json`; asserted by `audit-1255.test.ts`. |
| Replay determinism | `DefenderAI.holdingPoint` is never read, but `deterministicState` serializes every own property of the defender, so removing it broke three replay-fixture tests. | Kept as a public `readonly` property with a comment pointing at `engine/replay/integrity.ts`. | Existing replay fixture tests (`weapons-v6`, `replay-physics-versions`). |
| Repository hygiene | The 12.54 commit included 27 local miniflare files under `.wrangler/` (local D1/KV/R2/cache state, 5.6 MB). They hold only local dev data. | Removed from the index; `.wrangler/` added to `.gitignore`. | `audit-1255.test.ts`. |

## Checked with no defects

- Accessibility: axe-core on 8 pages × light/dark: 0 violations.
- Import graph: 295 modules, 0 cycles (Tarjan SCC).
- Storage: every `localStorage` write either sits in `try/catch` or its callers catch and show a message.

## Known and accepted

- Map library, training platform (scenario editor/routes) and results still load `three`: they run the simulation geometry and validation, which use `three` math types. Separating those would touch replay-checksummed code for a page that is usually opened next to a 3D session anyway.

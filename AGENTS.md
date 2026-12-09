# VALOPRAC — notes for coding agents

VALOPRAC is a browser aim/tactical trainer: React 19, TypeScript, Vite 6, Three.js r180,
vitest. Package manager pnpm (see `packageManager`), Node `>=24.22.1 <25`.

Talk to the owner in Korean. Code, commits and release notes are in English.

## Branch
Unreleased 13.06 work (M1–M13 of the model audit) is on `claude/sweet-gauss-44fzan`.
Start from that branch, not from `main`/`production`. Do not push to `production`.

## Setup and checks
```
pnpm install
pnpm build
```
`pnpm build` runs tsc, the Vite build, the whole vitest suite and the validation
scripts, and rewrites `public/*-validation.json`. A change is ready only when it passes.
After it passes, delete build output before committing (`rm -rf public/downloads dist-client dist`)
and commit the regenerated `public/*-validation.json` files with the change.

One test file: `pnpm exec vitest run src/tests/<name>.test.ts`.

Rules the suite enforces that are easy to trip:
- No new source line over 200 characters beyond `src/tests/fixtures/long-lines-baseline.json`
  (golden-refactor-1261). Split long lines.
- Changing weapon geometry can change the Unreal export; the unreal-export-sync test
  says how to regenerate it.

## How model work is done (13.06 audit loop)
Scope: first- and third-person weapons, knife, arms, gripping hands, fingers and their
motion (reload, draw, aim, fire, pump/bolt, knife attacks). HUD and menu design are out of scope.

Each round:
1. Pick one property not yet checked (see the open list at the end of
   `docs/model-audit/MODEL_AUDIT_13.06.md`). Measure it on several weapons / knife skins
   with geometry probes and close-up renders (`tools/model-probe/README.md`), and in
   live play when possible.
2. Fix only what the measurements confirm. Add a regression test
   `src/tests/<topic>-1306.test.ts` that fails on the old code and passes on the new.
3. `pnpm build` must pass, then commit and push.
4. Append the round (checked / found / fixed / result / test) to the audit doc.

Designs stay original: never recreate a model, name or look from an existing game.

Key files: `src/engine/rendering/ViewmodelArms.ts` (gloves, grips, finger curls,
hand motion), `ArsenalView.ts` (16 arsenal guns, `arsenalGrips`), `WeaponView.ts`
(rifleA, rifleB, operator, sheriff), `KnifeView.ts`, `viewmodel.ts` (pose, framing),
`RangeRenderer.ts` (per-frame overrides, graphics presets), `weaponHold.ts` (third person).

## Releases
Several rounds go into one larger patch with short, professional English notes.
A release touches the same files as the 13.05 commit (`git show --stat 4f6e8b8`):
`docs/releases/vX.YY.md`, `package.json` version, `public/release.json` (version,
patchLabel), `scripts/validate-release.mjs`, `src/i18n/patches.en.json` and
`src/ui/patchNotesData.ts` (Korean entry), plus the regenerated validation JSON.
The GitHub release workflow runs when `docs/releases/v*.md` changes on `production`
or on a `claude/**` branch; on another branch it does not publish.

# VALOPRAC — notes for coding agents

VALOPRAC is a browser aim/tactical trainer: React 19, TypeScript, Vite 6, Three.js r180,
vitest. Package manager pnpm (see `packageManager`), Node `>=24.22.1 <25`.

Talk to the owner in Korean. Code, commits and release notes are in English.

## Branch
`production` is the live branch: Cloudflare deploys it to valoprac.trade and GitHub
Releases are cut from it. Start a new `claude/` branch from `production` and open a pull
request into `production`. Do not push to `production` directly; the owner merges.
`main` and `claude/sweet-gauss-44fzan` are old and not deployed.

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
**An ordinary pull request does not change the version.** Merging into `production` already
deploys the change to valoprac.trade, so nothing waits for a version number. Do not touch the
version files listed below, and do not put a version number in the title, branch or test name.

If users can notice the change, add one note file, `docs/releases/pending/<topic>.md`
(format: `docs/releases/README.md`).

The version goes up once for a whole batch, in a release pull request of its own, when
**at least 10 pull requests** have been merged since the last version, or when the owner asks
for a release. An urgent fix is not a reason to bump: it is live as soon as it is merged.
Count them with the command in `docs/releases/README.md`. At 10 or more, tell the owner a
release is due; do not add the bump to other work.

The release pull request turns every pending note into one version, deletes those files, and
touches the same files as the 13.05 commit (`git show --stat 4f6e8b8`):
`docs/releases/vX.YY.md`, `package.json` version, `public/release.json` (version,
patchLabel), `scripts/validate-release.mjs`, `src/i18n/patches.en.json` and
`src/ui/patchNotesData.ts` (Korean entry), plus the regenerated validation JSON.
Notes are short, professional English. The GitHub release workflow runs when
`docs/releases/v*.md` changes on `production` only, so a version is released when its release
pull request is merged, from the same commit the site deploys. A release is done when CI
passes and https://valoprac.trade/release.json shows the version.

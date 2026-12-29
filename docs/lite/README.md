# VALOPRAC lite release

Every GitHub Release ships two files:

- `valoprac-vX.NN-source.zip`: the full source, as on `production` and valoprac.trade.
- `valoprac-vX.NN-lite-source.zip`: the same source and the same game (VWE physics and graphics,
  training, 1v1, AI coach) with the heavy model files left out, so its site build is about 10 MB
  instead of about 500 MB.

There is no lite branch. The release workflow (`.github/workflows/release.yml`) makes the lite
copy from the release commit with `scripts/lite/strip-heavy-assets.mjs`, zips it, then installs,
tests and builds that copy on its own and fails the release if a heavy file is still in the build
or the build is over the size budget (`scripts/lite/verify-lite-size.mjs`). CI (job `lite` in
`.github/workflows/ci.yml`) runs the same lite tests and size check on every pull request, so a
problem shows up before a release. The site keeps serving the full build.

To add both files to a release made before this (for example `v13.16`), run the workflow
"Publish VALOPRAC release" by hand from `production` with that tag. The lite copy of such an
older version takes the lite scripts and the test guards from the commit the workflow runs from,
and its notes say so.

## What is left out

Listed in `scripts/lite/heavy-assets.json`. For each one the game already has a fallback:

| Left out | Size on production | What lite shows instead |
| --- | --- | --- |
| `public/models/arsenal-hd` (HD guns, finish textures) | ~416 MB | built-in procedural guns (what Low already draws) |
| `public/models/form-study` (FORM STUDY Ash and Slate) | ~11 MB | built-in Vandal and Phantom models |
| `public/models/surfaces` (baked 1024/2048 map textures) | ~57 MB | procedural map materials (High and Ultra only used them) |
| body PNG maps (WebP copies stay) | ~6 MB | the lossless WebP copies, same pixels |
| body level 0 maps (2048 px) | ~2.9 MB | vertex colours on the closest level (High and Ultra only draw level 0) |
| `public/map-pictures` (map pictures in the menus) | ~2.9 MB | a plain striped field |
| `public/fonts` (Pretendard, Barlow Condensed) | ~3.0 MB | the system font |

Medium and Low draw the same body as the full build. The renderer, tone mapping, lighting and
every graphics preset are unchanged; only the files above are missing, and each loader treats a
missing file as "keep the built-in version".

Tests that read the left-out files skip when they are missing (`src/tests/liteAssets.ts`), so in
the full source they run as before. `src/tests/lite-assets.test.ts` checks that the files the lite
build needs are never on the remove list, and in the lite copy that the heavy files are gone.
`scripts/validate-release.mjs` counts skipped tests as passing; a failed test still fails it.

## Making a lite copy by hand

```
git archive --format=tar --prefix=lite/ HEAD | tar -x -C /tmp
node scripts/lite/strip-heavy-assets.mjs /tmp/lite      # never on your own checkout
cd /tmp/lite && pnpm install --frozen-lockfile && pnpm test
pnpm run build:cloudflare && node scripts/lite/verify-lite-size.mjs
```

When a change adds a new heavy model, add its path to `remove` in `scripts/lite/heavy-assets.json`
(and a fallback note above). The size check fails above `budgetBytes` (15 MB) so a large file
cannot slip in unnoticed; raise it when growth is wanted.

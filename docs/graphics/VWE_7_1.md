# VWE 7.1: filmic tone and arena reflections below High

Design: VWE 7 graphics plan (Claude Doc). Stage 7.1 of 6.

## Before
The UE Filmic tone curve, the arena reflection capture, sky occlusion, contact
shadows and the vignette were all switched on together, for High and Ultra
only. Medium (the default) and Low (what automatic graphics picks for
integrated GPUs) used the Neutral curve and the studio probe, so the arena
looked flat on most machines.

## After
`unrealLookFor` returns one flag per feature:

| Preset  | Filmic tone | Arena capture | Sky occlusion | Contact shadows | Vignette |
|---------|-------------|---------------|---------------|-----------------|----------|
| Minimum | no          | no            | no            | no              | no       |
| Low     | yes         | no            | no            | no              | no       |
| Medium  | yes         | 64 px         | no            | no              | no       |
| High    | yes         | 128 px        | yes           | yes             | 0.25     |
| Ultra   | yes         | 256 px        | yes           | yes             | 0.25     |

## Exposure
High, Ultra and Medium use the UE exposure of 0.85, because the arena capture
raises indirect light. Low has no capture; at 0.85 its walls and floor read
darker than before, so Low keeps exposure 1 with the filmic curve.

## Measured (headless Chromium, SwiftShader, 960x540, dynamic resolution off)
Median of 5 runs, training range, ms per frame including GPU finish:

| Preset | Before (70f103e) | After | Change |
|--------|------------------|-------|--------|
| Low    | 100.5            | 101.2 | +0.7% (within run-to-run spread of about 10%) |
| Medium | 478.0            | 502.7 | +5% (spread about 8%) |

SwiftShader shades on the CPU, so absolute numbers are far slower than any
GPU; only the relative change is meaningful.

## Cost
- Filmic tone runs in the material shaders that already run the Neutral curve,
  so it adds no pass. It is about a dozen more ALU per pixel than Neutral; at
  Low's 80% render scale on a 1080p screen that is well under 1% of an
  integrated GPU's frame time (estimate; measured in stage 7.6).
- The 64 px capture renders the arena once at load (six 64 px faces plus a
  prefilter). Per frame Medium already samples an environment map, so the
  frame cost does not change.
- Low keeps `scene.environment` null, as before.
- Minimum is unchanged.

# 12.51 — Unreal Engine 5 style lighting for High and Ultra

The browser renderer (Three.js) borrows three Unreal Engine 5 defaults on the
High and Ultra presets. Minimum, Low and Medium are unchanged. No settings
field was added, so replays and their checksums are unaffected.

| Unreal Engine 5 | VALOPRAC 12.51 (High / Ultra) | Per-frame cost |
|---|---|---|
| Filmic tonemapper (`FilmToneMap`, ACES-matched: slope 0.88, toe 0.55, shoulder 0.26, black clip 0, white clip 0.04) | Same curve in ACES AP1, as Three's `CustomToneMapping`; exposure ×0.85 keeps linear 0.1–0.5 within ±8% of the old Neutral curve | ~30 ALU in the existing output pass |
| Sky Light + Reflection Capture | Static arena rendered once into a cube map at eye height in the middle of the map, pre-filtered (PMREM): 128 px (High) / 256 px (Ultra). Replaces the generic studio probe for reflections and diffuse image light | None (one capture at map load) |
| Vignette (`ComputeVignetteMask`, cos⁴) | Same formula in the output pass, intensity 0.25 (UE default 0.4 hides peeks at the screen edge) | ~6 ALU, no extra pass |

Targets, bots, decals and shells are hidden during the capture, so only map
geometry, sky and fog are reflected.

## Brightness calibration

The studio probe the other presets were tuned with is 2.7–4.5× brighter
(mean radiance) than the captured arenas (measured on range, ascent, icebox,
bind, sunset, lotus, fd-flick). The capture is scaled per map to 70% of the
studio probe's energy (`CAPTURE_ENERGY`). Shadows get Unreal-like depth and
sky-coloured bounce, while direct sun and the hemisphere light keep enemies in
shade readable. Average frame brightness changed by −1% to −11% across the
six maps compared, almost all of it in shadowed areas.

If float read-back is unavailable, a fixed factor (2.2) is used. If the capture
itself fails, the studio probe is kept.

## Left out on purpose

These are Unreal features that hurt aim training or frame pacing: TSR/TAA
history (ghosting on moving targets), motion blur, depth of field, eye
adaptation (brightness changes while turning), film grain, chromatic
aberration and lens flares. Lumen and virtual shadow maps belong to the native
client (`docs/unreal/NATIVE_TIER_12.50.md`).

## Verification

- `src/tests/graphics-unreal-look-1251.test.ts`: preset gating, curve
  properties (0.18 → 0.18, monotonic, white clip), exposure match, shader
  install including UE's toe/shoulder blend flip, vignette patch, capture
  wiring and fallbacks.
- Before/after screenshots on Ultra (SwiftShader): range, ascent, icebox,
  bind, sunset, lotus. Draw calls and render CPU time were unchanged, and map
  construction took ~200 ms longer on the software rasterizer.

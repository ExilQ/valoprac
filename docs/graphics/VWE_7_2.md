# VWE 7.2: baked sky light on Low and Medium

Before: the baked sky light (12.52 `SkyOcclusion`: darker wall bases and inside
corners, warm light bounced off sunlit floor, weathering) ran on High and Ultra
only. Low had no sun shadows at all, so floors were evenly lit.

After:

| Preset  | Sky shade + bounce | Weathering | Soft sun shadow on floors | Fill light |
|---------|--------------------|------------|---------------------------|------------|
| Minimum | no                 | no         | no                        | yes        |
| Low     | yes (one read)     | no         | yes, baked                | folded into sky light |
| Medium  | yes                | yes        | shadow map (as before)    | yes        |
| High/Ultra | yes             | yes        | shadow map                | yes        |

## How

- `unrealLookFor('low'|'medium')` now turns `skyOcclusion` on.
- The shader work moved to the vertex stage: world normal, the texture
  coordinates under a floor and 0.3 m / 1.2 m in front of a wall are affine on
  a flat face, so they are interpolated exactly. Fragments skip the lookup where
  it changes nothing (floors above 0.8 m, walls above 3 m, ceilings).
- The noise hash is sine-free (cheaper on mobile GPUs and software rasterisers).
- Low (no shadow map) sets `VALOPRAC_BAKED_SUN` and `VALOPRAC_SKY_LITE`:
  - floors are shaded by the baked sun channel (an analytic shadow test against
    the collision boxes, blurred over 1.5 m), scaling only the sun's share of the
    direct light;
  - one texture read per floor pixel; walls read the bake per vertex
    (`VALOPRAC_SKY_VERTEX`, only when the GPU has vertex texture units);
  - no weathering noise;
  - the fill light (about 7% of the direct light on a floor) is folded into the
    hemisphere light, which pays for the lookup.

## Cost (SwiftShader, 960x540, same page, sky light toggled every frame)

| Map    | Low      | Medium |
|--------|----------|--------|
| range  | +5.0%    | about +8% |
| ascent | +3.9%    | not measured |

Medians of 5-6 runs of 160-240 frames. Before the vertex-stage move Low cost
+10% (+8% of it the texture read). SwiftShader overstates texture reads compared
with real integrated GPUs.

`graphicsBench.run({abSkyLight:true})` on `/dev/graphics-bench.html` reports
`skyLightOffMs` and `skyLightOnMs` for this comparison.

# 12.52 — More realistic lighting on High and Ultra

Builds on 12.51 (`UNREAL_LOOK_12.51.md`). Minimum, Low and Medium are
unchanged apart from the wall-base geometry fix described below. No settings
field was added.

| Real-world cue | Unreal Engine 5 feature | VALOPRAC 12.52 | Per-frame cost |
|---|---|---|---|
| Floors next to walls, wall bases and inside corners see less sky | Distance Field AO for the Sky Light | Sky visibility baked per map from the collision boxes (25 cm texels, 16 azimuths, cosine-weighted sin²(elevation) per slice). It occludes indirect diffuse and specular only | 1 texture read on static surfaces |
| Dirt collects where the sky is occluded | AO-driven grime masks in materials | Up to 20% darker albedo at wall bases and near walls, broken up by world-space noise | A few ALU |
| Sunlit ground lights the wall above it | Lumen first bounce | Analytic sun test against the same boxes, averaged over 1.5 m. Walls add ½·albedo·E·cosθ × 0.6 from the sunlit floor 1.2 m in front of them, fading out by 3 m | 1 texture read on walls |
| Walls meet the floor without a lit seam | Contact shadows | Static casters write front faces into the shadow map with a larger bias (High 2048², −0.0006/0.04; Ultra 4096², −0.0004/0.03) | None (static map) |

## Wall-base light leak

Two causes, both fixed:

1. Rounded boxes had a 3.5 cm bevel on their bottom edge too. Boxes standing on
   the floor are now extended by that radius into the 15 cm floor slab (all
   presets; render geometry only, collision unchanged).
2. With back-face shadow casting, the depth stored at a wall base is the shaded
   face flush with the floor, so floor points within one shadow texel read as
   lit. Front-face casting (High/Ultra) puts the wall thickness between caster
   and floor. At 2048² this needed a larger bias to avoid acne on sunlit walls.

## Not added, on purpose

- Distance haze: fog starts at 70 m, and clear-air haze over 30–50 m maps is
  negligible, so haze there would be fake.
- Percentage-closer soft shadows: the real sun (0.53°) gives a penumbra of
  about 4 cm at these distances, which the existing 2-texel filter already
  matches.

## Measurements (SwiftShader, Ultra)

- Draw calls and render CPU time were unchanged on ascent and icebox.
- Map preparation took 0.2–0.4 s longer (bake plus the 4096² shadow map). The
  bake takes ~0.1 s per map in Node.
- Average frame brightness fell 3–5% against 12.51, almost all of it at wall
  bases and in occluded floor areas.

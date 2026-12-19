# VWE 8: a faster Low

Asked for on 2026-12-19: make Low much cheaper and drop what it does not need.

## Where Low's time went

Low, Ascent spawn view, software renderer (SwiftShader, 960 x 540 page, 90 %
render scale), one frame forced to finish, median of 10:

| Part | Cost |
| --- | --- |
| Whole frame | 98 ms |
| Held weapon and arms (the viewmodel) | 51 ms |
| Painted sky background | 13 ms |
| Filmic tone curve (in every shader) | 7 ms |
| Baked sky light and sun | 5 ms |
| Fog | 0-5 ms |

At the same render scale Minimum took 39 ms. The world itself was not the
problem: swapping every world surface to a diffuse-only material saved nothing
measurable, because Low's world already has no reflection probe.

## What changed

- The viewmodel on Low is drawn like Minimum's: Lambert materials that keep
  their own textures, plus Minimum's hemisphere fill (`VIEWMODEL_MINIMUM_FILL`,
  fitted against Low in 13.06). Before, about 180 small parts each ran a
  physically based shader with three directional lights, a hemisphere, the
  reflection probe and, on some, a clearcoat layer.
- Low compiles a rational fit of the same filmic curve (`UE_FILMIC_FAST`,
  `ueFilmicFastGrey`) instead of the log10 and two exps per channel. It stays
  within 0.005 of the full curve after sRGB encoding (about one 8-bit step).
  Medium and up keep the full curve and their map grades.

Tried and dropped: drawing the sky last (after the world, at the far plane) so
covered pixels skip it. The software renderer shades those pixels anyway, so it
saved nothing here; on a real GPU Three's background is already cheap.

## Result

Low spawn views, base (VWE 8.1) against after, alternating pages, median of 3,
same triangles and draw calls:

| Map | Before (ms) | After (ms) | Change |
| --- | --- | --- | --- |
| Ascent | 100.7 | 66.7 | -33.8 % |
| Bind | 111.2 | 71.7 | -35.5 % |
| Haven | 109.7 | 70.4 | -35.8 % |
| Split | 114.9 | 77.3 | -32.7 % |

The world looks the same (the mean pixel difference of 3 of 255 comes from the
gun's pose); the gun's metal is a little flatter and its wood a little stronger,
as on Minimum. Pictures: `img/vwe8-low.jpg` (left before, right after).

Not measured on a real GPU.

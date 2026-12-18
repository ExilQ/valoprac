# VWE 7.5: per-map colour grading

Before: every map went through the same filmic tone curve, so a warm desert map
and a cold snow map had the same colour balance apart from their sky and sun
colours. Shade looked grey and colour looked a little flat on Medium and up.

After: Medium, High and Ultra add a small colour grade after the filmic curve,
chosen per map (`src/config/colorGrade.ts`):

- saturation (0.98 to 1.18);
- contrast around mid grey (1.03 to 1.12), done with one `pow` on luminance so
  hue is kept;
- a shadow tint and a highlight tint (usually cooler shade, warmer light),
  normalised to unit luminance so brightness stays the same.

Maps with a light mood (sunset, icebox, breeze, bind, abyss, pearl, lotus,
corrode, summit, fracture, split, haven, ascent) have their own grade. Other
maps get a warm or a cool base grade, picked by the same rule as their light.

The default "comfort" arena tone keeps 75% of the colour shift and 50% of the
extra contrast. "Vivid" gets the full grade.

| Preset  | Map grade | Why                                                   |
|---------|-----------|-------------------------------------------------------|
| Minimum | no        | uses the Neutral tone curve, unchanged                |
| Low     | no        | cost about +3.8% a frame on the bench (see below)     |
| Medium  | yes       |                                                       |
| High    | yes       |                                                       |
| Ultra   | yes       |                                                       |

Measured on the Medium shots (Ascent, Breeze, Icebox): mean brightness unchanged
(within 0.3 of 255), brightness spread up about 3%.

## How

- `installUnrealFilmic(grade)` rebuilds three's tone-mapping chunk from the stock
  chunk with the grade appended. `RangeRenderer` calls it with the map's grade
  before it compiles any program, so each renderer compiles its own map's grade.
- If two renderers are alive at once (for example a replay viewer beside the
  game), programs compiled later in the first one pick up the second one's
  grade. Both still use a valid grade; only the map tint can differ.
- A preset change mid-session takes effect on the next map load, because the
  grade is compiled into the shaders.
- `applyColorGrade` is the CPU reference used by the tests.
- Dev bench: `graphicsBench.run({grade:false})` compiles the curve without the
  map grade, for A/B timing across page loads.

## Cost (SwiftShader, Ascent spawn view, 960x540, dynamic resolution off)

Cross-page A/B, alternating grade off and on:

| Preset | Runs | Median off | Median on | Change                       |
|--------|------|------------|-----------|------------------------------|
| Low    | 8    | 79.8 ms    | 82.8 ms   | +3.8% (so Low skips it)      |
| Medium | 6    | 663 ms     | 694 ms    | median +4.6%, paired mean +0.3%, within noise |

SwiftShader runs shaders on the CPU, so this per-pixel arithmetic (one dot,
two mixes, one smoothstep, one pow) costs far more there than on a GPU. Low
leaves it out anyway to stay inside the +5% budget for the whole VWE 7 series
(7.1 +0.7%, 7.2 +4-5%, 7.3 within noise, 7.4 +0.9%, 7.5 0%).

## Not changed

- Minimum and Low look exactly as before.
- Gameplay, hit shapes and the HUD.

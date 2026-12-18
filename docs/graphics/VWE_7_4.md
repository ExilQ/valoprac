# VWE 7.4: edges and props on Low and Medium

Before: the optional architecture finishes (`artDetail: 1` pieces such as
copings, trims and wall dressing) were hidden on both Minimum and Low, and drawn
out to 65 m on Medium. Long walls between bays had no small props, so large
facades read as flat boxes.

After:

| Preset     | Optional finishes drawn within | New wall props        |
|------------|--------------------------------|-----------------------|
| Minimum    | none (unchanged)               | no                    |
| Low        | 12 m of the camera             | yes, inside 12 m only |
| Medium     | 65 m (unchanged)               | yes                   |
| High       | 85 m (unchanged)               | yes                   |
| Ultra      | 110 m (unchanged)              | yes                   |

New props on mass-face bays (`CourseKit`), all detail 1 and merged into the
existing per-32 m-cell batches:

- a steel conduit under the service band on every bay (2.6 cm proud);
- a dark junction box at each bay edge (2.8 cm proud);
- a wall lamp above the band on alternate bays wider than 2.4 m (above 2.9 m,
  so it may stick out per the CourseKit rule).

Obstacle boxes were already bevelled on every preset (`architecturalBox`), so no
change there.

## How

- `ART_DETAIL_DISTANCE` in `TacticalArchitecture.ts` holds the per-preset
  distance; `updateTacticalArchitecture` hides detail-1 batches whose bounding
  sphere centre is beyond it. Minimum is 0, which hides them all.
- The renderer passes Minimum through as `'minimum'` (it used to be mapped to
  Low, which hid the same pieces).
- Dev bench: `graphicsBench.run({abArtDetail:true})` toggles the optional
  finishes off/on every other frame and reports `artDetailOnMs` and
  `artDetailOffMs`.

## Cost (SwiftShader, Ascent spawn view, 960x540, dynamic resolution off)

Per-frame on/off A/B, three runs of 80 frames, median:

| Low distance | Frame cost | Draw calls | Triangles |
|--------------|------------|------------|-----------|
| 36 m         | +9.2%      | 55         | 71,156    |
| 20 m         | +3.2%      | 50         | 66,668    |
| 12 m (kept)  | +0.9%      | 40         | 63,180    |

Before 7.4, Low drew 35 calls and 61,904 triangles in the same view. 12 m keeps
the whole VWE 7 series near the +5% Low budget (7.1 +0.7%, 7.2 +4-5%, 7.3 within
noise).

Medium in the same view: 79 to 81 draw calls, 104,380 to 106,744 triangles
(+2%).

## Not changed

- Minimum draws exactly what it drew before.
- Collision, hit shapes and gameplay geometry: the props are render-only and
  flush (under 3 cm) below 2.9 m.

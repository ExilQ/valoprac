# VWE 7.6: sharper Low

Before: Low always drew at 80% of the screen's resolution and the image was
stretched to fit, so edges and thin lines looked soft. Browsers with GPU timer
queries could lower it further (to 48%) when the GPU fell behind; other
browsers stayed at a fixed 80%.

After: Low draws at 90%. 100% was measured too (below); eXiL chose 90% for the
lower cost. Dynamic resolution lowers it only on devices that cannot keep up:

| Browser                    | Starts at | Lowers when                                   | Lowest |
|----------------------------|-----------|-----------------------------------------------|--------|
| GPU timer queries          | 90%       | GPU time is over the display's frame budget   | 48% (same as before) |
| No timer queries           | 90%       | frames are slower than about 50 fps (60 fps budget, or the frame limit) | 80% (the old fixed scale) |
| Dynamic resolution off     | 90%       | never                                         | 90%    |

So a device that kept up at 80% but cannot at 90% drops back by itself within a
couple of seconds, and the lowest scale is never worse than before. Minimum,
Medium, High and Ultra are unchanged.

Saved profiles still on the untouched 80% Low bundle (including automatic Low
on integrated graphics) move to 90% once at start-up (`upgradeLowScale`, key
`valoprac-graphics-low-v76`). It only looks at Low, so choices on other presets
are kept. A profile whose Low settings were changed by hand keeps them.

## How

- `GRAPHICS_PRESETS.low.renderScale` is 0.9; `GRAPHICS_PRESETS_VWE75` keeps the
  old bundle so `upgradeGraphicsPreset` can recognise it.
- `GPU_RESOLUTION_FLOORS.low` is .48/.9 (lowest scale .48, as before).
- `LOW_INTERVAL_FLOOR` (.8/.9): on Low without `EXT_disjoint_timer_query_webgl2`,
  `RangeRenderer` uses Minimum's frame-interval controller (`DynamicResolution`)
  with a 60 fps budget, never below 80% scale. A change calls `resize()`, so a
  composer (Low with antialias on) follows the new ratio too; Minimum now does
  the same.
- Dev bench: `graphicsBench.run({realElapsed:true})` passes real frame
  intervals and reports `resolution`, the dynamic factor at the end.

## Cost (SwiftShader, Ascent spawn view, 960x540, dynamic resolution off)

Cross-page A/B, alternating scales:

| Low scale    | Runs | Frame time | Change |
|--------------|------|------------|--------|
| 80% (before) | 6    | 60.9 ms    |        |
| 90% (7.6)    | 4    | 71.6 ms    | +17.6% |
| 100%         | 6    | 81.9 ms    | +34.5% |

90% draws 27% more pixels than 80%. SwiftShader shades on the CPU, so its
frame time follows the pixel count closely; on a real GPU the share depends on
how much of the frame is pixel work. With dynamic resolution on (the default),
the same SwiftShader page at 100% went to 85% after 80 frames and 78% after
240 frames, and keeps lowering toward the floor while it is too slow.

This step trades frame cost for sharpness on devices that keep up. It is
outside the +5% Low budget of the other VWE 7 steps by design; dynamic
resolution is what protects slower devices.

## Not changed

- Minimum, Medium, High and Ultra.
- Gameplay, input, hit tests and replays (render scale is presentation only).

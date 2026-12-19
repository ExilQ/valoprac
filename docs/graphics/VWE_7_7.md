# VWE 7.7: measuring VWE 7 on nine maps

This step changes no game code. It compares production before VWE 7 (70f103e,
VWE 6.6) with production after VWE 7.6 (f550bbf) on nine maps: Split, Bind,
Haven, Ascent, Icebox, Breeze, Lotus, Sunset and Abyss.

Method: headless Chromium on the cloud workspace with SwiftShader (WebGL 2
drawn on the CPU), 960x540, the spawn view of each map, dynamic resolution off,
`graphicsBench.run({preset, map, frames: 40})`. Each map and preset was timed
three times per version on fresh pages, alternating the order; the tables give
medians. SwiftShader shades on the CPU, so pixel work weighs far more there than
on a GPU, and timings move by about 5 to 10% between pages.

## Pictures

- Low: `img/vwe7.7-low.jpg` (left of each pair before, right after).
- Medium: `img/vwe7.7-medium.jpg`.
- Minimum: before and after are identical, pixel for pixel, on all nine maps.

What changed on Low and Medium: filmic tone (7.1), baked sky light and soft sun
shadows (7.2), weathered materials (7.3), wall props and near finishes (7.4),
per-map colour on Medium and up (7.5), and Low at 90% scale (7.6). Medium is on
average darker than before (mean brightness about 13% lower in these views),
mostly from the filmic curve and the new shade; Low is about as bright as
before, with more contrast.

## Frame time, Low

| Map    | Before  | After   | Change | Draw calls | Triangles       |
|--------|---------|---------|--------|------------|-----------------|
| Split  | 75.3 ms | 88.2 ms | +17.1% | 41 → 47    | 68,050 → 70,302 |
| Bind   | 62.0 ms | 76.7 ms | +23.7% | 36 → 42    | 66,262 → 68,454 |
| Haven  | 60.8 ms | 79.3 ms | +30.4% | 41 → 45    | 70,028 → 71,168 |
| Ascent | 61.6 ms | 80.1 ms | +30.0% | 35 → 40    | 61,904 → 63,180 |
| Icebox | 68.3 ms | 84.9 ms | +24.3% | 41 → 47    | 66,040 → 68,044 |
| Breeze | 59.4 ms | 77.6 ms | +30.6% | 33 → 41    | 59,620 → 61,792 |
| Lotus  | 78.5 ms | 105.8 ms| +34.8% | 35 → 41    | 70,702 → 72,602 |
| Sunset | 73.4 ms | 95.0 ms | +29.4% | 45 → 51    | 70,324 → 72,236 |
| Abyss  | 76.6 ms | 89.6 ms | +17.0% | 44 → 50    | 66,792 → 68,472 |

Geometric mean: +26.2%. 7.6's 90% scale (27% more pixels than 80%) accounts
for about +18% of it on this renderer (VWE_7_6.md); the other steps together
about +7%, close to the +5% budget they were measured against one by one.

## Frame time, Minimum

| Map    | Before  | After   | Change |
|--------|---------|---------|--------|
| Split  | 28.8 ms | 29.9 ms | +3.8%  |
| Bind   | 26.3 ms | 30.0 ms | +14.1% |
| Haven  | 26.7 ms | 28.2 ms | +5.6%  |
| Ascent | 26.6 ms | 28.3 ms | +6.4%  |
| Icebox | 33.7 ms | 30.1 ms | -10.7% |
| Breeze | 28.6 ms | 29.9 ms | +4.5%  |
| Lotus  | 30.1 ms | 32.7 ms | +8.6%  |
| Sunset | 32.5 ms | 34.7 ms | +6.8%  |
| Abyss  | 33.9 ms | 30.6 ms | -9.7%  |

Geometric mean +3.0%, with maps moving both ways by up to about 14%. Draw calls,
triangles and the picture are unchanged on every map, so this is within the
noise of the bench.

## Found: Low floors can read the baked sun shadow in the wrong place

On Bind, the Low view's foreground floor is almost black, while Medium shows
the same floor in sun (`img/vwe7.7-bind-floor.jpg`, bottom row). The baked data
itself is right: the floor points in view are sunlit in the bake. The floor
reads it from the wrong place: a test pattern written into the bake shows on
that floor only far away, as streaks (top left). The floor under each map is
one slab whose top is two triangles of about 65 x 45 m. Replacing it with a
subdivided plane makes the pattern land where it should (top right).

So on this renderer the per-vertex texture coordinates are not interpolated
correctly across such large triangles seen from close by. GPUs normally
interpolate this exactly, and this could not be checked on one here. The fix
would be to draw the floor slab's top as smaller tiles (a few metres each, same
draw call). Medium reads the same bake for its sky light, so it may be affected
too, but its sun shadows come from the shadow map.

## Not changed

- No code. This PR adds this report and its pictures.

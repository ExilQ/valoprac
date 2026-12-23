# VWE 9.5: measuring VWE 9 on nine maps

This step changes no game code. It compares production after VWE 8 (cf3fce8:
VWE 8.5 plus a site verification file) with production after VWE 9.3 (24d9b55)
on the nine maps of VWE 8.5: Split, Bind, Haven, Ascent, Icebox, Breeze, Lotus,
Sunset and Abyss.

VWE 9 in short: the Vandal and Phantom drawn with about a third of their
triangles on Minimum and Low (9.2, `VWE_9_2.md`), and real normal maps on
brick, stone and raw concrete plus contact shadows on Medium (9.3,
`VWE_9_3.md`). Two planned steps were dropped: a cube-map sky (9.1; three.js
already draws the painted sky through a cube map) and light GTAO on High (9.4;
+22 to +28% on Ascent and Bind, far over the +5% step limit). High and Ultra
draw exactly as before.

Method as in VWE 8.5: headless Chromium on the cloud workspace with SwiftShader
(WebGL 2 drawn on the CPU), 960x540, the spawn view of each map, dynamic
resolution off. Minimum and Low: three runs of 30 frames per version; Medium:
two runs of 12 frames, and four runs for Breeze, Lotus, Sunset and Abyss, whose
first two runs spread most. Versions alternate on fresh pages; the tables give
medians. Timings on this machine move by about 5 to 10% between pages, so a
single map's change inside that band is noise; the means are the result.

## Frame time, Minimum

| Map | Before | After | Change | Triangles |
| --- | --- | --- | --- | --- |
| Split | 40.8 ms | 33.5 ms | -17.9% | 96,749 → 79,415 |
| Bind | 40.0 ms | 32.3 ms | -19.3% | 100,815 → 83,481 |
| Haven | 39.6 ms | 37.6 ms | -5.1% | 99,469 → 82,135 |
| Ascent | 37.1 ms | 36.2 ms | -2.4% | 94,107 → 76,773 |
| Icebox | 40.4 ms | 37.3 ms | -7.7% | 92,717 → 75,383 |
| Breeze | 41.2 ms | 37.3 ms | -9.5% | 91,389 → 74,055 |
| Lotus | 42.5 ms | 39.5 ms | -7.1% | 110,899 → 93,565 |
| Sunset | 46.3 ms | 40.5 ms | -12.5% | 98,933 → 81,599 |
| Abyss | 38.1 ms | 36.5 ms | -4.2% | 93,747 → 76,413 |

Mean change: -9.5%. Every map is faster; the held rifle and arms fall from
35,252 to 17,918 triangles.

## Frame time, Low

| Map | Before | After | Change | Triangles |
| --- | --- | --- | --- | --- |
| Split | 81.8 ms | 80.9 ms | -1.1% | 96,208 → 78,874 |
| Bind | 77.1 ms | 71.3 ms | -7.5% | 97,076 → 79,742 |
| Haven | 80.2 ms | 82.3 ms | +2.6% | 97,972 → 80,638 |
| Ascent | 79.8 ms | 68.9 ms | -13.7% | 89,632 → 72,298 |
| Icebox | 80.9 ms | 81.5 ms | +0.7% | 89,006 → 71,672 |
| Breeze | 65.0 ms | 59.1 ms | -9.1% | 87,954 → 70,620 |
| Lotus | 73.4 ms | 68.7 ms | -6.4% | 106,952 → 89,618 |
| Sunset | 90.6 ms | 82.9 ms | -8.5% | 101,154 → 83,820 |
| Abyss | 80.5 ms | 81.4 ms | +1.1% | 92,682 → 75,348 |

Mean change: -4.7%. Low is bound more by pixels than by triangles, so it gains
less than Minimum; no map is slower beyond noise.

## Frame time, Medium

| Map | Before | After | Change |
| --- | --- | --- | --- |
| Split | 763.7 ms | 795.7 ms | +4.2% |
| Bind | 733.6 ms | 701.2 ms | -4.4% |
| Haven | 723.2 ms | 682.2 ms | -5.7% |
| Ascent | 685.1 ms | 647.7 ms | -5.5% |
| Icebox | 710.3 ms | 735.7 ms | +3.6% |
| Breeze | 493.3 ms | 526.8 ms | +6.8% |
| Lotus | 602.9 ms | 615.0 ms | +2.0% |
| Sunset | 791.4 ms | 806.6 ms | +1.9% |
| Abyss | 667.6 ms | 766.7 ms | +14.8% |

Mean change: +2.0%, inside the +5% VWE 9 allowed per step. Triangles and draw
calls are unchanged. Abyss is the exception: both of its measurements came out
above the limit (+6.9% with two runs, +14.8% with four), so its walls of
stone and raw concrete likely make it pay more for the new normal maps than the
other maps. As in earlier reports, a CPU rasteriser overstates per-pixel cost,
and real-GPU cost is not measured yet.

## Summary

| Preset | Mean change | What changed |
| --- | --- | --- |
| Minimum | -9.5% | lighter rifles |
| Low | -4.7% | lighter rifles |
| Medium | +2.0% | normal maps on brick, stone and raw concrete; contact shadows |
| High, Ultra | unchanged | — |

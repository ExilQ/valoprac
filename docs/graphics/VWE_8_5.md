# VWE 8.5: measuring VWE 8 on nine maps

This step changes no game code. It compares production before VWE 8 (ece9af9,
VWE 7.8) with production after VWE 8.4 (a99f676) on nine maps: Split, Bind,
Haven, Ascent, Icebox, Breeze, Lotus, Sunset and Abyss.

VWE 8 in short: deep facades above head height (8.1), Low's viewmodel drawn
like Minimum's and a faster tone curve on Low (8 Low), relief baked into the
weathered maps and stronger normals on High/Ultra (8.2), sun against sky and
sky light by facing (8.3), and Ultra's parallax and ambient occlusion (8.4).

Method as in VWE 7.7: headless Chromium on the cloud workspace with SwiftShader
(WebGL 2 drawn on the CPU), 960x540, the spawn view of each map, dynamic
resolution off, `graphicsBench.run({preset, map, frames})`. Low and Minimum:
three runs of 30 frames per version, Medium: two runs of 12 frames, alternating
the order on fresh pages; the tables give medians. Timings on this machine
moved by about 5 to 10% between pages, and absolute times run higher than in
the VWE 7.7 report (same method, busier machine), so compare the change
columns. High and Ultra were not timed here (Ultra: VWE_8_4.md).

## Pictures

- Minimum: `img/vwe8.5-minimum.jpg` (Ascent, Bind; left before, right after).
- Low, Medium, High: `img/vwe8.5-low.jpg`, `img/vwe8.5-medium.jpg`,
  `img/vwe8.5-high.jpg` (Ascent, Bind, Haven, Lotus).

## Frame time, Low

| Map    | Before  | After   | Change | Draw calls | Triangles       |
|--------|---------|---------|--------|------------|-----------------|
| Split  | 138.9 ms | 109.0 ms | -21.5% | 47 → 47 | 71,118 → 96,208 |
| Bind   | 127.9 ms | 91.8 ms | -28.2% | 42 → 41 | 69,414 → 97,076 |
| Haven  | 129.2 ms | 81.2 ms | -37.2% | 45 → 44 | 72,080 → 97,972 |
| Ascent | 137.2 ms | 98.2 ms | -28.4% | 40 → 40 | 64,140 → 89,632 |
| Icebox | 147.6 ms | 101.9 ms | -31.0% | 47 → 47 | 68,764 → 89,006 |
| Breeze | 130.4 ms | 73.4 ms | -43.7% | 41 → 41 | 63,408 → 87,954 |
| Lotus  | 122.1 ms | 83.3 ms | -31.8% | 41 → 40 | 73,674 → 106,952 |
| Sunset | 122.0 ms | 90.2 ms | -26.1% | 51 → 51 | 73,052 → 101,154 |
| Abyss  | 124.9 ms | 90.6 ms | -27.5% | 50 → 50 | 69,288 → 92,682 |

Geometric mean: -30.9%. Low got faster overall: the viewmodel and tone curve
change (PR #88) took about a third off, more than the 8.1 facades (+20,000 to
+33,000 triangles in the same draw calls) and the 8.3 sky term add back.

## Frame time, Medium

| Map    | Before  | After   | Change | Draw calls | Triangles       |
|--------|---------|---------|--------|------------|-----------------|
| Split  | 942.5 ms | 1094.0 ms | +16.1% | 86 → 82 | 128,362 → 176,658 |
| Bind   | 914.9 ms | 1044.7 ms | +14.2% | 68 → 66 | 117,786 → 172,570 |
| Haven  | 935.5 ms | 1081.1 ms | +15.6% | 108 → 101 | 141,268 → 190,868 |
| Ascent | 778.3 ms | 907.8 ms | +16.6% | 81 → 76 | 108,664 → 158,436 |
| Icebox | 923.1 ms | 1110.2 ms | +20.3% | 85 → 81 | 131,748 → 169,880 |
| Breeze | 741.5 ms | 832.5 ms | +12.3% | 82 → 76 | 108,520 → 155,156 |
| Lotus  | 877.9 ms | 1050.6 ms | +19.7% | 85 → 79 | 131,726 → 196,446 |
| Sunset | 1137.8 ms | 1300.3 ms | +14.3% | 90 → 86 | 144,120 → 197,948 |
| Abyss  | 952.3 ms | 990.5 ms | +4.0% | 94 → 89 | 124,008 → 168,132 |

Geometric mean: +14.7%. Nearly all of it is 8.1's geometry: 38,000 to 65,000
more triangles, drawn once for the view and once more into the sun's shadow
map. Draw calls went down by 2 to 7. 8.2 and 8.3 cost nothing per pixel.

## Frame time, Minimum

| Map    | Before  | After   | Change | Draw calls | Triangles       |
|--------|---------|---------|--------|------------|-----------------|
| Split  | 47.9 ms | 52.0 ms | +8.6% | 45 → 46 | 71,371 → 96,749 |
| Bind   | 46.1 ms | 51.1 ms | +10.8% | 42 → 42 | 72,793 → 100,815 |
| Haven  | 47.4 ms | 54.9 ms | +15.8% | 45 → 45 | 73,445 → 99,469 |
| Ascent | 38.4 ms | 50.0 ms | +30.2% | 41 → 42 | 68,435 → 94,107 |
| Icebox | 48.8 ms | 51.2 ms | +4.9% | 47 → 48 | 72,331 → 92,717 |
| Breeze | 39.2 ms | 47.3 ms | +20.7% | 39 → 40 | 66,807 → 91,389 |
| Lotus  | 43.2 ms | 49.3 ms | +14.1% | 41 → 41 | 77,345 → 110,899 |
| Sunset | 47.9 ms | 48.2 ms | +0.6% | 47 → 48 | 70,579 → 98,933 |
| Abyss  | 36.4 ms | 39.1 ms | +7.4% | 48 → 49 | 70,113 → 93,747 |

Geometric mean: +12.3%, and the picture changed in 4 to 8% of the pixels on
every map (more than 8 of 255 in any channel).

## Found: Minimum is not unchanged

VWE 8's design kept Minimum as it was. The 8.1 facade pieces (window
surrounds, sills and heads, the stepped cornice, string courses and quoins) are
built into the essential architecture batch, which Minimum draws as well, so
Minimum now shows them too: 20,000 to 34,000 more triangles in the same draw
calls, and +0.6% to +30% frame time on this renderer. 8.2, 8.3 and 8.4 left
Minimum pixel-identical, as their own reports say.

Two ways on:

1. Keep it: Minimum also reads as three-dimensional. On a GPU, 30,000 extra
   triangles is small next to Minimum's pixel cost; it was not measured on one.
2. Give Minimum its flat facades back: build the deep pieces into a batch that
   Minimum hides, and the earlier flat pieces into one only Minimum draws. This
   is a second code path in the course kit, kept as small as it can be.

Decided on 2026-12-20: keep it (option 1). Minimum keeps the 8.1 facades; VWE
8's goal is now "Minimum keeps its draw calls and its flat, unlit look", not
pixel identity.

## Not changed

- No code. This PR adds this report and its pictures.

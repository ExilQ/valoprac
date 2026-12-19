# VWE 8.2: relief in the materials

Before: Low and Medium have no normal maps, so bricks, stone blocks, tiles and
concrete joints were flat pictures. High and Ultra had normal maps, but weak
ones (brick 0.28, stone 0.33, plaster 0.14).

Pictures: `img/vwe8.2.jpg` (top Ascent Medium, middle Ascent High, bottom Bind
High; left before, right after).

After:

- Low and Medium (`ProceduralSurfaces.ts`, `bakeRelief`): the weathered maps
  that VWE 7.3 gives every preset above Minimum now carry their relief in the
  colour. Each texel is lit as if from above (+v, which is up on walls) by the
  slope of the material's structure (brick and block edges, joints, tile grooves,
  chips), and hollows are darkened against their surroundings. Only the
  structure is used, not the fine grain, which turned into blotches on floors.
  The shader, the number of texture reads and the map sizes are unchanged, so the
  frame cost is too. Building the maps takes about the same time (Medium,
  Ascent: 207-223 ms before, 238-288 ms after, noisy).
- High and Ultra (`config/materials.ts`): normal strength roughly doubled on
  masonry, concrete, plaster and wood (brick 0.6, stone 0.65, raw concrete 0.55,
  plaster 0.3, painted concrete 0.22, wood 0.32). Their baked 1024/2048 maps use
  the same strength.
- Minimum is unchanged: its maps are not weathered, so nothing is baked
  (`vwe-baked-relief.test.ts`).

The software renderer used for testing draws Low walls without maps, so Low's
walls cannot be shown here; Low floors and every Medium surface can.

# VWE 8.4: Ultra depth tier

Before: Ultra was High with 2048 px baked maps, 4096 px shadows and sharper
filtering. Joints and the gaps between stone blocks were drawn by a normal map
only, so at a slant they stayed fully visible instead of sinking behind the face
in front of them, and ambient occlusion was an optional toggle, off in every
preset.

Pictures: `img/vwe8.4.jpg` (Ascent Ultra, Bind Ultra, Bind corner close up;
left before, right after). The software renderer used for testing never loads
the baked maps, so the bench loads them by hand for these shots.

After (Ultra only; Minimum, Low, Medium and High are pixel-identical on Ascent
and Bind):

- Height fields (`tools/map-textures/bake_surfaces.py`): the baked 1024/2048 px
  sets of brick, stone, raw concrete, plaster and painted concrete (25 sets with
  their tile patterns) keep their height in the normal map's alpha, losslessly,
  and the manifest marks them `height: true`. The other 120 files are
  byte-identical. Surface maps: 57 MiB before, 79 MiB after (the test budget is
  100 MiB); the Lite build still leaves them out.
- Parallax occlusion mapping (`ParallaxSurfaces.ts`): a material showing such a
  set on Ultra gets `VALOPRAC_POM` = depth / metersPerTile (brick 2.4 cm, stone
  2.8 cm, raw concrete 8 mm, plaster 5 mm, painted concrete 6 mm). The view ray
  is marched through the height field (5 to 12 steps, more at grazing angles,
  linear refinement) and colour, normal and roughness are read at the shifted
  point, so joints hide behind the faces in front of them as the view changes.
  The march fades out between 8 and 18 m. The shared chunks are patched once;
  every change is inside `#ifdef VALOPRAC_POM`, so other materials compile to the
  same code. Silhouettes, collisions and hit tests are unchanged.
- Ground-truth ambient occlusion (`config/settings.ts`): the Ultra preset turns
  it on (GTAO, half resolution). Ultra effects use a 0.9 m radius, 12 samples and
  full blend (the optional toggle on other presets keeps 0.6 m, 8 samples, 0.85).
  An Ultra profile still on the untouched earlier bundle moves once
  (`upgradeUltraDepth`); a customised one is kept.
- 512 px procedural normal maps were planned, but Ultra already swaps in the
  2048 px baked sets, so the procedural 256 px maps only show while those load.
  Left as they are.

Cost (Ultra, SwiftShader, 960x540, baked maps loaded): Ascent 2008 -> 2827 ms
per frame (+41%), Bind 2120 -> 3006 ms (+42%); nearly all of it is the parallax
march, which a CPU rasteriser runs per pixel. Ultra is the tier for strong GPUs
and has no frame target; real-GPU cost is not measured yet.

Tests: `vwe-ultra-depth.test.ts`.

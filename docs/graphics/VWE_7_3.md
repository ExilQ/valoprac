# VWE 7.3: weathered material detail on Low and Medium

Before: Low and Medium surfaces used small procedural maps (32 px on Low, 64 px
on Medium) that repeated the same clean panel across every wall and floor tile.
Real wear (stains, dirty joints, chipped edges, scuffed floors) existed only in
the baked High/Ultra texture sets.

After:

| Preset     | Map size for weathering families | Weathering | Shader / texture reads |
|------------|----------------------------------|------------|------------------------|
| Minimum    | 32 px (unchanged)                | no         | unchanged              |
| Low        | 128 px                           | yes        | unchanged              |
| Medium     | 256 px                           | yes        | unchanged              |
| High/Ultra | baked 1024/2048 sets (unchanged) | baked      | unchanged              |

Weathering families: mineral, stone, plaster, paint, brick, wood (by strength in
that order). Metal, rubber, fabric and glass keep their plain maps.

## How

- `generateSurfacePixels(id, size, channels, pattern, weathered)`: a weathered
  map spans 2x2 tiles (the texture repeat is halved to 0.5), so neighbouring
  panels no longer look identical. It adds:
  - broad stains and blots (low-frequency noise);
  - a per-tile tone and roughness offset on patterned surfaces;
  - fine speck and pores on mineral and stone;
  - dirt and chips along tile joints;
  - directional scuffs on floor patterns (not on the industrial grid).
- The plain (non-weathered) output is byte-identical to before; a test pins three
  digests computed from the previous code.
- `SurfaceMaterialLibrary` takes `detail` and `setDetail(on)`; `RangeRenderer`
  turns it on for every preset except Minimum.
- `SURFACE_DETAIL_SIZE` in `src/config/surfaceQuality.ts` holds the sizes.

## Cost (SwiftShader, 960x540, detail off/on interleaved on one page)

| Map    | Low frame cost | Medium frame cost | Texture memory |
|--------|----------------|-------------------|----------------|
| range  | +0.8% (noise)  | +1.6% (noise)     | Low 180 KB, Medium 3.4 MB |
| ascent | not measured   | not measured      | Medium 3.9 MB |

The shader and the number of texture reads do not change, so the frame cost is
within the measurement noise (about +-10% between runs on this machine).

Load time: the maps are generated on the CPU when a map loads. Low adds about
20 ms in total, Medium about 0.25 s (about 28 ms per 256 px set in Node).

`graphicsBench.run({detail:true|false})` on `/dev/graphics-bench.html` reports
`prepareMs`, `detailMs`, `textureSets` and `estimatedTextureBytes`.

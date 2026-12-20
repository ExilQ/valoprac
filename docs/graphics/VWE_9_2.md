# VWE 9.2: lighter rifles on Minimum and Low

Before: the Vandal and Phantom (eXiL's FORM STUDY rifles, Ash and Slate) drew
every triangle of their GLB on every preset: Ash 26,924, Slate 39,080. On
Minimum the held gun and arms were a quarter to half of the frame on the
software renderer, most of it these triangles.

Pictures: `img/vwe9.2.jpg` (Ascent; top Minimum, bottom Low; left before,
right after). 1.0% (Minimum) and 1.4% (Low) of the gun crop differ by more
than 16 levels.

After (Minimum and Low only; Medium, High and Ultra draw the full rifle):

- `scripts/form-study-lite.mjs` (meshoptimizer 1.3.0, a dev dependency only)
  writes `<name>.lite.bin` beside each GLB: per Body mesh, a simplified index
  buffer over the GLB's own vertices, about 35% of the triangles, error at most
  1% of the mesh size, normals weighed in. Ash 26,924 -> 9,590 triangles
  (58 KB file), Slate 39,080 -> 13,672 (82 KB). No second model, texture or
  WASM is downloaded; the site's CSP is unchanged. Rerun the script after
  changing a rifle.
- `FormStudyModels.ts` fetches the file next to the GLB and prepares a second
  set of body and magazine parts from it the same way as the full set (frame,
  mirror, magazine split). A file that does not match every mesh is ignored.
  The view keeps both sets with the same materials and `lite(on)` shows one of
  them; the fingers still close on the full model.
- `RangeRenderer.ts` turns the lite set on with the flat viewmodel (Minimum and
  Low) and off on the other presets, also for a rifle that loads later.

Cost (SwiftShader, 960x540, the same frame with the full and the lite rifle):

| Map | Minimum | Low |
| --- | --- | --- |
| Ascent | 41.1 -> 36.5 ms (-11%) | 75.7 -> 74.2 ms (-2%) |
| Bind | 41.0 -> 37.7 ms (-8%) | 75.4 -> 76.3 ms (+1%) |
| Haven | 46.3 -> 43.6 ms (-6%) | 74.7 -> 69.1 ms (-7%) |

Low is mostly bound by pixels, so the gain there is within noise. The held
weapon and arms go from 35,252 to 17,918 triangles; the arms (8,328) are
unchanged.

Tests: `vwe9-lite-rifles.test.ts`.

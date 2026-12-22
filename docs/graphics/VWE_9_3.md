# VWE 9.3: Medium depth

Before: Medium showed the relief of brick, stone and concrete only as light and
shade baked into their colour maps (VWE 8.2), the same from every angle and
under every light, and its shadows cast from back faces with a loose bias, so a
thin bright gap could show where a wall meets the floor. High had real normal
maps and contact shadows.

Pictures: `img/vwe9.3.jpg` (Ascent and Bind Medium, then a Bind wall close up;
left before, right after).

After (Medium only; Minimum, Low, High and Ultra are unchanged):

- Normal maps (`config/surfaceQuality.ts`): brick, stone and raw concrete, the
  surfaces with the deepest relief, get a 256 px normal map on Medium, the size
  Medium's weathered colour maps already use. Their colour maps then drop the
  baked relief, as on High. Plaster, paint, metal, wood and the rest keep the
  baked relief, so most Medium materials compile and draw as before.
- Contact shadows (`config/unrealLook.ts`): Medium casts shadows from front
  faces with High's tighter bias, closing the gap at wall bases. No extra pass.

Cost (Medium, SwiftShader, 960x540, median of 5 runs, 8 frames each):

| Map | Before | After | Change |
| --- | --- | --- | --- |
| Ascent | 721.6 ms | 737.9 ms | +2.3% |
| Bind | 778.8 ms | 785.1 ms | +0.8% |
| Haven | 847.4 ms | 876.3 ms | +3.4% |

Within the VWE 9 limit of +5% per step. Triangles and draw calls are the same.

Tests: `vwe9-medium-depth.test.ts` (and the Medium rows of
`graphics-unreal-look-1251.test.ts` and `surface-materials.test.ts`).

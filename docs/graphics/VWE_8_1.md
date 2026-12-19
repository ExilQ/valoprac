# VWE 8.1: deep facades

VWE 8 makes walls, structures and floors look solid instead of flat. 8.1 gives
the buildings of the nine tactical courses real depth above head height.

Before: windows, frames and bands were plates 1.2 to 3.5 cm thick on the wall,
so in any light they read as stickers. The roof edge was a 3 cm lip.

Pictures: `img/vwe8.1.jpg` (top Ascent Low, bottom Bind Medium; left before,
right after).

After (`CourseKit.ts`):

- Windows: the glass stays at the wall while a stone surround stands 14 cm out,
  a sill 20 cm with a drip under it, and a head 18 cm with a cap, so the glass
  reads as set into a deep reveal. The frame and the glazing bars stand 4-5 cm.
- Roof edges: buildings from 4.8 m already carry the course's 30 cm cornice band
  (`courseArchitecture.ts`); it gets a 14 cm bed moulding under it and a cap 38 cm
  out that overhangs it. Lower buildings get a three-step cornice of their own:
  6, 12 and 26 cm out. Faces along x run past the corner so the cornice turns it.
- The string course at 3 m stands 7 cm out with a drip; pier bands 7 cm and
  corner quoins alternate 6 and 4 cm.
- Sills, heads and cornices use `wallRelief` (`ArchitecturalBox.ts`): a slab
  with chamfered front edges, closed but for its back face, 34 triangles.

## What you see is what stops you

Collision is unchanged. A part stands out more than 2.5 cm (`PROUD`) only where
no head can reach it: its bottom is at least 2.9 m (`HEAD_REACH`) above every
surface a player can stand on within 0.6 m (the ground or the top of a solid).
Elsewhere it is drawn 2.5 cm out, as before. The VWE 7.4 wall lamp, which
stands 28 cm out, now follows the same rule. `vwe-deep-facades.test.ts` checks
all nine courses independently of the kit code.

## Cost

Same draw calls (the parts join the static batches). Spawn views: Low about
+25,000 triangles (Ascent 64,140 → 89,632, Bind 69,414 → 97,076), Medium about
+50,000 (the shadow map draws them too). Low frame time on the software renderer,
base against after, alternating pages, median of 5 runs: Ascent +7.4%. Shorter
runs ranged from +3% to +18%, so the software renderer's noise is large here. On a
real GPU the extra triangles cost far less, but this has not been measured on one.

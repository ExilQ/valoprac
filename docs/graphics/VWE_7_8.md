# VWE 7.8: the floor slab in tiles

Found in VWE 7.7 (VWE_7_7.md): on Bind, the Low floor in front of the camera
was almost black, and on both Low and Medium the floor texture there showed as
long streaks instead of stone tiles.

Before: each map's floor was one slab whose top was two triangles of about
65 x 45 m. On the software renderer used for testing, values interpolated
across those triangles near the camera (texture coordinates, and the place the
baked sky light and sun shadow are read) came out wrong.

Pictures: `img/vwe7.8-bind.jpg` (top Low, bottom Medium; left before, right after).

After: `floorSlab` builds the same slab with its top split into tiles of at most
4 m (`FLOOR_TILE`), still one mesh and one draw call. On Bind the Low floor is
lit where Medium's shadow map says it is, and both presets show the stone tiles.
The other eight maps measured in 7.7 look the same as before from their spawn
views.

The tile count along each edge is odd (`floorSegments`). With an even count a
vertex sits right under the arena capture point (the floor's centre at 1.6 m),
on the w = 0 plane of the capture's side faces; the software renderer turned
that into NaN, and the whole Medium picture went black.

## Cost

Same draw calls. Spawn views: Low +1.0 to +1.6% triangles (for example Bind
68,454 → 69,414), Medium +1.4 to +1.8% (the floor is also drawn into the shadow
map). Frame times from the same shots stayed within the bench's noise.

Minimum uses `floorSlab` too. Its simple lit materials shade per vertex, so on
Bind its floor now shows a soft darker strip along the wall bases where it was
one flat colour (Split and Ascent: no visible change). Triangles +1.3%
(Bind 71,833 → 72,793), same draw calls.

## Not changed

- Collision, hit shapes and the floor's height (the slab still spans
  -0.15 to 0 m).

The fault could only be checked on the software renderer here; GPUs normally
interpolate large triangles correctly, so on a GPU the difference may be
smaller or none.

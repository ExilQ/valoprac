# 13.51: windows, sky and scenery

Appearance only. Files: `WindowGlass.ts`, `ArenaBackdrop.ts`, `ArenaAtmosphere.ts`,
`TacticalSurface.ts`, wired in `RangeRenderer.ts` and `TacticalArchitecture.ts`.

| Before (13.49) | After |
| --- | --- |
| Windows were one flat teal plate | Interior mapping: the shader follows the view ray into a room (back wall, door or shelf, blinds, some lights on) and lays the painted sky over it by Fresnel |
| Bare sky behind every outer wall | One vertex-coloured mesh per map, shaded and hazed when built, 34 to 120 m outside the map |
| Clouds: four octaves with a wide soft edge, 1024 px | Six octaves, narrower edge; 2048 px on High and Ultra |
| Steel cover, conduits, vent slats: metalness .96, black in the shade | Coated metal to look at; the physical surface (bullets, footsteps) is unchanged |

## Rules to keep

- The scenery is added after the shadow fit, static batching and the reflection
  capture list. Adding it earlier would stretch the shadow map and change exposure.
- It is hidden while Ultra's ambient occlusion pass runs. Without that it draws black
  there: the pass needs normals and useful depth, and has neither at that distance.
- Its colours stay pale (tested) so players in front of it read by value.
- Pane coordinates are metres, with a room number packed into u. Anything that
  rewrites the UVs of a mesh with `userData.windowGlass` breaks the rooms.
- Minimum draws no scenery and keeps flat windows.

## Cost

SwiftShader, 960x540, engine-audit scene, versions alternating, median frame, ms.

| Preset | Ascent | Breeze | Range |
| --- | --- | --- | --- |
| Minimum | 18.5 → 18.2 | 14.0 → 14.1 | 12.4 → 12.4 |
| Low | 39.6 → 40.8 | 35.0 → 35.9 | 39.4 → 41.4 |
| Medium | 207.5 → 209.5 | 163.7 → 164.0 | 152.8 → 156.2 |
| High | 241.5 → 246.5 | 199.6 → 202.2 | not measured |

Ultra was checked by eye only. A physical graphics card has not been measured.
Sky painting: about 40 to 75 ms at 1024 px, 180 to 215 ms at 2048 px, once per map.

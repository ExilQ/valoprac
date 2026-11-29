# Minimum graphics preset — 12.45

Report: on an office PC at **Low**, characters and the map showed afterimages,
graphics broke up, and the frame rate stayed low. Request: a performance-only
tier that may simplify everything.

## What Low still drew

Low already disabled shadows, MSAA and post-processing, but every surface was
still a physically based `MeshStandardMaterial`: base, roughness and normal maps,
a specular lobe per light, plus the weapon's environment reflection, floor
contact discs under every target, distant architectural detail and the
multi-draw `BatchedMesh` character path.

The afterimages and break-up could not be reproduced here (no office GPU in this
environment). The usual causes on such machines are a frame rate far below the
display's refresh rate — each frame stays on screen for several refreshes and
LCD response turns motion into trails — and driver issues on old integrated GPUs
with newer WebGL paths such as multi-draw. Minimum addresses both: it removes
most per-pixel work and avoids the multi-draw path.

## Minimum

| | Low | Minimum |
|---|---|---|
| Render scale | 80 % | 67 % |
| Surfaces | PBR + 32 px maps | Lambert, flat colour, no maps |
| Environment reflection | weapon only | none |
| Shadows / MSAA / bloom / AO | off | off (not offered) |
| Floor contact discs and rings | on | off |
| Distant detail props | off | off |
| Characters | multi-draw batches when supported | instanced meshes (next session) |
| Enemy rim highlight | on | on (kept for readability) |
| Impact decals | 12 | 12 |

Software rendering (hardware acceleration off) now selects Minimum
automatically when automatic graphics is on; the benchmark measures Minimum
first and recommends it when even Low misses the display's frame budget.

Lambert stand-ins are created once per source material and restored exactly
when leaving Minimum; colour, emissive and opacity are copied every frame so hit
flashes and accents still show.

## Measurements

`dev/engine-audit.html`, Chrome + SwiftShader, 1366×768, 40 frames. Software
rendering: use the ratio only.

| Map | Low FPS | Minimum FPS | Low p99 | Minimum p99 |
|---|---|---|---|---|
| range | 29.3 | 46.1 | 51.1 ms | 35.4 ms |
| ascent | 34.1 | 60.8 | 40.4 ms | 32.3 ms |
| complex | 27.1 | 56.0 | 49.8 ms | 35.2 ms |

## Not verified

Real office integrated GPUs, and whether the afterimages had another cause (for
example a monitor overdrive setting). If they remain at Minimum, the in-game
frame display and the benchmark result are the next things to check.

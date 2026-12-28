# 13.53: hits, shots and bots

Appearance only. Nothing here is read by collision, sight, hits, the simulation or replays.

## Where things are
- `ImpactField.ts`: dust, sparks and flashes. One instanced draw; flight is computed in the shader from the birth time.
- `BulletHoles.ts`: the look of a hole per material, on the existing instanced decals (`updateSurfaceDecals`).
- `ShellCasings.ts`: casing shapes and the bounce. `droppedWeapon.ts`: a dead bot's gun falling.
- `body/bodyFade.ts`: a dead bot breaks up instead of sinking. `body/botVisor.ts`: the training bot's visor.

## Rules that are easy to break
- An effect must not hide a head. Puffs are at most 0.13 m in radius and flashes 0.11 m; both limits are applied in `add`.
- The dark middle of a hole stays about 2.5 cm in radius, the size of the old dot, so a spray reads the same.
- Bots share materials. A value per bot travels in the spare bone after the rig's bones (`BODY_BONE_COUNT`), not in a uniform.
- The visor is painted from the rest pose at the eye line (1.687 m). A new head sculpt must keep that height or change `VISOR`.
  The agent look (`botAppearance: agent`) has no visor.
- The ambient occlusion pass must skip these meshes: it would draw their quads with its own material at the map's origin.
- An enemy tracer starts at the gun of the bot that fired (`heldMuzzle.ts`), found by its id, never by the nearest muzzle;
  without one (nothing drawn yet) at the eye.
- A casing's floor is fixed when it is thrown. Using the player's height made casings follow a jump.
- Effects quality Low (presets Low and Minimum) has the new holes, but no casings, dust, sparks or flashes.
- The Minimum preset draws bots from parts, so it keeps the old face and the old way of sinking away.

## Cost
Median frame against 13.51, software renderer, 1100x620, Ascent, three bots, a hit and an enemy shot every sixth frame:
Minimum -1 to 0%, Low -1 to +2.5%, Medium 0 to +1%, High 0 to +1%. Ultra was looked at, not measured. No physical graphics card.

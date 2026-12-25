# Smoke and flash

Three trainings behind one entry in the menu under gunfight training (13.47): hold the edge of a smoke, shoot what comes out of one, or turn away
from a flash and fight. Built on the shared parts of clutch rounds (docs/CLUTCH_ROUNDS.md).

## Rules

- Ten rounds of 30 s against one or two bots, on ascent, sunset, lotus or corrode. Every bot down wins; falling or running out of time loses.
- Smoke is a ball of 3.2 m radius, its centre 1 m up. **Sight is blocked exactly when the line from eye to point touches the ball**, for the player
  and the bots alike. Bullets and sound pass through it.
- `Simulation.sight()` and `DefenderAI`'s own `sight` are the only ways to ask who sees whom: seeing, deciding to shoot, the knife's reach, the
  readouts on the screen and the replay all go through them. Only hearing asks for walls alone.
- A flash counts in full up to 50° from the view and not at all from 100° or behind a wall, evenly in between. It blinds for 1.1 s times
  the exposure and fades over 0.9 s times the exposure. The angle comes from `src/training/exercises/gaze.ts`, shared with the older flash
  exercise, whose rules and results are unchanged.
- A round has one flash, so the picture never changes more than three times a second.
- The automatic difficulty keeps one estimate for each task and number of bots (`edge1` to `flash2`).

## Lanes

`src/training/smoke/smokeLanes.ts` holds five starts for each task on each map, chosen by Claude. `smokeCheck.ts` checks them and the test runs it on
all of them: room to stand, a path for the bots, starts out of view, and how far away they come into view.

## Picture

- `SmokeMarks.ts` draws an opaque ball in one draw call, alike at every graphics level; only its colour moves.
- Within 6 cm of the ball a shell round the camera covers the whole picture. Ambient occlusion (ultra) reads that shell as a closed hole and
  painted it black, so the renderer leaves that pass out while `veiled` says so.
- The flash is drawn over the picture (`FlashOverlay.tsx`). "Dark" covers the same share for the same time as "bright". Until the player chooses,
  whoever asks the system for less motion gets the dark one. The choice is kept apart from `Settings` (`src/config/flashView.ts`).

## Analysis

Time from a bot coming into view to the next shot, bullets that struck no bot, bullets fired with no bot in view, exposure to the flash, and time from
the flash to the first shot at a bot in view. The last one includes the bot's way to the corner, so compare it with your own earlier sessions only.
Advice needs at least five finished rounds.

## Replays

The session option `smoke` (version 1) holds the task and the number of bots. **Lanes, timings, the size of the smoke and the bots' rules belong to
recorded sessions**: changing them needs a new option version. No new ruleset, input flag or replay command (next free: 2048 and 15).

Found on the way: bots number their steps only while someone listens. The game listens and the replay did not, so the replay of any training in which a
bot was heard walking failed its check (clutch rounds too). A replay of a game with a picture now listens as well. Recordings and checksums are
unchanged, so sessions saved earlier open again.

## Measurements

Edge of the smoke, drawn against calculated, in Chromium with software rendering, three scenes (ascent, lotus, corrode) at 1280×720. One pixel is 2.6 to 4 cm there:

| Level | Largest difference |
|---|---|
| Minimum | 4.0 cm |
| Low | 3.0 cm |
| Medium, high | 3.2 cm |
| Ultra | 6.4 cm |

Two bots were moved about behind the smoke, and in it with the player: not one pixel changed at any level measured (medium only from inside).
Without the smoke 742 to 93,000 pixels changed.

Scripted player `VirtualSmokePlayer` (`middle`), 80 rounds each, wins against beginner / normal / expert bots:

| | 1 bot | 2 bots |
|---|---|---|
| Edge | 84 / 86 / 79 % | 74 / 65 / 53 % |
| Exit | 99 / 93 / 90 % | 86 / 76 / 65 % |
| Flash | 88 / 74 / 81 % | 64 / 56 / 51 % |

One rate scatters by about 5 points. Not turning away from the flash costs this player 8 points (66 % instead of 74 %, normal bots). No real player has been
measured, and nobody has heard the two sounds or seen the smoke on a real graphics card yet.

# Content rounds (13.06)

Loop: improve or add one piece of training content per round (modes, one-minute tasks,
tactical routes, map courses, duel). Each round is measured in tests and checked in live play
(headed Chromium under Xvfb), gets a regression test `src/tests/<topic>-1306.test.ts`, passes
`pnpm build`, and is recorded here. HUD and menu restyling is out of scope; designs and names
stay original.

## Inventory (start of the loop)
- Modes: free range, headshot precision, braking, spray control, moving-target tracking.
- One-minute tasks (Tools): warm-up (crossing target), flash avoidance (turn away on cue).
- Tactical routes: 7 (long lane, close corner, off-angle, vertical, sequential, sniper jamb,
  ramp approach); scenario editor and personal drills.
- Maps: basic range, tactical peeking lab (8 bays), 6 focused tactical maps, 12 course maps.
- 1v1 bot duel with movement styles and four skill levels; movement tools; replays.

## C1 — One-minute exposure reaction task

Added: a third one-minute task. A still target shows at a new spot in the lane
(x −7…7 m, z −12…−23 m, at least 2.5 m from the previous spot) for an exposure window
(0.4–1.6 s, default 0.9 s) and hides unless it is eliminated. Score is eliminations; the result
shows eliminations out of appearances, mean and fastest kill time and accuracy. It runs on the
common fixed-step simulation and replay; its extra state enters the replay checksum only for this
task, so warm-up and flash replays and personal bests are unchanged (`exercises-1.0.0`).

Checked: 60 s passive run (one target at a time, still, inside the lane, hidden after the window
to the tick, every appearance moves ≥ 2.5 m); scripted 0.3 s reaction run (score equals
eliminations, mean kill time 0.3–0.4 s, all headshots, replay verifies). Live play: Tools →
Exposure reaction → start shows targets appearing and hiding at different spots. The live check
found the ready screen showing the flash briefing for the new task; fixed.

Test: `exercise-exposure-1306`.

## C2 — Moving targets that stood still

Checked: the tracking mode's movement patterns, 60 s each in the simulation (four targets):
share of time standing still, direction changes per minute, speed, lateral range.

Found: with the default horizontal strafe, targets stood still 84–90 % of the time (short strafe
95 %, stop-and-go up to 97 %) and changed direction 0–14 times a minute. A target that overshot its
strafe span while braking (about 0.3 m) turned back, and the span test (its velocity along its own
direction) was then true again, so it flipped every tick and stayed pinned just outside the span.
The same target code runs the free range's moving targets.

Fixed: from field-agent-6 (13.06, unreleased) a target outside its span turns only while it heads
away from its anchor. Replays recorded on field-agent-5 and earlier keep the old test and verify.

Result: every pattern now moves 94–100 % of the time with 58–118 direction changes a minute
(stop-and-go 5–6 % still by design, crouch 21–25 % crouched). Live play (tracking mode, four frames
0.7 s apart) shows all four targets moving.

Test: `tracking-span-return-1306` (nine patterns, and the field-agent-5 case).

## Open
- Duel movement styles are labelled with real players' names; original labels would be safer
  (owner decision).
- Tactical routes cover the peeking lab and four focused maps, not the 12 course maps.
- One-minute tasks: distance/size options; results do not appear in the statistics trends.
- Tracking patterns: 'long' and 'wide' produce identical motion (same span and timing), and
  'strafe' is nearly the same; give them distinct shapes.

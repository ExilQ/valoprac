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

## C3 — Distinct strafe shapes

Checked: the tracking mode's horizontal patterns (수평 스트레이핑 'strafe', 긴 스트레이프 'long',
와이드 스윙 'wide'), 60 s each in the simulation: mean run between turns, reach from the anchor,
turns per minute, holds.

Found: 'long' and 'wide' shared one span (3.1 m) and one timer, so they produced the same motion
to the last digit (6.2 m runs, 3.4 m reach, 61 turns a minute); 'strafe' differed only slightly
(4.3 m runs, 2.7 m reach). The menu offers three names for what plays as one pattern.

Fixed: from field-agent-6 (13.06, unreleased) a long strafe gets a 2.4–3.4 s timer, so it runs
edge to edge of its 3.1 m span without holding. A wide swing reaches 4.2 m and, on reaching
the edge, holds for 0.2–0.34 s before swinging back. 'strafe' is unchanged. The hold time is
a target field set only on field-agent-6, so it is in the checksum only for those replays.
Replays recorded on field-agent-5 and earlier keep the shared motion and verify; the golden
checksums are unchanged.

Result: strafe 4.3 m runs / 2.7 m reach / 65 turns a minute; long 6.7 m / 3.4 m / 43; wide
9.1 m / 4.7 m / 30, with a 0.16 s hold at each edge (7 % still). Live play in the tracking mode
(wide swing, six frames 0.45 s apart) shows the four targets swinging across the lane and staying
visible.

Test: `tracking-strafe-shapes-1306` (the three shapes differ; field-agent-5 keeps long = wide).
`tracking-span-return-1306` allows a wide swing 25 turns a minute (others 40), and the
locomotion test in `tactical-overhaul` allows it 5 m and counts a turn across a stop.

## C4 — One-minute task scores in the history

Checked: where finished one-minute tasks go. They are saved as free-practice sessions (mode
'free' with the task in the session options). The history screen has one trend, headshot
accuracy per mode, so the tasks' scores (eliminations, successful avoidances) had no trend at
all, and each task's headshot accuracy was mixed into the free-practice trend. Only the
personal best was kept.

Added: a "1분 과제 점수 추이" (one-minute task score trend) chart in the history, one task at a
time (warm-up, flash, exposure): the last 14 completed runs of the current task version, oldest
first, with the task's score label. Runs stopped early are left out. The mode trends now leave
the tasks out. English catalog entries for the new strings.

Result: live play: two 60 s exposure runs in the browser, then the statistics page shows both
points under 노출 반응 훈련, and an empty-state note under flash.

Test: `exercise-trend-1306` (selection and order, the free-practice trend without tasks, the
chart on the rendered history screen).

## C5 — Mixed movement segments
- Checked: mean run length per sub-pattern in the mixed tracking pattern (복합) over 60 s at 120 Hz,
  against each pattern on its own; live mixed tracking run (Xvfb, headed Chromium).
- Found: mixed used a 2.4 m span for every sub-pattern and re-rolled the sub-pattern at every turn,
  so every segment ran about 4 m (short 4.1, long 4.0, wide 4.0, reactive 4.2). On their own: short
  2.05, long 6.7, wide 9.1 m. The mix lost its variety.
- Changed (field-agent-6 only; earlier replays keep the old motion):
  - each sub-pattern uses its own span and is kept for two turns;
  - a new sub-pattern swings around where the target is, kept within a wide swing's reach (4.2 m)
    of the anchor, so a short segment stays short wherever it starts.
- Result: short 2.0, reactive 3.4, stop-go 3.7, crouch 3.8, long 5.9, wide 6.8 m; reach 4.7 m
  (the same as the wide pattern on its own).
- Test: tracking-mixed-segments-1306 (fails on the old code: short segments 4.1 m). The
  tactical-overhaul position bound for mixed now matches wide's.

## C6 — Exposure task distance bands
- Checked: where the one-minute exposure task shows its targets (60 s runs in the simulation) and how the
  score trend groups runs; live runs of the new close and long bands (Xvfb, headed Chromium).
- Found: every target showed 17–28 m away, with no way to train close or long range. The score trend
  (C4) also mixed runs with different exposure times, so scores from easier and harder settings sat
  on one line.
- Added:
  - a target distance option: close 8–15 m (narrower lane, ±4 m), standard 17–28 m (the original lane),
    long 26–32 m (the free range's limit, ±8 m);
  - the standard band is stored without a key, so earlier runs keep their options, personal bests and
    replay checks, and an explicit standard band draws the same targets;
  - the score trend follows the settings of the newest run and leaves out runs with other settings.
- Result: mean target range 11.6 m close, 22.6 m standard, 29.2 m long (one seeded 60 s run each); live runs
  showed a large near target in the close band and a small far target in the long band.
- Test: exercise-exposure-distance-1306 (fails on the old code).

## C7 — Warm-up crossing distance
- Checked: the warm-up's crossing lane in 60 s passive runs (lane z, range and widest bearing of the
  target); live runs of the close and long lanes (Xvfb, headed Chromium).
- Found: the warm-up target always crossed 20 m away.
- Added:
  - a target distance option for the warm-up: close 10 m, standard 20 m, long 30 m;
  - the crossing keeps its width and speed in metres, so the near lane sweeps a wider, faster angle and
    the far lane gives a smaller target;
  - the standard lane is stored without a key, so earlier runs, personal bests and replay checks are
    unchanged, and the score trend (C6) keeps each lane's runs apart.
- Result: every target crosses in the chosen lane (mean range under 11 m close, over 19 m standard, over
  29 m long); the close lane reaches over 1.8 times the standard lane's bearing. Live runs showed a large
  near target in the close lane and a small far one in the long lane.
- Test: exercise-warmup-distance-1306 (fails on the old code).

## C8 — One-minute task target size
- Checked: the scale of the active target in 60 s passive warm-up and exposure runs, and its height found by
  casting rays at the target (hitboxes, not only the model); live runs of a large exposure target and a
  small warm-up target (Xvfb, headed Chromium).
- Found: both tasks always used the standard size; the free range's target size setting (0.5–2×) does not
  reach them.
- Added:
  - a target size option for the warm-up and the exposure task: small 0.7×, standard 1×, large 1.4×. Body
    and hitboxes scale together;
  - the standard size is stored without a key, like the distance options, so earlier runs, personal bests
    and replay checks are unchanged, and the score trend keeps each size apart. The flash task rejects it.
- Result: every shown target has the chosen scale; the measured target height is 0.7× and 1.4× the standard
  height in both tasks.
- Test: exercise-target-size-1306 (fails on the old code).

## C9 — Tactical routes on the last two focused maps
- Checked: which focused maps the tactical routes use (long, garage, site, tower and the peeking lab;
  none on the vertical crossing or the split-level site); defender anchors and head heights on both;
  the route list, plan, start and first contact in live play (Xvfb, headed Chromium).
- Added:
  - Low room, then the upper ramp (vertical crossing): clear the floor-level rifle angle, return to the
    corridor and climb the center ramp to the 2.4 m operator angle. Advanced, two defenders.
  - Two rooms at different heights (split-level site): the floor-level angle, then the 1.2 m upper room
    up its ramp. Normal, two defenders.
  Both pass the shared route checks (no threat at spawn, one defender exposed at a time, both revealed,
  walked to the end by the movement controller, replayed through the common authority).
- Found in live play: the in-game angle summary showed the map's three angles on every focused-map
  route, though a route has one or two defenders ("3 defence angles" on the one-defender long lane).
  Fixed: a route counts its own defenders; free play keeps the map's count.
- Result: all six focused maps have a route (9 routes). Live play: both routes start in the right map,
  the plan shows the two-room path, the low defender engages first, and the summary reads 2 angles
  (long lane: 1).
- Test: tactical-route-maps-1306 (fails on the old code).

## C10 — Side cue for the flash task
- Checked: where the flash cue comes from (always 6 m straight along the current view, so every cue
  is avoided with the same turn in either direction); the setup, banner and result in live play.
  Also measured course-map routes: from the spawn, only 9 of the 13 courses have a valid two-sector
  path, 80–180 m long, and courses with raised sectors fail the wall/height checks. The course mode
  already walks every sector, so no course routes were added.
- Added: a cue direction setting (front, side). A side cue appears 60° left or right at eye height, its
  sound comes from that side, the banner names the side and the way to turn, and the turn is measured
  away from the cue, so turning towards it never counts. The front cue is stored without the new key and
  draws nothing new from the random stream, so earlier runs, records and replays are unchanged.
- Found in live play: at the lowest threshold (60°) a side cue counted as avoided with no turn. Fixed:
  a side cue needs a threshold of at least 80° (a 20° turn away); the slider and validation follow.
- Result: live play shows "Cue on the right · Turn left" and "From the cue 60°"; a turn away clears the
  cue and scores, a turn towards it does not. Seeded runs: 45° away succeeds on every cue (both sides
  appear), 110° towards fails every cue, and the side run replays through the common authority.
- Test: flash-side-cue-1306 (fails on the old code).

## C11 — Flash cues above the view and in mixed directions
- Checked: after C10 every cue still came from eye height, and one task always used one direction, so
  the turn could be planned before the cue.
- Added: two cue directions. Above: the cue appears 40° over the view (at most 85° up); looking down or
  aside counts, looking up does not. Mixed: each cue is drawn at random, front a quarter of the time,
  left or right half, above a quarter. Each direction's lowest threshold is 20° beyond where its cue starts
  (front and above 60°, side and mixed 80°); the slider follows. The front task is unchanged.
- Result: seeded runs score on every above cue with a 30° look down and none with a look up or no turn;
  mixed runs show all four placements, score on every cue turned away from and none turned towards, and
  replay through the common authority. Live play shows "Cue above · Turn down or aside", the angle
  growing from 40° as the view drops, and mixed runs alternating above, side and front cues.
- Test: flash-cue-directions-1306 (fails on the old code).

## C12 — Wide spread for the exposure task
- Checked: the bearing of every exposure target from the start view over 60 s in all three distance bands
  (40 targets each), and the angle between consecutive targets; a live wide run (Xvfb, headed Chromium).
- Found: every target stood within 23 degrees of the start view (median 8–11 degrees, mean jump 12–19,
  close/standard/long), so the task never asked for a large flick; the lane rectangles cannot reach wider
  angles inside the range's walls at their distances.
- Added:
  - a target spread option: lane (the original placement) or wide. Wide shows targets up to 60 degrees
    either side, 7–10 m from the start, each at least 30 degrees from the last (one draw for the bearing
    from the allowed stretches, one for the distance), turned to face the player as it appears;
  - the wide arc has its own distance, so it takes no distance band (validation rejects the pair and the
    setup hides the distance select); the lane is stored without a key, so earlier runs, bests, trends and
    replay checks are unchanged. Only a wide run adds its last bearing to the integrity state.
- Result: wide runs: 40 targets, largest bearing 59.4 degrees, median 30.9, mean jump 60.8. Live: targets
  appear at the screen edge and near the centre, the distance select is hidden, and the results screen
  shows 0/40 for an idle run.
- Test: exercise-exposure-spread-1306 (fails on the old code).

## C13 — Close duel room
- Checked: where every duel contact begins, with a scripted player that peeks and fires for 90 s per weapon
  (rifleA, Sheriff, operator); start visibility and the peek lines from each side (eye-to-eye rays over
  ±3 m offsets); live play of both arenas (Xvfb, headed Chromium).
- Found: the duel had one arena, and every contact began 17.6–18.6 m away (47 contacts with rifleA and the
  Sheriff, 44 with the operator), so the duel trained a single range.
- Added:
  - Close duel room (`duel-close`): the first arena's mirrored start behind a central pillar at half the
    depth, with its own cover and palette. Both sides start hidden; a 1–2 m step from either side opens
    the line;
  - an arena select in the duel setup (each arena with its fight range). The choice stays local until the
    duel starts, so other modes keep their map; the arena last played stays selected.
- Result: close-room contacts begin 9.6–10.7 m away (59 contacts, 26 rounds with rifleA); the scripted
  player wins 23 of 26 there against 27 of 28 in the first arena. Live: the select lists both arenas, the
  round starts behind cover, and on a 1.3 s peek the bot steps out about 10 m away.
- Test: duel-arenas-1306 (fails on the old code); duel-feel-1253 now expects both arenas. The Unreal map
  export was regenerated (29 maps).

## C14 — Warm-up target speed
- Checked: the warm-up crossing's top speed, time per crossing and crossings per minute over passive 60 s
  runs (seeds 1, 7, 42); the setup and a full fast run in live play (Xvfb, headed Chromium).
- Found: every crossing ran at 0.7 of the run speed (3.78 m/s top speed, 1.57 s a crossing, 29 crossings a
  minute), so the warm-up never trained a full-speed strafe or a slow, readable one.
- Added: a target speed select in the warm-up setup: slow (0.45 of the run speed, 2.4 m/s), standard and
  fast (the full 5.4 m/s run speed). Standard is stored without a key, so earlier runs keep their options,
  personal bests and replay checks; each speed has its own personal best and score trend.
- Result: slow 2.43 m/s, 2.37–2.47 s a crossing, 20–21 crossings; standard unchanged (3.78 m/s, 1.57 s,
  29); fast 5.40 m/s, 1.15–1.17 s, 36. Live: the select lists the three speeds, and a passive fast run
  ended with 36 targets passed.
- Test: exercise-warmup-pace-1306 (fails on the old code).

## C15 — Stopping crossing for the warm-up
- Checked: per crossing, the time the target stands still (speed under 0.05 m/s), where it stops and any
  reversal, over passive 60 s runs at each pace (seeds 1, 7, 42); the setup and a full run in live play
  (Xvfb, headed Chromium).
- Found: every crossing ran straight across without slowing (0 s still on every crossing), so the warm-up
  never trained the shot at a target that brakes to shoot.
- Added: a target motion select: straight (as before) or stop once. A stopping crossing brakes at a point
  drawn within 1.2 m of the lane's middle, holds 0.35–0.6 s, and runs on in the same direction (through the
  target's own hold, so it decelerates and re-accelerates with the movement model). Straight runs are stored
  without a key and draw no extra random numbers, so earlier runs, personal bests and replays are unchanged;
  the stop has its own personal best and score trend.
- Result: every crossing but the one cut by the minute's end stops once, with no reversal; still time
  0.18–0.51 s (braking is part of the hold), stop points within ±1.7 m. A minute holds 18 crossings at the
  slow pace (2.85 s each), 23–24 at standard (2.0–2.1 s) and 28–29 fast (1.6 s). Live: the select lists both
  motions, the target holds left of the middle and runs on, and a passive run ends with 23 passed.
- Test: exercise-warmup-stop-1306 (fails on the old code).

## C16 — Duel bots commit to a narrow held angle
- Checked: duel rounds, contacts and the bot's first shot over 45–60 s against a scripted player that holds
  an angle 1.6 m to one side of spawn, at the spawn and 1.6 m to the other side, reacting 0.3 s after the
  bot's head appears, at beginner and expert in both arenas; live play in the close room (Xvfb, headed Chromium).
- Found: once a bot had seen the player it crossed the sight line again and again at 1.7–3.9 m/s and never
  stopped on it. Against the narrow angle the close room ended no round in a minute at any skill (16–21
  contacts of 0.13–0.15 s, the bot never fired) and the original arena none at expert (28 contacts). A
  style whose peek is shorter than its cover distance (cover can be 2 m away) also stopped short of the
  angle it holds.
- Fixed (field-agent-7; field-agent-6 and earlier replays keep the old movement and checksum): a bot that
  lost sight of the player brakes to a stop on the line where it last saw them, once per sighting, and holds
  0.45 s beyond its stop window; a full peek runs at least 0.3 m past the held angle. The new state is unset
  on earlier versions, so their checksums are unchanged (pinned).
- Result: against the narrow angle 16–18 rounds a minute in both arenas; the expert now wins 4–9 of them
  (first shot 0.09–0.11 s after contact), the beginner 3–5. Live: holding the angle without firing, the
  bot stopped in view and won the round (health 70, 30, 0), and round 2 started.
- Test: duel-line-hold-1306 (fails on the old code).

## C17 — Flash cues from below
- Checked: where a cue 40° under the view would sit at the 6 m cue distance, from a level view and a raised
  one; 60 s runs turning up, turning down and not turning; the setup, the cue text and a full run in live
  play (Xvfb, headed Chromium).
- Found: the flash task had no cue from below. At 6 m a cue 40° under a level view sits 3.9 m below the eye,
  2.3 m under the floor.
- Added: a below direction (40° under the view, threshold at least 60°). A below cue that would sit lower than
  0.3 m over the player's feet is brought in until it does: 2.08 m away from a level view (1.64 m eye height);
  from a view raised enough it keeps the full 6 m. The mixed setting is unchanged (front, side, above), so
  earlier mixed runs and replays keep their cues.
- Result: every below cue starts 40° from the view and 0.3 m over the floor; turning up 30° scores every cue,
  turning down or not at all scores none, and the run replays. Live: the select lists "아래쪽 · 40°", cues read
  "아래쪽 신호 · 위나 옆으로 돌리세요" with 40° from the cue, and the minute completes.
- Test: flash-below-cue-1306 (fails on the old code); flash-cue-directions-1306 now accepts the direction.

## C18 — Reversing crossing for the warm-up
- Checked: crossings in 60 s runs at each pace for straight, stopping and reversing motion; where each crossing
  turns and how far it runs back; the setup and a full minute in live play (Xvfb, headed Chromium).
- Found: the warm-up target always ran one way across (straight, or with one stop since C15), so the task never
  trained a target that counter-strafes. Live play of the first build also found that the setup passed only the
  stop motion on to the run, so a newly listed motion would have been dropped silently (28 crossings, a straight run).
- Added: a reversing motion. Each crossing turns once at a drawn point within 1 m of the lane's middle, runs back
  0.6-1 m past it, turns again and runs on across. The draws happen only for reversing runs, so straight and
  stopping runs, personal bests and replays are unchanged. The setup now passes every non-straight motion.
- Result: every crossing turns back exactly twice in velocity and ends on the far side; 16 / 21 / 25 crossings a
  minute at slow / standard / fast (20 / 29 / 36 straight), each lasting 3.4 / 2.4 / 2.0 s; the run with a firing
  player replays. Live: the select lists "중간에 한 번 되돌아감 · 0.6–1m", the target visibly doubles back, and the
  minute ends with 21 crossings, matching the simulation.
- Test: exercise-warmup-reverse-1306 (fails on the old code, including the setup check).

## C19 — Duel bots clear a silent player's side
- Checked: rounds and the longest stretch without a round in 90 s duels with a scripted player who stands 0, 0.6,
  -0.8 or 1.2 m off the spawn line (off the bot's held angle) or -1.6 m (on it), in both arenas at beginner and
  expert; traces of the bot's position and peek phase; a minute standing still at the spawn in live play (Xvfb,
  headed Chromium) in both arenas.
- Found: a bot only ever peeked its own held angle. Against a player off that angle it won the first two rounds
  and then peeked an empty angle for the rest of the run: 2 rounds in 90 s, 76-85 s without a round.
- Added (field-agent-8, duels only): each full peek that finds no one reaches 0.8 m further across, up to 4 m more.
  A bot that finds the player on that far line fights round it (a narrow 0.4 m strafe, no forward push) instead of
  round its old angle; a sighting on the held angle resets the reach. A first build that also walked the bot back
  to its starting depth after a fight cost on-angle rounds (26 to 16-22 in 90 s) and was dropped. field-agent-7
  replays keep their bot behaviour and checksum.
- Result: off the held angle 3-7 rounds in 90 s with the longest gap 18-55 s (was 2 rounds, 76-85 s); on the held
  angle 26-28 rounds, the longest gap 5-10 s, as before. Live: standing still at the spawn the bot found the player
  three times in a minute in each arena.
- Test: duel-clearing-1306 (fails on the old code); version pins moved to field-agent-8.

## C20 — Chained crossing for the warm-up
- Checked: crossings, velocity turns and standing pauses (under 0.05 m/s for at least 0.12 s) in 60 s runs for every
  motion at each pace and over twelve seeds; the setup and a full minute in live play (Xvfb, headed Chromium).
- Found: each warm-up crossing changed at most once (one stop or one turn back), so the task never trained a target
  that strings changes together the way a strafing opponent does.
- Added: a chained motion. Each crossing stops once on the half it started from (0.2-1.1 m from the middle, the stop
  motion's hold), turns back on the far half (0.2-1.1 m from the middle, 0.6-1 m back), settles where the step back
  ends (0.35-0.55 s including braking) and runs on across. A first build settled for 0.2-0.4 s, which braking from the
  step back used up on some crossings (no visible pause), so the settle was lengthened. Draws happen only for chained
  runs, so the other motions, personal bests and replays are unchanged.
- Result: every chained crossing turns twice and stands still twice (stop 0.17-0.47 s, settle 0.18-0.46 s) and ends on
  the far side; 13 / 17 / 19 crossings a minute at slow / standard / fast (16 / 21 / 25 reversing), 16-17 over twelve
  seeds at standard; the run with a firing player replays. Live: the select lists "멈춤 → 되돌아감 → 잠깐 정지 연속",
  the target visibly stops, doubles back and settles, and the minute ends with 15 completed crossings.
- Test: exercise-warmup-chain-1306 (fails on the old code); exercise-warmup-reverse-1306 now lists four motions.

## C21 — Mixed crossings for the warm-up
- Checked: each crossing classified by its velocity turns and standing pauses over twelve seeds at each pace; the 60 s
  checksums of the existing motions before and after the change; the setup and a full minute in live play (Xvfb,
  headed Chromium).
- Found: a warm-up run used one motion for the whole minute, so after the first crossing the player knew what every
  target would do.
- Added: a mixed motion that draws each crossing's motion (straight, stop, turn back or chain) with equal chances. A
  crossing now starts with no pending stop or turn (a target shot early used to leave one, which only a mixed run could
  meet). The draw happens only for mixed runs; straight, stop, reverse and chain runs keep their 60 s checksums.
- Result: every mixed crossing is exactly one of the four motions; over twelve seeds 182 / 245 / 292 crossings at
  slow / standard / fast split 19-31 % to each; 15-17 / 20-23 / 24-27 crossings a minute; the run with a firing player
  replays. Live: the select lists "섞어서 · 매번 위 네 가지 중 하나" and the minute ends with 20 completed crossings.
- Test: exercise-warmup-mixed-1306 (fails on the old code; pins the other motions' checksums).

## C22 — Full-mix cue direction for the flash task
- Checked: where each cue starts relative to the view over twelve seeds, success for a player turning away from each
  cue and for one who does not turn, the 60 s checksums of the existing directions before and after the change, and the
  setup and a full minute in live play (Xvfb, headed Chromium).
- Found: the mixed setting drew front, side and above cues but never below, so practising every direction in one
  minute was not possible; below cues existed only as their own setting (C17).
- Added: a full-mix direction (전체 무작위) that draws front, left or right, above and below, a fifth each (the side
  share splits between left and right). Its threshold floor is 80°, as for side and mixed. The draw happens only for
  this setting; front, side, above, below and mixed keep their 60 s checksums.
- Result: over twelve seeds 509 cues split front 23 % / left 17 % / right 20 % / above 20 % / below 20 %; turning away
  scores every cue (41 in one run), not turning scores none, and the run replays. Live: the select lists
  "전체 무작위 · 정면·좌우·위·아래"; a minute at 80° showed 33 cues (front 10, left 6, right 4, above 7, below 6) and
  87.9 % success with scripted 50-96° turns.
- Note: side cues sit at 0° pitch, so a player still pitched far up or down from the previous cue can see one labelled
  above or below. Live play first showed this only because the harness jumped the cursor; with a level view it does not
  occur.
- Test: flash-all-cue-1306 (fails on the old code; pins the other directions' checksums); flash-cue-directions-1306
  now lists the threshold for the new direction.

## C23 — Full-mix cues from a pitched view
- Checked: each cue's start angle, label and height over the floor in full-mix runs where vertical dodges stack and
  the view stays pitched (four seeds, and views held at -89° to 120° of mouse pitch); the old and new label rules on
  pitched views; a full minute in live play (Xvfb, headed Chromium) with a script that keeps each vertical dodge.
- Found: three faults once the view is pitched, all in the full mix (C22, not yet released).
  - Side cues sat level with the horizon, 60° round the world's up axis. From a pitched view they started 64-80° away
    (an easier cue) and could be labelled above or below; C22's live run showed this at 64°.
  - A front or side cue from a view pitched down could be placed under the floor (4.3 m under it in the test run).
  - Near the 85° pitch limit an above or below cue was clamped onto the view: 0.2° away at 85°, 25° at 60°, and
    labelled a side cue. Live play showed "왼쪽 신호 · 신호에서 0°".
- Fixed (full mix only, so released settings replay as before):
  - A side cue turns about the view's own up axis and starts exactly 60° beside it at any pitch.
  - Every full-mix cue keeps the floor clearance that below cues use.
  - An above or below cue that would pass 85° comes from the other vertical side.
  - The cue label reads above, below and side in the start view's own frame for every setting. This changes only the
    label: a level side cue beside a view pitched 29° up now reads as a side cue, not "below".
- Result: every full-mix cue starts 60° beside, 40° over or under, or on the view (front), is labelled to match, and
  sits at least 0.3 m over the floor. The other directions keep their 60 s checksums. Live: 8 side cues at 60° (5
  left, 3 right), 12 vertical cues at 40°, 10 front cues, and no cue on the view.
- Test: flash-all-side-pitch-1306 (fails on the old code; without the vertical swap it fails on the clamped cue).

## C24 — Duel bots push forward when no peek can find the player
- Checked: rounds and the longest round-free gap over 120 s for a silent player standing -2 to +2 m beside the spawn
  line, in both arenas at beginner and expert skill (36 runs per body version); the bot's phase, peek reach, hold
  depth and knowledge once per second in the failing runs; live play in the close arena (Xvfb, headed Chromium) with
  a script that steps 2 m right at every round start, stands still and never shoots.
- Found: a player 1.6-2 m right of the spawn line stands behind their own starting wall. No point of the bot's peek,
  even at the widest C19 reach, can see them (0 visible frames over the whole peek range), so 5 of 36 runs went
  120 s without a round. The bot kept peeking the same row for the whole run.
- Fixed (field-agent-9; field-agent-8 replays keep the old hold):
  - After the third fruitless full peek, each further fruitless peek moves the hold one cell (2.2 m) forward, up to
    15.4 m.
  - The bot walks the push from where its peek ended (the open lane), then steps back behind cover at the new depth.
    If that step back is blocked, it hides where it stopped; if the walk forward is blocked, the hold stays there.
  - A pushed hold only ever moves forward: a bot that advanced in a fight is not pulled back to its old depth.
- Result: the 0-round runs at +2 now meet the bot (duel 1, close 3 rounds; gap about 40-60 s), and +1.6 in the
  original arena gets 2. Wider-peek cases improve (+1.2: 7 to 12-14 rounds, longest gap 52-71 s to 14-18 s). Runs
  where the player is on the held angle (-2, -1.2) are unchanged round for round. Live: 8 rounds in 150 s with the
  player behind their wall each round (2.7-27.6 s each).
- Test: duel-push-1306 (fa8 0 rounds vs fa9 at +2; +1.2 at least as many rounds; -2 identical; fa8 checksum pinned).
  The exercise checksum pins (warm-up mixed, flash full mix) now name the field-agent-8 body; their values are
  unchanged.

## C25 — Feint crossing for the warm-up (chain in the other order)
- Checked: the order of changes inside every chained crossing (6 seeds, slow, standard and fast pace); how a mixed
  run's label reads with a sixth motion; a full minute in live play (Xvfb, headed Chromium) with the new motion.
- Found: a chained crossing always stops on the near half first and turns back on the far half after it. After one
  crossing the stop gives the turn away (C21's mixed run varies the motion per crossing, not the order inside a
  chain).
- Added: a feint motion, labelled "되돌아감 → 멈춤 연속 · 연속의 반대 순서".
  - It turns back on the near half (0.6-1 m step back), turns again where the step back ends, then stops once on the
    far half for 0.35-0.6 s and runs on across.
  - Its stop waits until the turn and the step back are done, since the step back runs toward the stop's side.
  - It has its own draws and state. Chain and mixed runs keep their 60 s checksums, and the mixed draw is unchanged.
  - The mixed label now names its four motions instead of "the four above".
- Result: every feint crossing reads turn, turn, stop (more than 80 crossings). It turns on the start side and stands
  still at least 0.4 m past the turn on the other half. Chained crossings still read stop, turn, turn, stop.
  - Live: the option is listed and 17 crossings passed in the minute.
- Test: exercise-warmup-feint-1306 (validation and label; the order and halves; chain and mixed checksums pinned; its
  own personal best; replay verifies). The motion-list pin in exercise-warmup-reverse-1306 now includes the feint.

## C26 — Pillar duel hall at mid range
- Checked: the open item "close arena, beginner bot, player at -1.2 m, no kill for 120 s"; how far fights start in
  the two duel arenas; a new third arena over 90 s for beginner and expert bots at five player offsets; a minute of
  live play (Xvfb, headed Chromium) in the new arena.
- Found: the -1.2 m case is a test-harness artefact, not a bot defect. The bot sees about 11% of the player from what
  it heard and fires about one shot every 3-5 s without a hit, while from the test player's eye the bot's head, chest
  and shoulder are never visible, so the harness never fires. A real player there can step out and take the fight.
  - Fights start at about 18 m (duel) and about 10 m (close); nothing sat between them.
- Added: a third arena, "기둥 결투장" (Pillar duel hall), with starts about 13.9 m apart.
  - There is no starting wall. One central pillar hides the two starts from each other (also 0.4 and 0.8 m off the
    line), so a round opens with the choice of which side to peek; two low crates give a crouched hold.
  - The duel report labels its range "약 14m"; it stays out of the map-course lists like the other arenas.
- Result: rounds at every offset from -2 to 2 m for both bots (4-18 rounds in 90 s, longest gap at most 50 s), with
  most contacts at 12-15 m. Peeking the same side as the bot opens the line; crossed peeks stay hidden.
  - Live: the arena loads, the pillar stands between the starts and rounds ran (0:4 after 60 s standing still).
- Test: duel-pillar-hall-1306 (arena list and sanitize; start distance and hidden start; same-side and crossed peeks;
  expert rounds and contact distances at three offsets; replay verifies; the setup lists the arena and its range).

## C27 — Front-and-behind cues for the flash task
- Checked: what the flash task asks for on each cue (every direction); where a cue behind the player would start and
  how the existing scoring would treat it; 60 s runs for a player who always turns, never turns, turns toward the
  cue behind and makes the right call; the full mix's checksum before and after; a full minute in live play (Xvfb,
  headed Chromium).
- Found: every cue asked for a turn, so the task never trained the other half of the call. A flash that pops behind
  the player is already out of sight; turning toward its sound brings it into view and leaves the held angle. Under
  the existing rule a cue 180° away scores at once with no input.
- Added: a front-and-behind direction (앞뒤 판단). Each cue is drawn as a front cue (dodge, as before) or a cue level
  behind the player, half each. The cue sound plays from where the cue is.
  - A cue behind is held: it succeeds when the view stays within 30° of where it started until the deadline, and
    fails the moment it passes 30° (a small flinch still holds).
  - It reads "뒤쪽 신호 · 돌아보지 말고 버티세요", the HUD counts the turn from the start, and the replay timeline marks it
    held or turned toward.
  - Held cues stay out of the turn-timing averages, so they show reaction to front cues only.
  - The draw happens only for this setting; the other directions and the full mix keep their 60 s checksums.
- Result: over eight seeds front and behind cues each make up 40-60 % of the cues; every cue behind starts level and
  180° from the view. The right call scores every cue; turning every time scores only the front cues, never turning
  only the cues behind; turning toward a cue behind fails it at 0.25 s. The run replays.
  - Live: the select lists the setting at the 60° threshold; a minute showed 33 cues (19 front, 14 behind) and 32
    successes (97 %) with a script that dodges front cues and holds on cues behind.
- Test: flash-behind-cue-1306 (validation and label; the draw and placement; scoring, timings and timeline labels;
  replay; the full mix's checksum pinned on the old code). flash-cue-directions-1306 and flash-side-cue-1306 now use
  another invalid direction name.

## C28 — A pushing duel bot keeps moving
- Checked: rounds and the longest round-free gap over 90 s for a silent player -2 to +2 m beside the spawn line in all
  three duel arenas (beginner and expert); the push timeline at +2; the push step (2.2, 3.3, 4.4 m), the peek count
  before the first push (2.4 vs 1.6) and the hide between peeks while pushing (x2.5, x1, x0.3, x0); live play in the
  close arena (Xvfb, headed Chromium) stepping 2 m right at every round start.
- Found: after a push the bot still hid 2-3 s (the unaware x2.5 wait) behind each new cell before peeking again, so
  each 2.2 m cell cost about 6 s: first contact came at 60 s in the original arena and 42 s in the close arena.
  Bigger steps and an earlier push overshoot the player in the 18 m arena (0 rounds), so neither was kept.
  - Close arena, expert, +1.6 m: 0 rounds with and without the change. The bot finds the player and fights, but the
    scripted player never sees the head from where it stands (a harness limit, as in C26).
- Fixed: once a bot has pushed its hold, its hide between peeks uses x0.3 instead of x2.5 (field-agent-9 is
  unreleased; field-agent-8 never pushes and keeps its checksum).
- Result: first contact at +2 comes at 48-49 s (was 60) in the original arena and 34-35 s (was 42) in the close
  arena; +1.6 in the original arena 59 to 48 s. All other offsets and the mid hall at -2 to +1.2 are identical round
  for round. In the mid hall at +2 (expert) rounds stay at 8 and contacts rise from 8 to 12; the deepest push meets
  the player at 7.9 m (the hall test's lower bound is now 7.5 m) and the longest gap is 30 s instead of 23 s. Live: 9 rounds in 180 s with the player behind their wall each round (2.7-29.1 s each).
- Test: duel-push-wait-1306 (fails on the old code at 60.3 s); duel-push-1306 still passes; duel-pillar-hall-1306
  allows pushed fights down to 7.5 m.

## C29 — Fresh spots for headshot-precision targets

Checked: the headshot-precision mode (five still targets, a head hit drops one, it returns 0.55 s later), 60 s runs
on three seeds in the simulation: how far each target comes back from where it fell (bearing from the player),
the spread of bearings, and the spacing between standing targets; live play (headed Chromium under Xvfb) with real
shots fired through the app at each target's head.

Found: the mode is described as targets at random spots, but each target came back within 0.7 m (and 1.8 m in depth)
of its own fixed spot: a median 1.0-1.1 degrees from where it fell (at most 4.5), all within -16 to 14 degrees. A run
drilled five remembered spots with a small correction, not a first shot onto a new target.

Fixed: from field-agent-10 (13.11, unreleased) a fallen target comes back anywhere in the exposure task's lane
(x -7 to 7 m, 18-28 m away), at least 8 degrees from where it fell, 2.5 m and 3 degrees clear of every standing
target, 0.6 m clear of cover and with its head in view (the tall box on the right would otherwise hide a target
behind it). The best of 48 draws is taken if none clears every limit. The first five spots and field-agent-9
replays are unchanged; the duel push stays on from field-agent-9 on.

Result: every respawn moves 8-39 degrees (median 15-17), the targets cover -20 to 20 degrees, and no two stand within
1.8 m or 2.2 degrees of each other. Live: ten head kills in a run each brought the target back 9-30 degrees away,
in view, including one in front of the right-hand box.

Test: `precision-respawn-1306` (three seeds; field-agent-9 keeps the fixed spots). The version tests now expect
field-agent-10.

## C30 — A released counter-strafe tap still counts as one

Checked: the braking mode's tap drills (tapAD, tapDA) with scripted strafes in the simulation (taps of 2-24 ticks
at 120 Hz, with 0-2 neutral ticks between letting go of the run key and pressing the opposite key), and live in
headed Chromium (hold A 0.9 s, tap D for 30-120 ms, fire at a head once accurate).

Found: letting go of the opposite key before the speed fell under the accuracy threshold started a new braking
episode. That release is "keys let go at speed", so the episode restarted as 'neutral' from the tap's release.
Taps up to 10 ticks (about 85 ms), which stop the strafe no later than releasing (braking-1237), were therefore
scored as neutral stops: the drill said to press the opposite key, and the stop was timed from the tap's release
(17-83 ms instead of 92-100 ms). Live, the old code failed the 30, 50 and 70 ms taps (2 of 5 head shots counted).

Fixed (field-agent-10): only letting go of keys that pushed along the motion starts an episode. Letting go of a
key that still opposes the motion continues the current one, which stays 'opposite' with the run key's release
time. The previous keys' direction is derived from the stored key state, so the checksummed braking state has no
new field; field-agent-9 replays keep the old reading. Letting go of a reverse key held past the stop (moving the
other way) still starts a new neutral episode.

Result: every tap length scores as an opposite-key brake, timed 83-100 ms from the run key's release. Live: 5 of 5
taps (30-120 ms) counted as successful tap-brake head shots.

Test: `tap-release-braking-1306` (both drills, taps of 2-16 ticks with and without neutral ticks; field-agent-9
keeps the restart; a held reverse key still starts a new episode).

## C31 — The wide-swing and repeat-strafe drills check what they name

Checked: the braking mode's other drills in the simulation (runs of 20-120 ticks to either side, the same side
three times, then the other side) and live in headed Chromium (repeat: A, A, D; wide: a 0.2 s jiggle, a 0.7 s run).

Found: the wide swing ("와이드 스윙 → 제동 → 헤드샷") and the repeat drill ("반복 좌우 스트레이핑") ran the same
scoring as any opposite-key brake: a valid release over 2 m/s, a tap, an accurate head shot. Speed cannot tell a
wide swing apart (full run speed takes about 0.3 s), so a 0.25 s shoulder jiggle (0.66 m) passed the wide swing,
and three strafes to the same side passed the repeat drill.

Fixed (field-agent-10): the braking record keeps how far the run went, from the keys being pressed (or pressed the
other way) to the release. The wide swing counts runs of 1.5 m or more (about 0.4 s of running) and says how far to
go; the repeat drill asks for the other side than the last attempt and counts a same-side run as a wrong
direction. The run start and the last side are private fields, outside the replay checksum, so field-agent-9
replays keep the old scoring and hash as before.

Result: wide swing: runs of 4.7 m and 2.0 m count, 1.3 m, 1.1 m, 0.7 m and 0.3 m do not. Repeat: left, left,
right, right, left, right counts 1, 0, 1, 0, 1, 1. Live: the repeat drill turned down the second A strafe ("이번에는
반대쪽으로 이동한 뒤 제동하세요") and the wide swing the 0.44 m jiggle; the 3.1 m runs counted.

Test: `braking-drills-1306` (both drills; field-agent-9 still counts every brake).

## C32 — Exposure task between two doors of a focused map
- Checked: from each focused map's spawn, the three held angles (0 of 18 in sight); from the middle door, what a
  standing target's head and chest can be seen on (a 0.5 m floor grid in all three rooms); the same from the back of
  the corridor halfway between the first two doors (z 4-6.5); live play (Xvfb, headed Chromium) on Vertical crossing
  and Garage entry, with a script that waits for each target, takes a screenshot before turning, aims and fires.
- Found: every one-minute task ran on the free range. From the middle door the middle room is open over +-13 degrees,
  but the side rooms show only through their doors at 59-66 degrees: live, those targets were off screen (a 103-degree
  view ends at 51.5), so they could not be reacted to. The map's angle-clearing status panel also showed during the
  run.
- Added (exposure task, new `map` option; range runs keep their options, bests and replay checks):
  - a place select on the setup screen: the free range or one of the six focused maps. A map run starts at the back of
    the corridor halfway between the first two doors, looking at the wall between them, where both doors lie 27-44
    degrees to either side;
  - each target shows behind the left or right door at random (one draw for the door, one for the spot), on a floor
    point where its head and chest can be seen and it stands clear of walls, cover, steps and ramps;
  - the map's own bots, angle training, tactical exposure deaths, retry and status panel stay off; replays record the
    map. A map run takes neither the distance band nor the wide arc (validation rejects the pairs; the setup hides
    them), and adds no state to the replay checksum.
- Result: 43-73 spots per door per map; every one within 44 degrees of the start view; 8-18 m. A 60 s run shows 62
  targets on every map (28 left, 34 right); a 0.3 s scripted reaction kills 60, all headshots, and the replay
  verifies. Live: both doors are on screen from the start, each target is visible before turning (including one on a
  raised landing), 16 of 16 aimed shots killed, no angle panel; an idle run ends on 0 of 40.
- Test: exposure-doors-1306 (fails on the old code).

## C33 — Exposure task between the right two doors
- Checked: first, a warm-up crossing behind the doors (a 6.1 m crossing lane along the room behind each door, the part
  seen from the C32 stand at head and chest height, 0.1 m steps): the doors are seen at 27-44 degrees, so the part of a
  room in sight is a slanted wedge, and a lane across it only fits 1-2.5 m behind the door (2.2-2.5 m in sight); deeper
  lanes end at the room's side wall in plain view, and tower has no lane at all (ramps and steps behind both doors). Not
  added. Then, from the back of the corridor halfway between the second and third doors, the same spot search as C32
  for all three rooms, and live play (Xvfb, headed Chromium) on Tower entry and Two-storey site with the C32 script.
- Found: a map run only stood between the first two doors, where the third room shows a sliver 61-69 degrees aside
  (4-6 spots, outside the 103-degree view), so it never took a target: the raised third rooms of tower (2.4 m) and
  multi (1.2 m) and mid's level third room were never trained.
- Added (exposure task, new `doors` option, only with a map): the place select lists each focused map twice, between
  its left two doors (C32, stored without the key, so those runs keep their options, bests and replay checks) and
  between its right two doors. The right pair stands at 1.5 room widths with rooms two and three as the left and right
  entries; the rest is as C32 (one draw for the door, one for the spot, no new replay state).
- Result: 43-73 spots per door per map, 27-44 degrees from the start view, 7.7-18.2 m; raised spots on the third room's
  landing: tower 11, multi 14 (mid's middle room 11 on the left). A 60 s run shows 62 targets on every map (28 left, 34
  right, none in room one); a 0.3 s scripted reaction kills 60, all headshots, and the replay verifies. Live: 16 of 16
  shots killed with a headshot on the two maps (four in room two and four in room three on each), each target in view
  before turning, including the raised landings.
- Test: `exposure-right-doors-1306` (validation; start and spots for all six maps; a scripted run per map with its
  replay; fails on the old code).

## Release 13.11
- Collected C29-C33 with audit rounds M50-M55 into patch 13.11 ("Door entries and cleaner hands"): exposure task on
  the focused maps (left or right door pair), fresh spots for precision targets, the released counter-strafe tap, and
  the wide-swing and repeat-strafe checks. Earlier runs, bests and replays keep their checksums.

## C34 — Spray analysis reads each burst on its own
- Checked: the spray-control mode's analysis (wall spread, repeat-burst consistency, the numbered impact plot and the
  mouse compensation chart) in the simulation: rifleA, rifleB and Sheriff, bursts of 5, 10 and 20 shots at the wall
  centre, and seven-shot bursts alternating between the wall and the fixed target's chest; the recorded recoil of each
  shot against the ideal path; live play (Xvfb, headed Chromium): six 0.6 s bursts with and without pulling down,
  the result page's spray card with the pattern-based path on.
- Found:
  - bursts were split on wall impacts only, so a burst whose first shot hit the target folded its wall tail into the
    burst before it (or opened a burst on its fourth shot): three wall bursts read 0.280 m of repeat-burst error
    instead of their own 0.185 m;
  - impacts were numbered by magazine round, so the second shot of the third burst read "14" and numbers repeated
    after a reload;
  - the compensation chart joined the session's first 30 shots into one line, drawing a jump back to zero between
    bursts, and showed the first bursts while the impact plot showed the latest;
  - the pattern-based path added each shot's own kick: it sat one kick ahead (0.2 degrees off on the first shot,
    where the player's compensation is always zero), because a shot flies before its own kick.
- Fixed (analysis only; no simulation, replay or checksum change): bursts are split on every shot and a burst counts
  only if it starts on the wall, with each shot compared at its place in the burst; impacts are numbered within
  their burst; the chart draws the latest four bursts as separate paths; the ideal path undoes the kicks before each
  shot, with each kick's side read from the next shot.
- Result: the alternating run reads the wall bursts' own error; with no randomness the ideal path matches the
  recorded recoil to 1e-6 degrees. Live: impacts are numbered 1-9 within each burst, every path starts at the
  origin, and pulling down cut the vertical spread from 4.2 m to 1.7 m on the same card.
- Test: `spray-bursts-1306` (fails on the old code: burst split, path count and start, impact numbers).

## C35 — Direction-change reactions time the head regained
- Checked: the tracking mode's direction-change reactions (the "방향 전환 반응 분포" card and the "가장 빠른 머리 재획득"
  highlight) with a scripted crosshair on the first target's head as it was 0, 25, 50, 75 and 100 ms earlier, 60 s on
  the strafe, random, short and reactive patterns; live play (Xvfb, headed Chromium) in the tracking mode with the
  crosshair driven onto the head every tick and 30 ms late, on the old and new code.
- Found: the card says it times how long the player takes to aim at the head again after a change, but a head still
  under the crosshair at the change was recorded on the next tick as a 0-8 ms reaction. A perfect tracker logged every
  change at 0 ms; 25 ms behind, 10-21 of 65-81 changes read 0 ms, and a crosshair that slid off just after the change
  was never timed (that change was already recorded). The fastest-reacquisition highlight then showed 0 ms. Live, the
  old code logged 10 of 14 reactions at 0 ms with the crosshair 30 ms late.
- Fixed (field-agent-11, unreleased): a change is timed once the crosshair has left that head after the change and
  comes back (or a shot hits the target then); a head held through the change is no reaction. An appearing target
  still counts from its appearance. field-agent-10 replays keep the old timing and checksums (the new per-target flag
  is set only in field-agent-11); the precision respawn, tap release and braking drills carry on from field-agent-10.
- Result: a perfect tracker logs no reactions and no highlight; 25 ms behind, no reaction reads 0 ms and the median is
  25-33 ms; 100 ms behind, the timings are identical to before. Live: 14-15 reactions per 15 s at 8-292 ms, none at
  0 ms, on the card's distribution.
- Test: `tracking-reacquire-1306` (three patterns held through, two patterns 25 ms behind, the late crosshair
  unchanged, the version; fails on the old code). The version tests now expect field-agent-11; the body hash test
  counts the field-agent-11 body (the same as field-agent-10).

## C36 — The key-release drill names the brake it counted
- Checked:
  - the tracking mode's accuracy and RMS error with the crosshair on the head 0-100 ms late and 0.3-2 degrees off
    (four movement patterns, 60 s each): 100 % and 0.09-0.10 degrees on time, falling steadily with lag and offset
    (25 ms: 23-39 %, 0.51-0.54 degrees). No defect;
  - the braking mode's drills with key-release and tap brakes (40-tick runs to alternating sides, a shot once nearly
    still, crosshair on the nearest head), in the simulation and live (Xvfb, headed Chromium, the release and the
    left-tap drill, six attempts each).
- Found: the drills score as named (the moving-target drill, in the tap-braking set, counts tap brakes only), but a
  counted key-release brake read "톡브레이킹 헤드샷 성공", the tap-brake line every drill shows, in the drill box and
  its English text. The release drill counts a brake only when no key is tapped.
- Fixed (field-agent-11, unreleased): the release drill's success line is "키 해제 제동 헤드샷 성공" ("Release-braking
  headshot successful"). The line is part of the replay checksum, so field-agent-10 runs keep the old line. Counts
  are unchanged.
- Result: simulation: release brakes in the release drill read the new line (counts identical to field-agent-10);
  the left-tap and moving-target drills keep the tap line; a tap in the release drill is still turned down. Live:
  6 of 6 release brakes counted with the new line; the left-tap drill showed the tap line.
- Test: braking-release-wording-1306 (the version gate, both lines, the tap drills, the English entry).

## C37 — The one-minute task trend keeps one weapon
- Checked:
  - which runs the history's one-minute task score trend joins (C4): the newest run's task settings, any weapon;
  - the warm-up and exposure scores per weapon with one scripted aim (head after 0.3 s, one shot per target,
    60 s each, free range): exposure 58 Vandal, 47 Sheriff, 43 Classic, 52 Spectre, 25 Odin, 9 Judge, none with the
    unscoped Operator; warm-up 69, 51, 52, 68, 38, 15 and none. The flash task's score (avoided cues) takes no shot;
  - live (Xvfb, headed Chromium): three exposure runs, Vandal then Sheriff twice, then the statistics page.
- Found: the trend mixed weapons, so a weapon change drew a rise or a fall the player did not make (Vandal 58 then
  Sheriff 46 and 45 read as a 13-kill drop). The personal best is already kept per weapon.
- Fixed: the warm-up and exposure trends keep the newest run's weapon as well as its settings, and the chart's
  footer names that weapon. The flash trend still joins every weapon.
- Result: live, the exposure trend shows the two Sheriff runs (46, 45) under "최근 2회 · 제거 · 셰리프"; the Vandal
  run is left out. Saved sessions and replays are unchanged.
- Test: exercise-trend-weapon-1306 (the weapon filter, the flash trend across weapons, the footer; fails on the old
  code).

## C38 — The duel analysis compares like with like, in both languages
- Checked:
  - the 1:1 duel analysis (traits, strengths, problems and plan) with scripted records: six rounds with one peek and
    five holds, two peeks and four holds, a clean seven-round record and a two-round record;
  - the English interface: the report and the duel HUD rendered with the English catalog, listing the text that kept
    Korean;
  - live (Xvfb, headed Chromium, English interface): a duel on the 18 m arena, the HUD between rounds and the report.
- Found:
  - the peek/hold comparison needed only one fight on a side: one lost peek against five holds (three won) read as
    "you often lose when you peek first", 0 % against 60 %. The follow-up problem had the same gap (one round shot
    first and lost read as "you lose after shooting first");
  - the analysis was written in Korean only, and the English interface translated it fragment by fragment into
    mixed text ("기Legs는 수비형", "긴 speaker 후반 탄", "3 no. 죽었습니다"). The headline (wins, losses, win rate), the
    provisional note, the HUD's between-round line and its label stayed Korean.
- Fixed:
  - each side of the peek/hold comparison and the rounds shot first need at least two fights (DUEL_MIN_GROUP); the
    evidence shows both counts. Thresholds and weights are unchanged;
  - the analysis takes the interface language and writes every trait, title, evidence line, advice and drill label in
    Korean or English; the report headline, the provisional note and the HUD lines are written per language.
- Result: the single-peek record no longer reports a peek problem; two lost peeks against four holds still do, with
  "(2회)" and "(4회)". In English the report and HUD leave no Korean (missing-translation list empty); live, the HUD
  read "Round 2" and the report "0 W 2 L · 0% win rate" with English insights. The Korean report is unchanged apart
  from the counts.
- Test: duel-analysis-english-1306 (group sizes, the follow-up count, the Korean default, the English report and HUD;
  three of four cases fail on the old code).

## C39 — The one-minute tasks read in English
- Checked:
  - live (Xvfb, headed Chromium, English interface): the warm-up, flash and exposure tasks and a tactical route,
    each played and ended, with the page's list of text the English catalog could not translate; then the exposure
    spot list and a flash run with side cues;
  - every Korean string literal added to the interface, training and map code since 13.05 (329), translated with the
    English catalog; the patch-note history and the duel text (C38) left aside.
- Found:
  - the exposure task's map spots (C32, C33) stayed Korean: all twelve "<map> · 왼쪽/오른쪽 두 문 사이", "사격장", the
    spot label, and the description, which C32 extended past the catalogued sentence;
  - the flash HUD for side, above and below cues read "From the cue 42° · 남은 0.40 s": the angle sits after its phrase
    in Korean, so piece-by-piece translation mixed the line;
  - the braking drill's prompts were garbled ("반대쪽으Seek to한 뒤 제동하세요", "1.5m 이상 넓게 Move한 뒤"), and the map
    signs, the floor plan's loading label, three exposure option errors and the spray plot's note were untranslated.
- Fixed: the flash HUD line is written per language ("42° from the cue · 0.40 s left"); 17 catalog entries cover the
  rest. The Korean text is unchanged.
- Result: live, the spot list reads "Long Corridor · between the right doors" and so on, side cues show "60° from the
  cue · 0.79 s left", and the missing-translation list stays empty through the runs.
- Test: exercise-english-1306 (setups, flash HUD and floor plan rendered in English, drill prompts, signs and option
  errors; two of three cases fail on the old code).

## C40 — A duel bot remembers that it had to push
- Checked:
  - live (Xvfb, headed Chromium, English interface): every training-tool tab and the main pages with the list of
    untranslated text, which stayed empty (nothing to fix after C38 and C39);
  - rounds in 90 s for a silent player standing -2 to +2 m from the spawn in all three duel arenas (beginner and
    expert), and the bot's peek width and push depth through each life; live duels in the 18 m arena (110 and 150 s)
    stepping 2 m right at every round start and firing only with the bot's head in sight.
- Found:
  - every new life widened the bot's peeks from the style's own reach again (four peeks, ~24 s) before the first
    push, so each round against a player behind their wall cost ~48 s in the 18 m arena: one round in 90 s;
  - in a later life the bot walked back to its first cover after each push and walked the next push from the same
    lane, into the same wall at 5.9 m, every cycle: the round never ended.
- Fixed (field-agent-11, unreleased): a bot that has had to push in this duel starts every later life at full peek
  width, so its first fruitless peek already moves the hold; a push walk that runs into a wall hides where it stopped,
  and the next peek starts from that lane. Field-agent-10 and earlier replays keep their pace and checksums.
- Result: +2 m in the 18 m arena: 2 rounds in 90 s (first at 43.6 s, then 24.5 s later) instead of one at 49.0 s;
  +1.6 m 1 to 3 rounds; the close arena +2 m 3 to 5; the pillar hall 4-8 to 7-12 at every offset. Offsets the bot
  sees from its hold (-2 m, +1.2 m in the 18 m arena) are identical round for round. Live: after the first push
  (43 s) the next rounds came 22, 14 and 30 s apart.
- Test: duel-push-memory-1306 (second round within 30 s, the second life starts at full width, more rounds in the
  close arena, field-agent-10 unchanged; the first two cases fail on the old code).

## Release 13.12
- Collected C34-C40 with audit rounds M56-M63 into patch 13.12 ("Duel pursuit and truer hands"): the duel bot's push
  memory, comparable duel and spray evidence, reaction timing from the head regained, the English one-minute tasks, and
  the grip, trigger, knife, thumb, hip-bore and third-person Sheriff fixes. Earlier runs, bests and replays keep their
  checksums.

## C42 — Tactical routes for the crouch and crossfire bays
- Checked: which of the research lab's eight bays have a tactical route (B, F and G only), and for each unused bay
  where a route through it first shows its defender, standing (eye 1.64 m) and crouched (1.12 m), with the route
  validator's exposure, spawn and simultaneous-threat checks. Live play (Xvfb, headed Chromium, English): the route
  list, both new routes started, crouch-walking bay D and the HUD line on bay H.
- Found:
  - bay D's pier is 1.35 m tall: standing, its defender sees the player in the doorway (sample 9 of 289); crouched,
    only at the pier's end (sample 172). A route there trains entering crouched, which no route did;
  - bay E's route would first show its defender at the same point as the sniper-jamb route (sample 160 of 289) and
    added nothing new; bays A and C repeat B's layout with a different pier;
  - bay H's floor and 1.2 m defenders are seen together, so the validator refuses it as a sequential route; routes
    had no way to start under the crossfire rule;
  - the research routes' facing was set to 0 only for bay B and to 180 degrees otherwise, so a bay on the -z side
    (D) would start facing away from its door.
- Added: "Crouched peek over low cover" (bay D) and "Floor and raised crossfire" (bay H, the first route that starts
  under the crossfire rule); a route can now carry its exposure rule, and research routes face into their bay from
  the entry side (B and F unchanged). The in-game angle line reads "crossfire, cut off one line at a time" for a
  crossfire scenario instead of "clear them in sequence". English titles, objectives and the HUD line are in the
  catalogue. Live: crouched, the bay D defender did not fire until the player passed the pier's end; standing in the
  doorway it is in view.
- Test: research-bay-routes-1306 (bay D seen standing within 20 samples and crouched only after 150; bay H under
  crossfire with two simultaneous threats and refused as sequential; every research route faces into its bay; earlier
  routes stay sequential). scenario-geometry now allows a crossfire route its own number of simultaneous threats.
  The release checks now expect 11 routes (22 recorded route replays, all passing with one hit each).

## C43 — A jump-scout route for bay E
- Checked: a sight grid of bay E (0.5 m cells, standing eye 1.64 m and a jump's top at 2.8 m, the VALORANT jump of
  1.16 m) against its operator; the route validator; live play (Xvfb, headed Chromium, English) standing and
  mid-jump at the end of the lane.
- Found: the bay's 1.95 m box shades a lane 2-3 m wide from the pier's end back to the door. Standing anywhere in it
  the player is hidden; at a jump's top the operator shows over the box. C42 left bay E out because a route around the
  pier repeated the sniper-jamb route; this lane is the approach that bay was built for, and no route used it.
- Added: "Jump scout behind the box" (bay E): through the door, down the lane behind the box, then out past its side.
  The validator sees the operator only on that last swing (sample 250 of 259). Live: standing at the lane's end the
  view is the box; 230 ms into a jump (1.02 m up) the operator is in view and the HUD logs a 0.29 s peek, with no
  hit taken. English title and objective are in the catalogue; the release checks expect 12 routes (24 replays).
- Test: research-bay-routes-1306 (the lane hides a standing player all the way, the jump's top shows the operator,
  the swing out comes in the last tenth of the route).

## C44 — The wallbang range, and counts glued to the next word in English
- Checked: the wallbang range's three samples (wood 16 cm, steel plate 16 cm, reinforced 28 cm) for all 20 guns
  from behind each sample (0-1.8 m off its centre, 9-10 m to the defender) and from the doorway; a live run (Xvfb,
  headed Chromium, English) that peeks each defender from the side, steps back behind the sample and fires through it.
- Found: the range works as labelled. Every gun passes wood and plate and stops on the reinforced wall; a stronger
  penetration class keeps more damage (a Vandal head through wood 144, through plate 103; an Operator 238 and 197;
  a Classic 63 and 29), and the readout names the material, the 0.16 / 0.28 m path and the damage. Behind a
  sample the shot meets it at under 10 degrees, so the angle barely changes the path (a low-class weapon would stop on
  the plate past about 10 degrees).
  - The live run showed "3defensive angles · use cover to clear them in sequence" in the angle panel. The number
    spacing for English kept D and x glued for units ("3D", "2x") and so glued every count in front of a word that
    starts with D: the panel line of every tactical map and route, the crossfire line (C42), the death replay's
    "3defensive angle" and "2defender's actual ballistic hit", and about 130 other phrases after a number.
- Fixed: D and x stay glued only as a unit; a word that starts with them is spaced ("3 defensive angles", "3 DPI").
  "2x", "1.25x Sensitivity" and "3D" read as before. Korean is unchanged.
- Test: number-word-spacing-1306 (the panel lines, the death replay labels, the panel line as rendered from a number
  and a text child, units kept glued, and no catalogue phrase glued to a count; three of its four checks fail on the
  old code).

## C45 — A shuffled warm-up that includes the feint
- Checked: each mixed warm-up crossing classified by its velocity turns and standing pauses (8 seeds at slow,
  standard and fast pace, 478 crossings); the same for the new setting and the mixed run's 60 s checksum before and
  after; a full minute in live play (Xvfb, headed Chromium, English) with the new setting.
- Found: the mixed run draws straight, stop, turn back or chain, never the feint (C25). In 478 mixed crossings no target
  that turned back stopped after it, and every stop came before any turn. So once a mixed target turned, the player
  knew it would run on; the open item from C25.
- Added: a shuffled motion ("Shuffled · one of all five each time, the reverse-order chain included") that draws each
  crossing from all five motions with equal chances. The mixed run keeps its draw and checksum (it was released), and
  the shuffled run has its own personal best and replays.
- Result: over 8 seeds and three paces the shuffled run's 473 crossings split 27 % straight, 16 % stop, 17 % turn
  back, 22 % chain and 18 % feint; the mixed run is unchanged crossing for crossing. Live: the select lists it after the mixed run; the minute ran 22
  crossings (6 straight, 6 stop, 5 turn back, 1 chain, 4 feint).
- Test: exercise-warmup-shuffle-1306 (validation and label; all five motions drawn while the mixed run never turns
  before a stop; the mixed checksum pinned and a separate personal best; replay verifies). The motion-list pin in
  exercise-warmup-reverse-1306 now includes it.

## C46 — Labelled counts read "22 items" in English
- Checked: every interface line that puts a Korean counter (개) after a number, rendered in English with a sample count
  (28 forms across results, the scenario editor, routes, spray analysis and diagnostics); the warm-up result line in
  live play (Xvfb, headed Chromium, English, one straight run).
- Found: a label, then a count, then the counter read as "noun 22 items": "escaped targets 22 items" on the warm-up
  result, "Wall impacts 18 items" on spray analysis, "Route samples 240 items" and "Maximum simultaneous threats 4
  items" in the scenario editor, and "defensive angles 3 items" on the route list. A count with nothing in front
  ("7 items") and counted phrases ("3 defensive angles", "25 targets/min") were right.
- Fixed: the translation drops a bare counter when a label and its number stand in front of it; a count with no label
  keeps "items".
- Result: the eight labelled lines read "escaped targets 22", "Wall impacts 18" and so on; the other 20 forms are
  unchanged. Live: the result line reads "Fire 0 shots · accuracy 0.0% · escaped targets 28".
- Test: counter-after-label-1306 (the warm-up line as rendered from its JSX children, four other labelled counts, and
  unlabelled and counted phrases kept); two of its three cases fail on the old code.

## C47 — Flash cues from all around
- Checked: which calls each flash setting asks for; where each cue of a new all-around setting starts (8 seeds, half
  with the view brought back level between cues and half with dodges left stacked) and how it scores a player who
  makes the right call, one who dodges every cue and one who never turns; the full mix's and the front-and-behind
  setting's 60 s checksums before and after; a full minute in live play (Xvfb, headed Chromium, English).
- Found: the full mix (front, sides, above, below) never drew a cue behind, and the front-and-behind setting only a
  front cue or one behind (C27), so no setting asked for both calls in one run: dodge a cue you can see, hold on one
  you cannot.
- Added: an all-around direction (전방위, "All around"). Each cue is front, left, right, above, below or behind, a
  sixth each, at the full mix's 80° threshold. Visible cues are placed as in the full mix (sides about the view's own
  up axis, the 85° flip, over the floor); a cue behind starts straight behind the view (180°), so it reads as behind
  however far a dodge left the view pitched, and is held as in C27.
- Result: over 285 cues the run drew 17 % front, 34 % left or right, 15 % behind and 34 % above or below (the stacked
  runs flip some above cues below near the pitch limit). Every cue behind starts 180° from the view, 21 of them from a
  view pitched past 20°, and every cue starts over the floor. The right call scores every cue; dodging every cue
  fails only the cues behind; never turning scores only them. The run replays. The full mix and the front-and-behind
  setting keep their checksums. Live: the select lists it last; the minute ran 39 cues (5 front, 13 side, 7 above,
  6 below, 8 behind) and a script that dodges visible cues and holds on cues behind scored all 39.
- Test: flash-around-cue-1306 (validation and label; the six directions, the cue behind at 180° from pitched views and
  every cue over the floor; scoring for the three players and replay; both earlier checksums pinned).
  flash-cue-directions-1306 and flash-side-cue-1306 now use another invalid direction name and list the new threshold.

## C48 — Count lines translated piece by piece in English
- Checked: result and readout lines that build a sentence around several counts, rendered in English through the real
  translation path (warm-up results, scenario editor, footstep and shot-timeline panels, buy-menu alternate-fire
  labels); the warm-up result in live play (Xvfb, headed Chromium, English, one minute) and the editor readout with
  one and two defenders.
- Found: two lines read as word-for-word glosses: the warm-up result "Fire 30 shots · accuracy 50.0% · escaped
  targets 22" and the editor readout "Defender 3 people". The other panels and every real alternate-fire label read
  correctly.
- Fixed: both lines are written whole for each language: "30 shots fired · 50.0% accuracy · 22 targets escaped" and
  "1 defender" / "3 defenders"; the Korean lines are unchanged.
- Result: live, the result reads "37 shots fired · 2.7% accuracy · 28 targets escaped" and the readout "1 defender",
  then "2 defenders" after adding one.
- Test: english-count-lines-1306 (both lines in Korean and English, no "Fire … shots", "items" or "people"); both
  cases fail on the old code.

## C49 — A silent rear-door flank for bay A
- Checked: bay A's rear door against its rifle (view cone 80 degrees either side of its facing, footsteps heard by
  radius); the route validator; walking and running the route in simulation (seeds 1947, 7319 and 42; normal,
  advanced and expert); live play (Xvfb, headed Chromium, English) walking with Shift and running.
- Found: bay A had no route, and every route sent the player through a front door. Scenario defenders also always
  faced the player's start, so a first try from the rear corridor met the rifle face on: walking, it saw the player
  at 3.2 s and won every time; no route could train a quiet flank.
- Added: "Silent rear-door flank" (뒷문 무음 우회). It starts in the rear corridor beside bay A's rear door, out of the
  rifle's line, walks through the door and ends 3.8 m behind the rifle. A route can now name the point its defenders
  hold; this one holds bay A's front door, and every other route still faces the player's start. English title,
  objective and description are in the catalogue; the release checks expect 13 routes (26 replays).
- Result: the validator sees no threat at the start and first shows the rifle through the rear door (sample 85 of
  176). Walking, the rifle never leaves its hold and a shot from behind clears it on every seed and difficulty;
  running, it hears the first steps (0.5 s), turns to the rear door and fires first. Live: walking, the rifle's back
  showed through the door, it held the front door to the end and one shot cleared it; running, seven footsteps were
  heard, it turned and the run ended at the door.
- Test: rear-flank-route-1306 (start, facing and reveal; defenders hold the named point while other routes face the
  start; a walk clears it unseen, a run is heard and loses); all three fail on the old code. research-bay-routes-1306
  leaves the rear flank to it.

## C50 — A dash to the forward crate for bay C
- Checked: bay C of the research lab, the last bay without a route. Measured the Sheriff's view of the bay with all
  nine body samples from each of its five aim positions, played the new route in the simulation (run and walk
  crossings, three seeds and three difficulties) and live in headed Chromium.
- Found: bay C repeats bay B's pier, but its 2.2 m box, 6-9 m short of the Sheriff, shades a lane about 1.5 m wide.
  From the door the player has to cross about 4.5 m of open floor to reach that lane, so the bay can teach crossing
  an open angle quickly, which no route did.
- Added: route "Dash to the forward crate" (전방 상자 돌파). It goes from the door across the open floor into the lane,
  down to the box, then out past the box.
  - Simulation:
    - running across draws one shot from the Sheriff and costs at most 55 health;
    - walking across draws two or three shots and leaves 40-95 health;
    - behind the box the Sheriff sees nothing;
    - a stopped peek past the box clears it with a headshot in all 18 runs.
  - Live:
    - running across drew one shot, which missed, and the peek cleared the Sheriff at full health;
    - walking across was killed by one Sheriff headshot at the middle of the crossing.
- Test: crate-dash-route-1306 (fails on the old code: the route does not exist). The release and build checks now
  expect 14 routes and 28 runs.

## C51 — A rear-aisle sweep of bay G's three cells
- Checked: bay G from its rear door. Its three rifles hold the front apertures with their backs to the rear aisle,
  and every shot is heard across the bay (60 m, or 40 m for the suppressed rifle, both wider than the bay). Played the
  sweep in the simulation (moving on 0.5 s after each kill against waiting 3.5 s, five seeds, normal and advanced) and
  live in headed Chromium.
- Found: after a kill the other two rifles turn toward the shot within 0.7 s. They turn back to the front once their
  alert lapses (2.2 s). A first try shot from the aisle, where a turned rifle in the next cell could still see the
  player: live, the player was killed even while waiting. Shooting from inside each cell, 2.5 m behind its rifle, puts
  the dividers between the player and the other cells.
- Added: route "Rear-aisle sweep of three cells" (후방 통로 세 칸 소탕). It walks in through the rear door, then for each
  cell goes from the aisle into the cell and shoots from behind the rifle. It starts under the crossfire rule.
  - Simulation:
    - moving on 0.5 s after each kill: killed by the next rifle in all 10 runs, after one kill;
    - waiting 3.5 s: all three cleared without a death in all 10 runs.
  - Live:
    - waiting 3.5 s cleared all three at full health;
    - moving on at once was killed in the aisle by the turned middle rifle;
    - a 0.2 s pause plus the script's own delays survived, because the walk outlasted the alert.
- Test: cell-sweep-route-1306. It covers the route shape, the rifles turning to the shot and back, and rushing
  against waiting. It fails on the old code because the route does not exist. The release and build checks now
  expect 15 routes and 30 runs.

## C52 — Bays B and F teach what wins against their sniper
- Checked: the two oldest research-lab routes, sniper-jamb (bay B) and ramp-approach (bay F), each against one
  Operator at the routes' default (advanced) difficulty:
  - visibility maps of both bays (nine body samples against the Operator's head positions);
  - simulated play over 10 seeds with a 0.15-0.35 s player reaction: a stop where the Operator first shows, a dry
    peek into the open, B's bait-and-repeek at swing depths of 0.1-1.4 m past the jamb, and a straight run;
  - live play (Xvfb headed Chromium, English): each route with a stop at first sight and with a run, the runs four
    times each.
- Found:
  - B's objective said to bait a shot at the jamb and re-peek during the bolt. The Operator fires 0.65-0.72 s after
    first sight and hits players moving at 5.4 m/s, so the bait won 2-8 runs in 10 depending on the swing depth and a
    swing past 1 m never; a dry peek to the open floor won 2 in 10. A stop at the jamb edge (z -18.2 to -18.4, one or
    two of nine samples showing) won 10 in 10 even at 0.35 s reaction;
  - F's objective said to check the 2.4 m angle while climbing the ramp, but the Operator sees the bay floor from
    the pillar line (x -14.7), 19 m out and well before the ramp. A run for the ramp drew the first shot in every
    run (fatal on all 10 seeds in simulation, 1 of 4 live); a stop at that first sight won 10 in 10;
  - live: both stops cleared the Operator at full health; the runs drew fire first every time (B killed 3 of 4);
  - five English strings rendered 피킹 as "picking" (the bay B title, the lab's area name and selector, and two lab
    descriptions); the other 56 read "peek".
- Fixed: both objectives now name the stop at first sight and say the sniper fires first on a run or a bait swing;
  the five strings read "peek" (for example "Sniper door-frame peek", "Peek training area").
- Test: lab-objectives-measured-1306 (the measured outcomes on 10 seeds, the objective wording, and every 피킹
  string reading "peek" in English; the wording checks fail on the old text).

## C53 — A rear-ramp double clear for bay H
- Checked: bay H from its rear door. Its rear ramp climbs to the 1.2 m platform behind both defenders (the raised
  rifle at 6 m and the floor rifle at 13 m), which hold the front door. Measured what each defender sees on the way up,
  played the route in the simulation (walking and running, both kill orders, 0.15-2 s between the first kill and the
  next shot, seeds 1947, 7319 and 42, normal and advanced) and live in headed Chromium (English).
- Found: no route used bay H's rear ramp, and the only rear routes (A, G) teach a quiet walk or waiting after a kill.
  From the top of the ramp both defenders are in view with nothing between them. A shot turns the other toward the
  player and it fires about a second later: a second shot within 1.1 s cleared both at full health on every seed and
  in either order, 1.3 s cost 40-120 health or the run, and 2 s lost every run. A run up the ramp is heard and loses.
- Added: route "Rear-ramp double clear" (뒷경사로 연속 처치). It starts in the rear corridor, walks in through the rear
  door, climbs the ramp and ends on the platform 3.6 m behind the raised rifle, under the crossfire rule. Its
  objective says to move straight onto the second defender after the first kill, the opposite of bay G, where the
  dividers let the player wait.
  - Live: switching at once (0.2 s) cleared both at full health twice; waiting 2 s, the floor rifle turned and
    killed the player with four shots twice; running, the player was heard and killed on the ramp or at its top twice.
- Test: high-rear-route-1306 (route shape, facing and English text; a quick second kill wins in both orders on both
  difficulties; a 2 s wait and a run lose). It fails on the old code because the route does not exist. The release and
  build checks now expect 16 routes and 32 runs.

## C54 — A raised-deck duel hall
- Checked: what height changes in a duel. Every arena was level. Built a fourth arena with the bot on a 1.2 m deck
  and measured: start visibility at offsets of -2 to 2 m; how many bot positions on its side see a crouched head
  behind the player-side low crate, against the pillar hall; 90 s duels for beginner and expert bots at -2, 0 and
  2 m; a 40 s replay; live play (Xvfb, headed Chromium, English) at -2 and +2 m for 75 s each.
- Found while building it:
  - a bot cannot step down 1.2 m, so with a one-row deck at the far wall it could not push toward a player hidden at
    +2 m: 4 rounds in 90 s with a 67-74 s gap. With the deck four rows deep, the push happens on the deck: 8-13 rounds,
    longest gap 13-20 s, contacts down to 8.1 m, and the bot never leaves the deck;
  - with the pillar one row off the midpoint, the raised eye saw the player from 0.8 m off the line; on the midpoint
    the starts stay hidden to 1.2 m either side, as in the pillar hall.
- Added: "단상 결투장" (Raised-deck duel hall), about 14 m. The bot starts on a 1.2 m deck across the far half, the
  player on the floor; the pillar hides the starts, two ramps lead up to the deck, and two low crates stand on the
  floor. From the deck the bot sees over the player-side crate: a crouched head behind it shows to 9 of 85 bot
  positions, against 0 of 83 in the pillar hall. The setup lists it with its range; English title and description
  are in the catalogue; the Unreal map export is regenerated.
- Result: expert bot, 90 s: 18, 9 and 13 rounds at -2, 0 and 2 m, median contact about 14 m. Live: at -2 m, 13
  rounds in 76 s; at +2 m, 9 rounds in 76 s, the first push (26 s) carrying the bot to 0.3 m from the deck edge.
- Test: duel-raised-deck-1306 (arena list, sanitize and English text; deck and floor starts, hidden until 2 m out;
  the crate seen over from the deck; rounds, gaps and contact distances with the bot kept on the deck; replay; the
  setup). It fails on the old code because the arena does not exist.

## C55 — Knife behind the sniper in bay B
- Checked:
  - bay B's rear door (the Open item on second routes for B-F): its Operator holds the front door 4 m inside the rear
    door, with his back to it;
  - the knife against him from behind, in a unit run (3 seeds, normal and advanced): one stab, slashes, a run in,
    and a stab from 1.3 m to his side;
  - live (Xvfb, headed Chromium, English interface): the route row in the training tool, then a walk in with a stab,
    a walk in with slashes, and a run in.
- Found:
  - no route trained the knife, and a scenario could not start with it: the validator accepted only the four guns
    for the player;
  - from behind, a stab deals 75 x 2 = 150 and ends him, and a slash deals 100, so it takes two;
  - a knife hit tells the struck bot nothing: after a 100 slash in the back he kept holding the front door, and a
    second slash 1.1 s later still found his back.
- Added: the route "Knife behind the sniper" (bay B rear door). It starts with the knife, walks in through the rear
  door to 1.3 m behind the Operator, and asks for a stab. The objective says what the run showed: a stab in the back
  drops him, slashes take two, his side puts the player in his sight, and a run is heard. The scenario validator
  and editor now offer the knife for the player; bots still carry guns.
- Result:
  - unit run, every seed and both levels: one stab of 150, at full health and with no shot from him;
  - two slashes of 100 also win;
  - a run is heard at the door and he fires first every time;
  - from his side the stab deals 75, he fires each time, and in one seed of three he kills the player first.
  - Live: walking in, one stab of 150 cleared him at full health; two slashes of 100 cleared him at full health; a
    run in died at the rear door to his first shot.
- Test: knife-rear-route-1306 (the route, the knife for the player only, the stab, the slashes, the run and the side;
  it fails on the old code).

## C56 — A long-range duel hall

- Checked: the duel arenas start fights at about 10, 14 and 18 m (and 14 m on the raised deck). Nothing trains the
  first shot at the range a rifle or sniper rifle fight often starts.
- Added: the duel arena "Long-range duel hall" (`duel-long`). It is 15 rows long, with one central pillar at the
  midpoint hiding the two starts (26.8 m apart) from each other, and two low crates for a crouched hold. The duel
  report lists it as "about 27 m". Its Unreal map data is exported.
- Result:
  - sight lines: both hidden while either stands 1.2 m to one side of the start, and seen once both step 1.6 or
    2 m out to the same side;
  - unit runs at offsets -2, 0 and +2 m, normal and expert: 8-19 rounds in 90 s, the longest gap 8-27 s, median
    contact distance 26-27 m;
  - seed sweep (four seeds, 80 s, a scripted player that never moves off its spot): -2 m gives a round every
    4-6 s; +2 m and +1.6 m can stall for 55-80 s. In those runs the bot swings left and right behind the far side of
    the pillar while the player holds the near side, and each swing ends at the edge of the player's sight line.
    The pillar hall (duel-mid) does the same, but stalls of at most 39 s.
  - Layout variants were measured against this (no pillar, pillar near either start, two pillars, a 3-cell spine,
    crates beside the pillar). They either show the starts to each other, move the stall to the other side, or
    halve the number of rounds. The shipped layout keeps the most rounds.
  - Live (headed Chromium, scripted player): at -2 m, 7 rounds in 80 s; at +2 m, 3 rounds in 81 s with the bot
    swinging on the far side as in the unit sweep. In the pillar hall at +2 m the same script fought 14 rounds.
- Test: duel-long-hall-1306 (the arena list, the text, the distance, the sight lines, rounds and contact range at
  three offsets for normal and expert, and the replay); the other duel arena tests list the new hall.

## C57 — Sheriff up bay F's rear ramp

- Checked: the rear doors of bays C-F (Open). C, D and E put a single defender 4-15 m inside the rear door with its
  back to it, so a rear route there repeats the bay A walk-in (C49). Bay F's rear ramp climbs through its taller rear
  door to the 2.4 m platform behind the Operator. Measured in the simulation (six seeds, normal and advanced): the
  Operator's head seen from along the rear corridor, the foot of the ramp and the top; rifle and Sheriff; head and
  body shots; walking, running, and running up the ramp. Then live play (Xvfb, headed Chromium) with a script that
  walks or runs the route and fires.
- Found: with a rifle every walked approach wins, so it would teach nothing new. With the Sheriff it does: from the
  foot of the ramp the head is in plain view 14.1 m away and 9.9 degrees up, and one head shot ends him; a body shot
  turns him (two body runs of four live and 4 of 12 unit runs end with the player dead). A run is heard: he turns
  and fires about two seconds later, and running up the ramp walks into his shot (5 of 6).
- Added: the route "Sheriff up the rear ramp" (bay F rear ramp, Sheriff, normal). It walks the rear corridor and
  stops at the foot of the ramp; the objective names the head shot, the body shot that turns him and the run.
- Found live: the run header showed the route's Korean title in English. The listed title (`SCENARIO_ROUTE_TITLES`)
  differed from the route's own, so the header took it for a custom name. Fixed, and a test now checks every route.
- Result: unit, 12 of 12 head shots win at full health with no shot from him; live, one head shot cleared him both
  times (pitch 9.9 degrees, health 150) and the header reads "Sheriff up the rear ramp".
- Test: ramp-rear-route-1306 (the route and text, every route's listed title, the head shot, body shots, the run and
  the run up the ramp; it fails on the old code).

## C58 — Swinging targets for the exposure task
- Checked: every exposure target stood still while it showed (all three bands, the wide arc and the map doors), so
  the task never trained a shot on a player who swings out into view. Live play with the new motion showed the target
  running across the lane in the first frame it appears.
- Added: a target motion for the range lanes. 'Swing' shows each target already running at 3.8 m/s (the warm-up's
  standard pace) toward the lane's middle; it turns back once it is 3.1 m from where it showed, so windows longer than
  about 0.85 s end on a step back. Spots and the random stream are the still run's, so a swing run shows at the same
  places. Still runs are stored without the key and replay as before. The wide arc and the map doors keep still
  targets (their spots face the player or sit behind doors).
- Found on the way: the range's two cover crates (1.44 m and 2.2 m tall) sit inside the standard lane, and a still
  target can show inside one (5 of 232 standard-band targets over six seeds; inside the tall crate it cannot be seen).
  A swinging target that ran into a crate stopped dead and turned every tick, so a swing whose 3.5 m run would cross
  a crate shows just in front of it, or behind the low crate (whose top leaves the head in view) where the front lies
  outside the band.
- Result: scripted shots 0.3 s after a target shows kill 26+ still targets, none of the swinging ones when aimed where
  the target showed, and 26+ when they follow the head (all headshots; the replay verifies). Live: four flicks to
  the first spot all missed; three of four tracked shots killed.
- Test: `exposure-swing-1306` checks the options, the run (speed from the first tick, the 3.1-3.4 m turn, lane and
  crate clearance in all three bands), the unchanged still spots, and the snap and tracked shots with a replay check.

## Open
- Duel movement styles are labelled with real players' names; original labels would be safer
  (owner decision).
- Duel bots never leave a raised floor: they cannot step down more than 0.31 m, and their pushes do not use ramps
  (C54 keeps the push on the deck).
- A duel bot's first push in a duel still needs about 35-45 s to reach a player behind their own wall (C28, C40); a
  faster push overshoots in the 18 m arena. Later rounds come 14-30 s apart.
- Flash side, mixed and the single-direction settings keep level side cues and the 85° clamp for earlier runs (fixed
  in the full mix, C23); their labels now read in the view's frame.
- Only the exposure task runs on a map (C32, C33); the flash cue still uses the free range, and a warm-up crossing
  behind a door fits only 1-2.5 m behind it (none on tower), so it would need a crossing along the line of sight.
- Every research-lab bay now has a route (bay A in C49, bay C in C50). Bays A, B, F, G and H use their rear doors
  (C49, C55, C57, C51, C53). The rear doors of C, D and E lead straight to a lone defender's back, so a route there
  would repeat bay A's walk-in (C57).
- A knife hit tells the struck bot nothing (C55): a bot slashed for 100 in the back keeps its hold, so two slashes win
  as surely as a stab. Making it turn changes how replays play out, so it needs a new field-agent version; best after
  production is merged so the version names do not clash.
- A duel bot that thinks it is in a fight keeps swinging round the line it holds (C56): when the player holds the
  other side of a central pillar, each swing ends at the edge of the player's sight line, and in the long hall a
  still player can wait 55-80 s for a round. A swing that widens when it finds no one (as peeks already do)
  needs a new field-agent version, after production is merged.
- A still exposure target can show inside one of the range's two cover crates (about 2 % of standard-band targets,
  C58); inside the 2.2 m crate it cannot be seen. Moving those spots changes recorded runs, so it needs a new
  exercise version (personal bests and the trend compare runs of one version).

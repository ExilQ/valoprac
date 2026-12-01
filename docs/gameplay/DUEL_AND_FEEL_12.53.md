# 12.53 — Tracers, gunfire cues, spray recoil animation, kill sound, 1:1 duel bot and analysis

All feel changes are presentation only: hit registration, recoil, spread and
movement are unchanged, so replays recorded before 12.53 still verify.

## Tracers (`src/engine/rendering/Tracers.ts`)
- Every bullet draws a travelling streak with a white-hot core and a warm edge,
  from the viewmodel muzzle's screen position to the impact. It then collapses
  into the impact. All tracers share one instanced draw call.
- Streak length scales with the path: 70% (player, 6–24 m) or 60% (enemy,
  6–22 m). A player's own tracer flies away from the camera and reads as a line
  only while its tail is near the muzzle, hence the long streak.
- Enemy tracers are wider (at least ~2.2 px) and warmer, so you can see where
  fire comes from. A 20 m tracer is on screen for under 0.1 s.

## Spray recoil animation (`ViewmodelRecoil.ts`)
- Per shot: kick back, muzzle flip, roll and side shake on damped springs
  (ω 34, ζ 0.52). Impulses grow over the first six bullets of a spray.
- While spraying, the muzzle climbs ahead of the view by 0.013 rad per degree
  of accumulated recoil, and leans with the horizontal pattern (0.015 rad/°).
- Aiming down sights scales all motion to 35%.

## Gunfire and feedback sounds (`synthesis.ts`, `Audio.ts`, `incoming.ts`)
- Kill confirm, rebuilt: a snap, a short metallic shing, the rising two-note
  chime (a whole tone per consecutive kill, up to four steps) and a low thump,
  now at full feedback gain.
- Near miss: a bot round passing within 1.4 m of the head plays a supersonic
  snap with a falling whoosh, placed in 3D where it passed.
- Damage taken: a dull hit, with a metallic tick for head hits.
- Low ammo: the last 20% of the magazine (at least 3 rounds) adds a dry tick
  after each shot that grows louder.

## 1:1 duel (`src/training/duel/duel.ts`, map `duel`)
- **Bot:** the existing defender AI with movement styles (random per round or
  one chosen style), the aim motor and peeking/repositioning. At each round
  start it knows the player's starting area (±2.5 m, dated). After that, only
  sight and hearing.
- **Arena:** mirrored, 18 m between the starts, central pillar. Both sides
  start hidden; 0.8–1.6 m peeks start a fight.
- **Rounds:** a death ends the round; both sides reset 1.6 s later without
  leaving the session. Replays verify, including automatic rounds.
- **Measured per contact:** who peeked, crosshair error to the head (yaw/pitch),
  time to first shot, first-shot result, shots while moving (movement spread),
  spray length and late-spray accuracy, reloads and who fired first.
- **Analysis:** traits (peeker/holder, tap/burst/spray, first-shot speed, head
  or body), strengths, problems with evidence, and a top-3 plan with drills
  (fundamentals maps, precision, braking, spray, tracking, peek lab). Fewer than
  5 rounds is marked provisional.
- **Validation:** scripted duels. A clean player wins over 70% of rounds and
  gets placement and movement strengths. A player who aims 3.4° low and strafes
  while firing is flagged for height and moving shots.

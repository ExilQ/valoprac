# gameplay-v16: air resistance and missed-hop landings

Kills (valoprac only): in damage mode a headshot deals its damage and removes the bot at 0 health; air-control-v15 and older removed it at once.

`gameplay-v16` is the current ruleset. Older ids replay unchanged; the parity fixtures still pin them.

## Air control

`air-control-v15` turned the velocity toward the input direction at `1 - exp(-8·amount·dt)` per tick while keeping speed, so a strafe key fully redirected a jump in about 0.3 s.

`gameplay-v16` uses Unreal's stock falling model instead (`CalcVelocity` with no falling friction):

- acceleration = `MaxAcceleration × AirControl` = 20.48 × 0.25 = 5.12 m/s² along the input;
- the result is clamped to `max(wishSpeed, current speed)`, so input cannot add speed beyond the run speed;
- with no input, horizontal momentum is kept (`BrakingDecelerationFalling` = 0);
- the diagonal bunny-hop gain (`VALORANT_BUNNY_HOP.diagonalAcceleration`) still applies, then the takeoff cap.

A full-speed jump with a pure strafe now bends about 34° before landing (90° under v15).

## Landing

A landing that is not followed by a jump within the jump buffer scales horizontal speed by
`max(0.6, 0.82 − impact × 0.012)` (about 0.74 for a flat jump), and the wish speed climbs back to
full over 0.3 s. A hop chained inside the buffer is not slowed. The penalty is derived from the
existing landing state, so no save-state slots were added.

Sources: community bhop guides report that a failed hop "can even slow you down significantly" and that
air strafing gives only "a small amount of velocity". The constants are tuning, not measured values.

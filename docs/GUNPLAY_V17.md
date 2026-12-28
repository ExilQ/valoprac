# Gunplay v17 (13.25)

New simulation rules `gunplay-v17` / `valoprac-replay-simulation-17`. Replays recorded under older rules keep their
own recoil, aiming and pellet behaviour; nothing in the older tables was changed.

## What is known and what is approximated
Riot publishes no per-bullet recoil table. The curves in `src/config/gunplay.ts` are this trainer's approximation.
- From official patch notes and weapon pages (wiki.playvalorant.com): protected bullets (Vandal 6, Phantom 8, Spectre
  5), yaw switch time and chance, running and crouch multipliers, Outlaw recoil after the first shot, Warden
  second- and third-bullet error, Bulldog 3-round aimed burst.
- From player measurements (spraytrace.fyi, read through search summaries): climb of a full spray: Vandal 9 deg,
  Phantom and Bulldog 7.5, Spectre 6, Stinger 7, Ares 8, Odin 9.
- From written spray guides: straight up first, then a level top that sways to one side and sometimes swings back.
- Tuned by feel, no source: every other number, including the Frenzy's 7.6 deg and the sidearm totals, and the half
  of the recoil the camera shows from the hip.

## Climb after bullets 1, 3, 5, 8 and 12 (deg, standing, full automatic)
| gun | before | now |
|---|---|---|
| Vandal | 0.2 1.1 2.6 4.7 6.0 | 0.7 2.4 4.5 7.4 9.0 |
| Phantom | 0.1 0.8 1.9 3.6 4.8 | 0.5 2.0 3.6 5.8 7.5 |
| Frenzy | 0.3 1.1 2.2 4.2 6.3 | 1.0 3.7 6.5 7.6 7.6 |
| Stinger | 0.1 0.5 1.1 2.0 3.3 | 0.2 1.3 2.9 5.7 7.0 |
| Spectre | 0.2 0.5 0.9 1.7 3.0 | 0.5 1.5 2.7 4.4 5.8 |
| Bulldog | 0.2 0.8 1.7 3.4 5.5 | 0.6 2.3 4.2 6.7 7.5 |
| Ares | 0.1 0.4 0.8 1.4 2.4 | 0.4 1.5 2.8 4.7 6.9 |
| Odin | 0.1 0.4 0.8 1.5 2.8 | 0.5 1.6 2.8 4.7 7.1 |

Since `stance-v19` (`valoprac-replay-simulation-19`) running, crouching and aiming scale the top of a spray as well as
its kicks: a Vandal tops out at 9 deg standing, 16.2 running, about 8.1 aimed. Under the rules before it every stance
ended near 9 deg, and replays recorded then still do.

The sideways sway is now bounded (2 to 3 deg to either side); before, the Phantom drifted 7.8 deg and the Odin 15.6.

## Behaviour
- Marshal: a scoped shot drops the scope and the next press scopes again; rounds load one at a time and a shot
  interrupts the reload with the rounds already in. "Rescope after the bolt cycles" keeps the scope for it as well.
- Bucky: the alternate shot waits for the pump when pressed early or held; it fires once per press.
- Shotguns: every pellet is traced, drawn and marked; earlier versions simulated all pellets but drew one.
- Timed modes count body damage under the elimination rule the player chose; headshot precision stays headshot-only.
  Since 13.54 a headshot-only choice lasts for one training; the next one starts in damage mode.
- A reload or a dropped scope ends a toggled aim. The aim request used to be restored behind the player's back,
  so the next right-click turned aiming off instead of on.
- Warden: aiming shows a combat optic (1.5x) with its own reticle.

Tests: `gunplay-v17-1325`, `stance-aimkey-gap-1325`.

# Combat v18 (13.27)

Simulation rules `combat-v18` / `valoprac-replay-simulation-18`. They keep gunplay-v17 and change three things. Replays
recorded under older rules are unchanged; `combat-v18-1327` pins checksums taken before this work.

## Values and sources
| value | used here | source |
|---|---|---|
| Slow of a hit | 72.5 % | official, [patch 3.0](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-3-0/) (was 75 %) |
| Shotguns past 10 m | 30 % for 0.5 s, smooth curve | official, [patch 1.07](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-1-07/) |
| Length and curve of the ordinary slow | 0.5 s, smoothstep | **approximation**: Riot gives both only for the shotgun rule |
| Speed lost on the way down | normal braking, about 0.08 s | **approximation**: the top speed drops at once, the body brakes to it |
| Dead zone | 27.5 % of run speed | official, patch 3.0 (already in reference-v11) |
| Walk, run, crouch and air penalties, 20 guns | unchanged | official tables, wiki.playvalorant.com; patches [9.10](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-9-10/) and [12.09](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-12-09/), compared again on 2026-12-24 |
| Classic alternate fire, moving | 0 / 0.6 / 1.5 / 2.25 deg (crouch, walk, run, air) | official table; earlier rules used the primary fire's 0.5 / 1.1 / 2.3 / 7 |
| Moving shots fill the cone evenly | even over its area | official, [patch 6.11](https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-6-11/): "almost uniformly random" |
| Standing shots gather at the centre | even over the radius: half of them in the inner half | official that they do, **approximation** how strongly |

## Behaviour
- Full speed 5.4 m/s: 35 % of it 0.08-0.1 s after a hit, 64 % after 0.25 s, all of it after about 0.5 s.
- That is between the dead zone and the 61 % where running accuracy starts, so a runner who is hit shoots with walking
  accuracy. Riot describes the same in the 9.10 notes.
- A new hit starts the slow again, unless what is left of the last one is stronger.
- Head-sized circle (0.17 m) hit by a first Vandal shot aimed at it: standing 100 % at 20 m; walking 9 % at 10 m and
  2 % at 20 m; running 3 % and 0.6 %.
- Players and bots alike, and real-time 1:1 (each side slows itself). Not the knife, not the Counter-Strike movement
  profiles, and not bots that follow a recorded path.
- Shotgun pellets and the Classic's alternate fire keep an even pattern.

Tests: `combat-v18-1327`.

# Bot footwork v20

Simulation rules `footwork-v20` / `valoprac-replay-simulation-20`. They keep stance-v19 and change only how tactical bots
move. Replays recorded under older rules are unchanged; `bot-footwork` pins checksums taken before this work.

## Why
Measured on 13.27 with one bot and a player standing in the open for 54 s:
- The default bot stood still 80 % of the fight, 38 % of it without shooting, and left its spot by 0.2 m.
- Styles strafed for a drawn time and stopped for a drawn time. The stop had nothing to do with the moment the gun and
  the aim were ready, so bots stood in the open waiting, or left before they could fire.
- Bots had their own acceleration and braking (22, 32 and 40 m/s2), not the player's.

## Three layers (`src/engine/tactical/footwork/`)
| file | decides |
|---|---|
| `BotBody` | nothing: turns "press this way" into keys on the player's own `Movement` solver. Acceleration, releasing, counter-strafing, crouching, the slow of a hit and walls are therefore the player's. It also stops at ledges. |
| `patterns` | which move comes next: nine moves (short, long, wide, double, tap, swing, reverse, drop, duck) and the mix of each style. |
| `FootworkController` | when: hold, hide, peek, fight, step back, travel. |

### Braking
`brakeSeconds` and `brakeDistance` solve the braking equation of the player's profile. Each strafe is timed backwards from
the bot's next possible shot (reaction, aim, fire rate, reload): it presses the opposite key just early enough to be under
the dead zone (27.5 % of run speed) when the shot can go. Lower skills time it with up to 0.075 s of slip and
sometimes only let go of the key. The same distances let it stop on a peek point or a waypoint without overshooting.

### Choosing a move
Weight of the style, times how well it fits: distance, room on both sides, weapon, just hit, skill. A move that was just
used counts 38 %. Two styles keep a fixed idea (`something`: tap, swipe, stop; `poppin`: one long swing).
Direction: the habit of the move, pulled back to the middle of the fight.

### Around the fight
- The default bot holds its angle with small quiet steps. After a fight it waits, swings from cover, or changes post.
- Every peek reaches a different distance. Reloads end behind cover when some is near.
- In duels, a player nobody can find is looked for in open lanes, and the next peek starts from the end of the lane.

## Fairness
Bots use what they saw or heard, never the live position of a hidden player. They do not time a brake for a shot before
they have reacted. They do know where the wall cuts off the player they are looking at, as before.

## Training targets (`src/engine/targets/stride.ts`)
Range targets and the bots of the hearing, angle and fundamentals courses now speed up, let go and counter-strafe with the
player's solver. Before, they sped up at 38 m/s2 and turned at 45 m/s2 without slowing through zero, about twice what a
player can do. Patterns, spans and draws are unchanged; a strafe turns 0 to 12 % less often and its average speed is 3 to 17 % lower.

## Measured (same setup)
| | 13.27 | v20 |
|---|---|---|
| Default bot standing still | 80 % | 26 % |
| Standing without shooting | 38 % | 3 % |
| Side to side | 0.4 m | 4.8 m |
| Shots per second | 3.3 | 3.0 |
| Shots that hit | 86 % | 79 % |
| First shot | 0.39 s | 0.39 s |
| Bot in a wall, or above run speed | 0 | 0 |

Scripted duels against one bot (two arenas, four places to stand, three skills, 3 seeds of 40 s) give 319 rounds instead of 187; the bot wins
34 % of them instead of 44 %.
Styles whose first shot used to come late (`texture` 2.5 s, `closeRush` 1.6 s, `poppin` 1.2 s) now fire after about 0.4 s and are harder.
These are simulated players: how it feels to fight them has not been tested by people.

## Not changed
Hold practice, scenario bots and bots that follow a recorded path keep their own movement.
The mix and length of the moves are design values, not measurements of real players.

Tests: `bot-footwork`. The cycles of older rules stay covered by `bot-styles-1240`.

# Clutch rounds

Alone against two to four bots that come looking for the player (13.45), in the menu under gunfight training. Ten rounds of at most
90 seconds. A round is won when every bot is down, and lost when the player falls or the time runs out.

## Rules

- Maps: the 13 tactical maps. Each has six starts (`src/training/clutch/clutchStarts.ts`), and every start is played once before any
  comes again. A start passes `startProblems` (`src/training/squad/starts.ts`): room to stand, a walk of 20 to 75 m for each bot,
  bots at least 9 m apart, nobody in view at the start, and cover near the player. The test runs this for every start.
- Training settings (map, movement, damage) are borrowed through `borrowSettings`, so the player's own settings come back.
- Changing a setting of the bots during a round starts that round again at a new place.
- The automatic difficulty keeps one estimate for each number of bots (`clutch2`, `clutch3`, `clutch4`).

## The bots

- They come in groups: one at a time below difficulty 50 (of 100), two together from there. The next group sets off after 20 s
  (easiest) to 8 s (hardest), or soon after the last one fell.
- They know only what they saw or heard. `SquadMind` never receives the player; it reads the bots' own memories.
- A bot tells the others 0.6 s after it noticed the player. When it falls before that, nobody hears of it.
- With no trace they walk to the places nobody has looked at for longest. Two of a group choose a place that is near for both and
  come from two sides where the map has them.
- Paths come from `NavGrid`, a 0.8 m grid of the whole map with whole-number costs, built once per map. Walking bots and paths use the
  same rule for the crest of a ramp (`roomOn`); without that a bot on a deck cannot get down.

## Analysis

Share of fights against one bot at a time, time in view of two or more bots, whether the player left the spot (2.5 m) after a kill, and
the places where rounds were lost most often. Advice needs at least five finished rounds.

## Replays

The session option `clutch` (version 1) holds the number of bots. Everything else follows from the seed and the map, so **the starts, the
gaps and the bots' rules belong to recorded sessions**: changing them needs a new option version. Without the option neither the simulation
nor its checksum changes. There is no new replay command (the next free one is 15).

## Measurements

Scripted player `VirtualClutcher` (`strong`: 0.27° aim error, 0.34 s reaction), 1v2, 120 rounds each over 12 maps:

| Skill | Rounds won | Out of time | Kills a round | Length | Fights against one bot |
|---|---|---|---|---|---|
| Beginner | 44 % | 3 | 1.07 | 32 s | 98 % |
| Normal | 40 % | 6 | 1.01 | 32 s | 100 % |
| Advanced | 47 % | 2 | 1.09 | 25 s | 92 % |
| Expert | 36 % | 3 | 0.86 | 24 s | 87 % |

One rate scatters by about 4.5 points, so only the hardest skill is clearly apart. The skill of the bot matters less than the number of bots, as in
the 1:1 duel (docs/ADAPTIVE_BOT.md). The scripted player stands still and never uses its hearing to move; check the numbers against real records.

Four bots cost 0.1 to 0.2 ms of the 2 ms allowed per tick on average. Single ticks can take longer while the code warms up on the first map.

## Reuse for site defence, retake, smoke and flash

`src/training/squad/` knows nothing about clutch rounds:

| Part | Use |
|---|---|
| `SquadRounds` | round clock, results, who watched the player, places; extend it as `ClutchSession` does |
| `SquadMind` | roster, groups, sharing, search; a training passes its `SquadPlan` |
| `NavGrid` | paths, places and walking checks on any tactical map |
| `starts.ts` | the automatic check of start sets |

A training with a place to defend needs a goal for the bots besides the search; `nextSpot` is where it belongs.
The tests also catch two faults a new training could bring back: a bot that keeps setting off without moving, and one that waits for a partner far away.

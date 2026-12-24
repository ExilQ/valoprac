# Site rounds: defence and retake

Hold a site against bots that come in, or take one back and switch the beacon off (13.46). One entry in the menu under gunfight training,
with a choice between the two. Ten rounds. Built on the shared parts of clutch rounds (docs/CLUTCH_ROUNDS.md).

## Rules

| | Defence | Retake |
|---|---|---|
| Bots | 3 to 5 | 2 or 3 |
| Round | 60 s | 35 s, the switching off included |
| Won | time runs out, or every bot is down | beacon switched off (7 s), whoever is left |
| Lost | a bot finishes the set-up (4 s), or the player falls | time runs out, or the player falls |

- Past half of the 7 seconds (3.5 s) the work is kept when the player lets go. Before that it starts again from nothing.
- While switching off the player cannot move or shoot. It works within 1.6 m of the beacon and on the ground.
- A set-up that is stopped starts again from nothing.
- The key is G by default and can be changed in the settings (`src/config/useKey.ts`). It gives way to every other control. It is saved apart
  from `Settings`, like the aim and inspect keys, and follows the player's account.
- The automatic difficulty keeps one estimate for each task and number of bots (`defend3` to `defend5`, `retake2`, `retake3`).

## Sites

Four maps: ascent, sunset, lotus and corrode. `src/training/site/siteLayouts.ts` holds what was chosen by hand for each: the zone, its two ways in,
where bots set off, where the beacon goes, and where the player and the bots start. `siteProblems` (`siteCheck.ts`) checks a layout, and the
test runs it for every map: room to stand, paths, starts out of view of the zone, and **no place in the zone out of sight** from around it.
To open another map, add a layout and run the test.

## The bots

- They never receive the player. `SiteMind` extends `SquadMind` and reads only the bots' own memories.
- Defence: the way in comes from a shuffled bag of two and two, so both come up equally often. The bots set off about 5 s (easiest) to
  0.8 s (hardest) apart. Once in, the nearest free bot goes to the place of the beacon and kneels there; it gets up when it sees the player or is hit.
- From difficulty 50 (of 100) one bot makes noise at the other way in about 60 % of the rounds while the rest walk in quietly.
- Retake: each bot holds a post and goes back to it after a fight. From difficulty 50 they come out when they hear the beacon being switched off.

## Analysis

Time to the first fight, time to notice the way in (the player looks within 28° of it for 0.3 s after the first bot is within 6 m of it), rounds in which
it was never seen, set-ups stopped, time left, time from the last bot to the beacon, and how often the player had to let go. Letting go sooner than
0.3 s does not count. Advice needs at least five finished rounds.

## The beacon

Its shape (`SiteMarks.ts`) and four sounds (`beaconSound.ts`) are this trainer's own. Both are display only: the beacon has no collision.
On a retake its place also shows through walls until the player is within 3 m.

## Replays

The session option `site` (version 1) holds the task and the number of bots. **Layouts, timings and the bots' rules belong to recorded sessions**:
changing them needs a new option version. The key is flag 1024 of a recorded input and is accepted only with that option. Without the option neither the
simulation nor its checksum changes. There is no new replay command (the next free one is 15).

## Measurements

Scripted player `VirtualSitePlayer` (`strong`), 120 rounds each over the four maps:

| Skill | Defence, 3 bots | Retake, 2 bots |
|---|---|---|
| Beginner | 34 % | 43 % |
| Normal | 35 % | 42 % |
| Advanced | 33 % | 52 % |
| Expert | 31 % | 46 % |

One rate scatters by about 4.5 points, so **the skill of the bots makes no measurable difference to this player**; the number of bots does more.
It stands still in the defence and runs straight at the beacon in the retake, and it never lost to a set-up or to the clock, so these
numbers say nothing about the noise and the sound rules. Check them against real records.

Five bots cost 0.1 to 0.2 ms of the 2 ms allowed per tick on average. Single ticks can take longer while the code warms up.

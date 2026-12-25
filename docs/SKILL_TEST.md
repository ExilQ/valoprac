# Skill test and weekly report

## Skill test

Six parts in a fixed order (first shot, tracking, recoil, braking, reaction, headshots), 380 seconds of play. The gun, targets,
distance, field of view and rules are the same for everyone; sensitivity and crosshair are the player's own. The conditions are in
`src/training/skillTest/conditions.ts` and carry a number, `TEST_CONDITIONS`. Raise it with any change to a part: results under
different numbers are never compared or drawn as one line.

- A score maps the coach's own floor and goal for the skill to 0 and 100. It is this site's scale, not a ranking.
- Only the first test of a day is official. It is used up when the player starts playing, not when the briefing opens. One
  interrupted part may be repeated once; after that the test becomes practice. Practice never changes a level.
- "Up" and "down" need a difference beyond 1.96 combined standard errors.
- A level combines the last five official tests and holds until the results rule it out (1.64 standard errors).
- Sessions of a test carry the session option `skillTest`. Without it the simulation is unchanged, so older replays stay valid.

### How steady it is

Measured with three scripted players (`src/tests/support/virtualPlayer.ts`), 16 full tests each, then 600 resampled runs of ten
tests per player and skill. Share of runs whose level stayed within one level:

| | First shot | Tracking | Recoil | Braking | Reaction | Headshots |
|---|---|---|---|---|---|---|
| Beginner | 93 % | 100 % | 100 % | 100 % | 88 % | 100 % |
| Middle | 90 % | 100 % | 100 % | 100 % | 100 % | 99 % |
| Strong | 100 % | 100 % | 100 % | 96 % | 98 % | 97 % |

A level read from one test alone would often fail this (as low as 1 %), which is why tests are pooled and why the test
grew from five to a little over six minutes. The price: a real change takes a few tests to show in the level. The score of the last
test shows it at once. Scripted players are not people; check these numbers against real records when there are enough.

## Weekly report

The week that ended last, Monday to Sunday in the player's time zone, computed on the device from the saved history. It runs the
coach's weekly analysis once for each training condition (`conditionOf` in `src/training/weekly/report.ts`), so another gun or task
never counts as progress. It needs two sessions in the week and three in the four weeks before under one condition; below that it says
it is too early to tell. The focus is the lowest skill of a recent skill test, else what declined, else the skill furthest from its goal.

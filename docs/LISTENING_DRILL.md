# Hearing drill: locating enemies by sound

Code: `src/training/listen/` (`listenPlan.ts` questions, `ListenSession.ts` phases and scoring, `soundCheck.ts`),
`src/engine/tactical/listenRoom.ts` (closed room), `src/engine/rendering/ListenMarks.ts` (marks, display only),
`src/ui/ListenSetup.tsx`, `ListenHud.tsx`, `ListenReport.tsx`.

## Rules
- Switched on only by the session option `listen` (`version`, optional `stage`). Without it nothing changes, and the map
  `listen` falls back to the range. Replays carry the number keys as command 13, which is refused without the option.
- 20 questions from the session seed, four per stage: direction, distance, floors, two people, gunfire. In every four
  questions each quarter (ahead, right, behind, left) comes up once per person.
- Distances: near 5-8 m, medium 11-14 m, far 18-24 m. A floor is 3.4 m. Two people are at least 60° apart, and so are
  the gunfire and the person in stage 5. Every sound is behind a wall, through the same audio path as in training.
- The fire key marks a direction and fires nothing, so hit statistics and the coach stay untouched. It can be corrected
  until the number key. The reload key plays the sound again, twice at most. Ten seconds per answer.

## No answer on the screen
Until the answer is complete, `live()` holds no result, `revealed()` is empty and no target is enabled. The training
screen draws only the drill panel, whatever the chosen view: no sound map, footsteps or gauges.

## Score
Full direction points within 10°, none from 60°. Direction counts double against distance and floor. An answer on the
wrong side of front and back is measured as its mirror image and counted apart, because telling the two apart depends on
ears and headphones.

## Sound check
Two sounds left and two right, in random order. Passing holds for 7 days on that computer (`valoprac-sound-check-v1`, not
synced). The drill needs it to start from the menu, and today's training includes the drill only with it.

The bands, points and time limits are design judgements. They have not been measured with people.

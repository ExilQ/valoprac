# Angle holding: programs, the spot to hold, adaptive bot

Code: `src/training/hold/` (rounds, review, coaching), `src/engine/rendering/HoldMarks.ts` (marks, display only),
`src/ui/HoldSetup.tsx`, `src/ui/HoldReport.tsx`. How a bot peeks is `HoldPeekController.ts`.

## Replays
Everything new is switched on by optional fields of the `hold` session option (`program`, `level`, `rounds`, `cells`).
Sessions without them run exactly as in 13.23-13.29. `HoldSession` is part of the replay checksum, so state that only
a program uses must stay `undefined` in sessions without it.

## Where to hold
Measured with a scripted player (0.2 s reaction, then a correction that takes longer and lands less exactly the
further the crosshair has to move), 420 rounds per spot over the 10, 14 and 20 m arenas. Not measured with people.

| Metres past the corner | Rounds won | Wide | Shown shoulder first |
|---|---|---|---|
| 0.1 | 72 % | 64 % | 75 % |
| 0.4 | 75 % | 74 % | 70 % |
| 0.7 | 77 % | 86 % | 63 % |
| 1.0 | 76 % | 92 % | 54 % |
| 1.3 | 68 % | 96 % | 43 % |
| 1.6 | 64 % | 87 % | 40 % |

So the spot is 0.8 m at a 0.33 s first shot, scaled by the player's own median first shot within 0.6-1.05 m
(`idealGap`). A round counts as held in the right spot within 35 cm of it and 13 cm of head height.

## Adaptive bot
Seven levels between the four skills (`HOLD_LEVELS`). Two wins in a row raise the level, a loss lowers it, and the
next session starts where the last one ended. The scripted player above wins 80 % on level 1 and 69 % on level 7:
it shoots before most bots can, so for a player this fast the levels change little.

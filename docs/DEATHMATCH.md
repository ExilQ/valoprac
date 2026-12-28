# Deathmatch

Three to five bots that keep coming back, for three or five minutes, in the training list under "여러 명과 싸우기". It uses the 13
tactical maps and the starts of the clutch rounds (`src/training/clutch/clutchStarts.ts`).

## Rules

- The clock (3 or 5 minutes) runs through the whole session, also while the player is down.
- A bot that falls comes back after 3 s: out of the player's view, at least 16 m from the player, at least 6 m from the other bots, and
  with a way to the player. If 40 tries find no such place, the best one tried is used.
- The player comes back after 2 s at the next start. Every start is used once before any comes again, and all bots start anew too.
- A kill gives the player full health (150). Reserve ammunition is unlimited.
- Training settings are borrowed through `borrowSettings`, so the player's own settings come back. The peek retry key does nothing here.

## The bots

`DeathmatchMind` extends the `SquadMind` of the clutch rounds. The bots do not fight each other and do not tell each other anything. A
bot that sets out gets one dated place of the player, off by up to 10 m on each axis; after that it knows only what it sees and hears.
The automatic difficulty counts each kill as a win and each fall as a loss, with one estimate per number of bots (`deathmatch3` to
`deathmatch5`).

## Results

Kills, falls, kills per fall and per minute, longest streak, share of fights against one bot at a time, and whether the player moved after
a kill. The comparison with the last session uses only full sessions with the same number of bots and the same length.

## Replays

The session option `deathmatch` (version 1) holds bots and minutes. Everything else follows from the seed and the map, so changing starts,
waits, distances or bot rules needs a new option version. Without the option neither the simulation nor its checksum changes. There is no
new replay command. A 45 s recording with kills, returns and falls is verified in `src/tests/deathmatch.test.tsx`.

## Measurements

Scripted player (`VirtualClutcher`, stands still), three-minute sessions: 23 to 55 kills, 2 to 7 falls, first contact after 6 to 16 s,
0.1 to 0.23 ms a tick on average. Returning bots, checked on all 13 maps: none in view, nearest 16.0 m, at most 1.2 ms to find a place.
No real player has tried it yet, so the waits and distances are first guesses.

## The training list

`src/ui/trainingList.ts` holds 14 entries. Trainings of one skill share an entry and are chosen inside it; saved results keep their
training. The old map "기존 코너 피킹" (`tactical`) can no longer be chosen: a profile that saved it moves to `complex`, and its
replays still open.

# Today's challenge and its leaderboard (13.48)

Everyone plays the same one-minute task from midnight to midnight in Korea. The
server plays each submitted replay again from its first input, and only a score
that comes out the same goes on the board.

## A run

1. The page asks for a ticket. That uses one of the day's 3 starts, whether or
   not the run is finished. The ticket is signed, works once, for 10 minutes.
2. The player plays 60 s (`CHALLENGE_TASKS`, `src/ranking/challenge.ts`). Task,
   weapon, ruleset and every setting that is not personal are fixed. Since 13.56
   each ticket has its own seed, so where the targets come from is new every
   start and a run cannot be worked out before the ticket.
   Movement keys and weapon changes are off.
3. The page sends the replay (2 MB at most). The server refuses it if less than
   58.5 s have passed since the ticket.
4. One run is checked at a time, 5 s at most. The page shows "checking" until it
   is done. With 20 runs waiting, new starts and files are turned away and the
   page tries again.

Order: score, then accuracy, then the earlier run. Only the best run of a player
counts. The day's task and ruleset are written down once, so a new version of the
site during the day changes nothing.

## What the check finds

`src/ranking/verify.ts` refuses a changed score, input, task, seed or setting,
another ruleset or game version, leaving the spot, a run that was not finished,
a ticket used twice, and a play that was sent before, by anyone. A check that
runs out of time is tried once more with twice as long before it is refused.

It cannot prove that a hand held the mouse. A program that moves the mouse makes
a replay as valid as a person's. `src/ranking/signals.ts` hides runs with signs
of one until the owner has looked: turns that stop dead on a kill, kills faster
than anyone can see and turn, aim always on the exact centre, and kills on an old
picture. A careful program stays under all of these, and a person can trip one.
The page says so.

Also not prevented: a second identity in another browser gives 3 more starts,
up to 30 starts and 30 new nicknames a day from one internet address. Only a
player with a counted run can report.

## What is kept

| What | How long |
| --- | --- |
| Nickname, score, accuracy, time | 30 days |
| Replay of a player's best run of the day, or of one waiting for review | 7 days, 300 MB in total |
| Internet address, only as a hash with a salt of that day | until the day is over; reports keep the hash for up to 30 days, without its salt |
| Hash of the browser's key | with the nickname |

Deletions run at the change of day. The key is made by the browser
(`valoprac-ranking-v1`), is not synced, and is the only way to delete by oneself.
Three reports of a nickname from different addresses hide the name, not the
score. Reports of a score hide nothing and go to the review list.

## Limits of the tests

The thresholds in `signals.ts` come from scripted players. No real player's run
has been measured, so false alarms are possible at first. Checked in a real
browser with software rendering: a run with kills gave the same score on the
server.

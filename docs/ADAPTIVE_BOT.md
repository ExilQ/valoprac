# Adaptive bot

"Automatic" as the bot skill of the 1:1 bot duel (13.42). The bot's difficulty is a number from 0 (easiest skill) to 100 (hardest)
and follows the player's results so that the chance to win stays near 55 %. Hold practice keeps its own seven levels.

## Rules

- The four skills are marks at 0, 33, 67 and 100. Between them reaction, aim speed, acceleration, first-shot error, recoil control and
  tactics are blended together (`resolveDifficultyProfile` in `src/engine/tactical/BotAimMotor.ts`). Nothing goes beyond the hardest skill.
- The player's sliders for the bot's aim do not apply, so a difficulty always means the same bot. Changing `ADAPTIVE_CONTROLS` breaks
  the replays of adaptive sessions.
- The estimate is the coach's `Matchmaker`. It moves the bot only when a round ends, by at most 5 points.
- "Harder" and "Easier" change the win rate to hold by 10 points (30 to 85 %) and move the difficulty at once.
- The first 10 rounds are shown as measuring. A round that was started again, or that saw a fixed skill, does not count. A session
  left without saving changes nothing.
- It works only in the combat mode Gunfight. A challenge link and a real-time 1:1 never use it.
- A saved profile that had chosen a skill other than Normal keeps that skill; everyone else starts with Automatic.

## Replays

The estimate at the start is the session option `adaptive`; everything after that is computed in the simulation. Requests of the player
are replay command 14 (13 belongs to the hearing drill). Without the option neither the simulation nor its checksum changes.

## Storage

`valoprac-adaptive-v1` holds one estimate for each training and is part of the account sync. When two devices differ, the
estimate with more rounds stays. A new training adds its name to `ADAPTIVE_TRAININGS`.

## How well it holds the win rate

Three scripted players (`VirtualDuelist` in `src/tests/support/virtualPlayer.ts`), 100 rounds from Normal, six seeds each. The rate is
the average over rounds 51 to 100:

| Player | Aim error, reaction | Arena | Win rate | Range over seeds | Difficulty after 100 rounds |
|---|---|---|---|---|---|
| Slow | 0.75°, 0.62 s | close | 50 % | 46 to 52 % | 0 to 17 |
| Middle | 0.45°, 0.46 s | pillars | 48 % | 40 to 54 % | 0 to 20 |
| Fast | 0.27°, 0.34 s | pillars | 58 % | 52 to 64 % | 34 to 65 |

The averages are inside 45 to 65 %; two of the 18 runs were not (40 and 44 %). Fifty rounds alone scatter by about 7 points.

Limits seen in the measurement:

- The easiest bot is the floor. The slow player wins only about a third of the rounds against it in the pillar arena, so
  the target cannot be reached there.
- The bot's skill changes the outcome less than the estimate assumes: from 0 to 100 the win rate of one player falls by about 10 to 20
  points, most of it below 67. The difficulty therefore wanders by some points between sessions of equal play.
- Scripted players stand still and are not people. Check the numbers against real records when there are enough.

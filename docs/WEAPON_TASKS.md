# Weapon tasks

One short task for the skill each kind of gun really needs. Menu row: training, aim and shooting, "무기별 과제".

| Task | Guns | Length | Score | Breaks a tie | Also measured |
|---|---|---|---|---|---|
| `sniper` | sniper rifles | 60 s | scoped kills followed by a swap within 1 s | shorter exposure | scope on to shot, accuracy |
| `rifle` | rifles | 60 s | kills | shorter transfer | bullets that struck no target |
| `sidearm` | sidearms | 10 rounds | rounds won | shorter time to kill | distance, first-shot hits |
| `close` | shotguns, SMGs | 10 rounds | rounds won | fewer hits taken | accuracy while moving |

Heavy guns and the knife have no task.

## Rules

- Conditions are in `src/training/weaponTasks/conditions.ts` and carry a number, `WEAPON_TASK_VERSION`. Raise it with any change to a
  task: records under different numbers are kept apart.
- The simulation only behaves differently with the session option `weaponTask` (`version`, `task`, `weapon`). Without it nothing
  changes, so older replays stay valid. `WeaponTaskRun` places the targets, follows the rounds and measures; it is part of the
  replay checksum.
- Settings and gun are borrowed (`startWeaponTask` in `src/app/store.ts`) and come back afterwards. If the player's gun does not fit,
  the task takes another of the player's guns that does, else its own default.
- The gun is locked during a task. The sniper task also allows sidearms and the knife, because swapping away is what it trains.
- Sniper: the next target (20 to 30 m, up for 2.2 s) comes only with the sniper rifle ready, unscoped, at the start.
  A target counts as exposed until the player swaps away, also after a miss.
- Rifle: three targets at a time, 12 to 22 m away and at least 7 degrees apart. A transfer is the time from a kill to the first hit on
  another target of the same group.
- Pistol and close range: rounds against a bot with a rifle on the close duel map. In the close task the bot rushes.
  There is no clock, so a player who only hides can stay in a round for as long as they like.

## Records

`valoprac-weapon-tasks-v1` holds one record for each version, task, gun and (where a bot fights back) bot skill: the best run and the
last 14. A run that was stopped early, or in which a setting that matters was changed, is not entered. The records follow the player's
account; two browsers join to the better best and the runs of both.

## Where tasks are recommended

- The setup page and today's training pick, among the kinds of guns used in at least 15 % of the last 40 sessions, the task not done
  for longest. Today's training adds it once, before the fights.
- The results page offers the task of the gun just used when it was not done for a week.
- The problem coach uses them as routine steps for sniper, pistol, close-range and multi-target problems.

## Measured

Scripted players only, 7 gun and task pairs with 2 seeds each: every run finished, bot fights were decided at 3.3 to 8.8 m, and a run
of ten rounds took 28 to 42 s. Nobody has tuned the distances and time limits against real players yet.

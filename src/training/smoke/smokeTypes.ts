import type {Settings} from '../../engine/types';
import type {AdaptiveTraining} from '../adaptive/adaptive';
import type {SquadRound,SquadRules} from '../squad/SquadRounds';

/** 13.47 smoke and flash: hold the edge of a smoke, shoot what comes out of one, or turn away from a flash and fight (docs/SMOKE_FLASH.md). */
export const SMOKE_TASKS=['edge','exit','flash'] as const;
export type SmokeTask=(typeof SMOKE_TASKS)[number];
export const SMOKE_TITLES:Readonly<Record<SmokeTask,string>>={edge:'연막 가장자리 각 잡기',exit:'연막에서 나오는 적 쏘기',flash:'섬광 피하고 교전'};
export const SMOKE_BOTS=[1,2] as const;
export type SmokeBots=(typeof SMOKE_BOTS)[number];
export const isSmokeTask=(v:unknown):v is SmokeTask=>SMOKE_TASKS.includes(v as SmokeTask);
export const isSmokeBots=(v:unknown):v is SmokeBots=>SMOKE_BOTS.includes(v as SmokeBots);
export const SMOKE_RULES:SquadRules={rounds:10,limit:30,pause:2};
export interface SmokeOptions {readonly version:1;readonly task:SmokeTask;readonly bots:SmokeBots;}
export interface SmokeRound extends SquadRound {
  /** Seconds from the moment the first bot could be seen until the next shot. Null: no shot. Absent: no bot came into view. */
  react?:number|null;
  /** Rounds fired, those that struck no bot, and those of them fired with no bot in view. */
  shots:number;wasted:number;blind:number;
  /** Flash rounds. How much of the flash got into the eyes (0-1), and seconds from it going off until the first shot at a bot in view. Absent: the round ended before it went off. */
  flash?:{exposure:number;answer:number|null};
}
export interface SmokeRecord {version:1;task:SmokeTask;map:string;bots:SmokeBots;rounds:SmokeRound[];}
/** What the screen shows besides the score. */
export interface SmokeLive {task:SmokeTask;/** The last round, once it is over. */last:SmokeRound|null;}
export type FlashSoundKind='throw'|'pop';
export interface FlashSound {kind:FlashSoundKind;time:number;position:{x:number;y:number;z:number};}
/** Every task and number of bots keeps its own automatic difficulty. */
export const smokeTraining=(task:SmokeTask,bots:SmokeBots):AdaptiveTraining=>`${task}${bots}`;
/** What a session needs of the settings. Borrowed: the player's own come back afterwards. */
export const smokeSettings=(map:Settings['practiceMap']):Partial<Settings>=>({practiceMap:map,drill:'none',combatMode:'gunfight',eliminationRule:'damage',exposureEnabled:false,analysisWall:false,
  targetSize:1,targetSpeed:1,behavior:'stationary'});

import type {Settings} from '../../engine/types';
import type {AdaptiveTraining} from '../adaptive/adaptive';
import type {SquadRound,SquadRules} from '../squad/SquadRounds';

/** 13.46 site rounds: hold a site against bots that come in, or take one back (docs/SITE_ROUNDS.md). */
export const SITE_TASKS=['defend','retake'] as const;
export type SiteTask=(typeof SITE_TASKS)[number];
export const SITE_TITLES:Readonly<Record<SiteTask,string>>={defend:'거점 방어',retake:'거점 탈환'};
export const SITE_BOTS={defend:[3,4,5],retake:[2,3]} as const satisfies Record<SiteTask,readonly number[]>;
export const isSiteTask=(v:unknown):v is SiteTask=>SITE_TASKS.includes(v as SiteTask);
export const isSiteBots=(task:SiteTask,v:unknown):v is number=>(SITE_BOTS[task] as readonly unknown[]).includes(v);
/** A round of the defence is won when its time runs out, one of the retake lost. */
export const SITE_RULES:Readonly<Record<SiteTask,SquadRules>>={defend:{rounds:10,limit:60,pause:2},retake:{rounds:10,limit:35,pause:2}};
/** Seconds a bot needs to set the beacon up, and the player to switch it off. */
export const PLANT_TIME=4,DEFUSE_TIME=7;
/** Switched off this far (s), the work is kept when the player lets go. */
export const DEFUSE_KEPT=DEFUSE_TIME/2;
/** How near (m) the beacon the player has to be. */
export const DEFUSE_REACH=1.6;
export interface SiteOptions {readonly version:1;readonly task:SiteTask;readonly bots:number;}
/** How a round ended. Defence: everybody down, time held, set up. Retake: switched off, too late. Both: the player fell. */
export type SiteEnd='clear'|'held'|'planted'|'defused'|'late'|'fell';
export interface SiteRound extends SquadRound {
  end:SiteEnd;
  /** Seconds left on the clock at the end. */
  left:number;
  /** Seconds until a bot first had the player in view or fell. Null: never. */
  contact:number|null;
  /** Defence: which way in the bots took, and whether one of them made noise at the other one. */
  way?:0|1;feint?:boolean;
  /** Defence: seconds from the first bot at the way in until the player looked there. Null: never. Absent: nobody came that far. */
  noticed?:number|null;
  /** Defence: set-ups the player stopped. Retake: times the player had to let go of the beacon. */
  cuts:number;
  /** Retake: seconds from the last bot's fall until the player started on the beacon. Null when bots were left. */
  idle?:number|null;
}
export interface SiteRecord {version:1;task:SiteTask;map:string;bots:number;rounds:SiteRound[];}
/** What the screen shows of the beacon. */
export interface SiteLive {task:SiteTask;/** Share of the set-up or of the switching off that is done. */progress:number;
  /** The player is near enough to switch it off. */near:boolean;/** Somebody is working on it now. */busy:boolean;/** The part that is kept has been reached. */kept:boolean;end:SiteEnd|null;}
/** A sound of the beacon: its own signal, a bot setting it up, or the player switching it off. */
export type SiteSoundKind='signal'|'plant'|'defuse'|'done';
export interface SiteSound {kind:SiteSoundKind;time:number;position:{x:number;y:number;z:number};}
/** Every task and number of bots keeps its own automatic difficulty. */
export const siteTraining=(task:SiteTask,bots:number)=>`${task}${bots}` as AdaptiveTraining;
/** What a session needs of the settings. Borrowed: the player's own come back afterwards. */
export const siteSettings=(map:Settings['practiceMap']):Partial<Settings>=>({practiceMap:map,drill:'none',combatMode:'gunfight',eliminationRule:'damage',exposureEnabled:false,analysisWall:false,
  targetSize:1,targetSpeed:1,behavior:'stationary'});

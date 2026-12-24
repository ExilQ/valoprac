// 13.30: the coach's drills as conditions this site can run. The drill list is the coach's own
// (packages/valoprac-ai); this module turns one into a mode, a weapon and a settings patch.
import {DRILLS,type Drill} from '../../../packages/valoprac-ai/src/coach/drills';
import type {Mode,Settings,WeaponId} from '../../engine/types';
import {MODES} from '../modes/modes';

/** Recorded with the session: which coach drill set its conditions. The values themselves are in the settings. */
export interface DrillOptions {readonly version:1;readonly drill:string}
/** Mean distance (m) of the fixed precision layout; a drill without a distance keeps that layout. */
export const PRECISION_LAYOUT_DISTANCE=24;

export const drillOf=(id:unknown):Drill|undefined=>typeof id==='string'?DRILLS.find(d=>d.id===id):undefined;
export const isDrillId=(id:unknown):id is string=>drillOf(id)!==undefined;

export interface DrillConditions {drill:Drill;mode:Mode;
  /** Undefined keeps the player's own gun (the tracking drills name none). */
  weapon:WeaponId|undefined;
  settings:Partial<Settings>}

/**
 * Every condition the drill depends on is written out, so nothing is left over from the player's
 * last training. Bot skill, sensitivity and the like stay the player's own.
 */
export function drillConditions(id:string):DrillConditions|null{
  const drill=drillOf(id);if(!drill)return null;
  const s=drill.settings,duration=s.duration??60;
  // The coach's "tactical map" means a map whose angles are held by armed bots. Here that is the
  // peeking lab; the old corner map of the same name has no defenders to win or lose against.
  const settings:Partial<Settings>=drill.mode==='free'
    ?{practiceMap:'complex',peekScenario:'free',peekingTimed:true,targetCount:11,combatMode:'gunfight',eliminationRule:'damage',exposureEnabled:true,botRespawn:true,
      botMovement:drill.bot.style==='aggressor'?'closeRush':'off',drill:'none',analysisWall:false,duration}
    :{practiceMap:'range',behavior:s.behavior??'stationary',targetCount:s.targetCount??MODES[drill.mode].count,targetSize:1,
      // Targets run at most as fast as a player, which is 1; the coach's 1.2 means its fastest.
      targetSpeed:Math.min(1,s.targetSpeed??1),
      targetDistance:s.targetDistance??PRECISION_LAYOUT_DISTANCE,drill:'none',analysisWall:false,duration};
  return {drill,mode:drill.mode,weapon:s.weapon,settings};
}

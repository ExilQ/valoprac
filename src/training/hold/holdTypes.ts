import type {HoldSample,PeekKind} from '@valoprac/ai';
import type {SessionData,Settings,WeaponId} from '../../engine/types';
import type {HoldAngle} from './holdArena';

/** 13.23 hold practice: saved data and the option a session starts with. Types and small helpers only, so the
 * menu can use them without loading the simulation or the AI package. */
/** +1: from the left, stepping to the player's right. */
export type HoldDirection=1|-1;
export const holdDirection=(side:Settings['holdSide']):HoldDirection=>side==='left'?1:-1;
export type HoldResult='win'|'loss'|'draw';
export interface HoldRound {index:number;start:number;end:number;result:HoldResult;angle:HoldAngle;side:1|-1;/** Seconds before the bot set off. */wait:number;damageTaken:number;sample:HoldSample;}
/** `direction`: the way the bot steps into the open in every round (absent in 13.23 sessions, which mixed both). */
export interface HoldRecord {version:1;weapon:WeaponId;arena:string;direction?:HoldDirection;rounds:HoldRound[];}
export interface HoldLive {direction?:HoldDirection;round:number;wins:number;losses:number;draws:number;between:boolean;resumeIn:number;last:HoldRound|null;}

/** The bot remembers which ways of coming out beat this player. A session starts from the last rounds, one
 * letter each, oldest first: the way it came out, in capitals when the bot won. 13.25: `side` is the one way the
 * bot steps out in this session; replays recorded before that lack it and keep both. */
export interface HoldOptions {readonly version:1;readonly recent:string;readonly side?:HoldDirection;}
export const HOLD_MEMORY=60;
export const PEEK_CODES:Readonly<Record<PeekKind,string>>={wide:'w',tight:'t',jiggle:'j',quiet:'q',crouch:'c'};
export const HOLD_RECENT=/^[wtjqcWTJQC]{0,60}$/;
export function holdMemory(history:readonly Pick<SessionData,'createdAt'|'hold'>[],side?:HoldDirection):HoldOptions{
  let recent='';
  for(const session of [...history].sort((a,b)=>a.createdAt-b.createdAt))for(const round of session.hold?.rounds??[]){
    const code=PEEK_CODES[round.sample.kind];
    if(code&&round.result!=='draw')recent+=round.result==='loss'?code.toUpperCase():code;
  }
  return{version:1,recent:recent.slice(-HOLD_MEMORY),...(side?{side}:{})};
}

/** Wording shared by the scoreboard and the result. */
export const PEEK_NAMES:Readonly<Record<PeekKind,string>>={wide:'넓게 나오기',tight:'좁게 나오기',jiggle:'어깨만 보였다 나오기',quiet:'조용히 걸어 나오기',crouch:'앉으면서 나오기'};
export const DIRECTION_NAMES={left:'왼쪽에서 오른쪽으로',right:'오른쪽에서 왼쪽으로'} as const;
export const directionName=(d:HoldDirection)=>DIRECTION_NAMES[d===1?'left':'right'];
export const holdSeconds=(v:number|null)=>v===null?'—':`${v.toFixed(2)}초`;
export const holdHeight=(v:number|null)=>v===null?'—':Math.abs(v)<.05?'머리 높이':`${Math.round(Math.abs(v)*100)}cm ${v<0?'낮음':'높음'}`;

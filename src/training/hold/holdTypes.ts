import type {HoldSample,PeekKind} from '@valoprac/ai';
import type {SessionData,WeaponId} from '../../engine/types';
import type {HoldAngle} from './holdArena';

/** 13.23 hold practice: saved data and the option a session starts with. Types and small helpers only, so the
 * menu can use them without loading the simulation or the AI package. */
export type HoldResult='win'|'loss'|'draw';
export interface HoldRound {index:number;start:number;end:number;result:HoldResult;angle:HoldAngle;side:1|-1;/** Seconds before the bot set off. */wait:number;damageTaken:number;sample:HoldSample;}
export interface HoldRecord {version:1;weapon:WeaponId;arena:string;rounds:HoldRound[];}
export interface HoldLive {round:number;wins:number;losses:number;draws:number;between:boolean;resumeIn:number;last:HoldRound|null;}

/** The bot remembers which ways of coming out beat this player. A session starts from the last rounds, one
 * letter each, oldest first: the way it came out, in capitals when the bot won. */
export interface HoldOptions {readonly version:1;readonly recent:string;}
export const HOLD_MEMORY=60;
export const PEEK_CODES:Readonly<Record<PeekKind,string>>={wide:'w',tight:'t',jiggle:'j',quiet:'q',crouch:'c'};
export const HOLD_RECENT=/^[wtjqcWTJQC]{0,60}$/;
export function holdMemory(history:readonly Pick<SessionData,'createdAt'|'hold'>[]):HoldOptions{
  let recent='';
  for(const session of [...history].sort((a,b)=>a.createdAt-b.createdAt))for(const round of session.hold?.rounds??[]){
    const code=PEEK_CODES[round.sample.kind];
    if(code&&round.result!=='draw')recent+=round.result==='loss'?code.toUpperCase():code;
  }
  return{version:1,recent:recent.slice(-HOLD_MEMORY)};
}

/** Wording shared by the scoreboard and the result. */
export const PEEK_NAMES:Readonly<Record<PeekKind,string>>={wide:'넓게 나오기',tight:'좁게 나오기',jiggle:'어깨만 보였다 나오기',quiet:'조용히 걸어 나오기',crouch:'앉으면서 나오기'};
export const holdSeconds=(v:number|null)=>v===null?'—':`${v.toFixed(2)}초`;
export const holdHeight=(v:number|null)=>v===null?'—':Math.abs(v)<.05?'머리 높이':`${Math.round(Math.abs(v)*100)}cm ${v<0?'낮음':'높음'}`;

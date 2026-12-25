import {worstPlace,type FallPlace} from '../clutch/clutchReview';
import type {SmokeRecord} from './smokeTypes';

/** Rounds before the results give advice. */
export const SMOKE_MIN_ROUNDS=5;
/** Up to this much of a flash in the eyes counts as turned away in time. */
export const DODGED=.2;
/** Slower than this (s) is late: from a bot in view to the shot, and from the flash to the first shot at a bot. */
export const LATE_SHOT=.7,LATE_ANSWER=3.5;
export type SmokeAdvice='late'|'blind'|'spread'|'eyes'|'answer'|'place'|'several';
export interface SmokeReview {
  rounds:number;wins:number;winRate:number|null;
  /** Mean seconds from the first bot in view until the shot, and the rounds with a bot in view and no shot. */
  react:number|null;silent:number;
  shots:number;wasted:number;/** Of those: fired with no bot in view. */blind:number;
  /** Flash rounds: flashes that went off, those turned away from in time, how much got into the eyes on average, and mean seconds until the first shot at a bot. */
  flashes:number;dodged:number;exposure:number|null;answer:number|null;
  downs:number;place:FallPlace|null;advice:SmokeAdvice[];
}
const mean=(list:readonly number[])=>list.length?list.reduce((a,b)=>a+b,0)/list.length:null;
const numbers=(list:readonly (number|null|undefined)[])=>list.filter((v):v is number=>typeof v==='number');

export function reviewSmoke({rounds}:Pick<SmokeRecord,'rounds'>):SmokeReview{
  const n=rounds.length,wins=rounds.filter(r=>r.result==='win').length,sum=(of:(r:SmokeRecord['rounds'][number])=>number)=>rounds.reduce((a,r)=>a+of(r),0);
  const shots=sum(r=>r.shots),wasted=sum(r=>r.wasted),blind=sum(r=>r.blind),downs=sum(r=>r.downs.length);
  const times=numbers(rounds.map(r=>r.react)),silent=rounds.filter(r=>r.react===null).length,react=mean(times);
  const flashes=rounds.flatMap(r=>r.flash?[r.flash]:[]),dodged=flashes.filter(f=>f.exposure<=DODGED).length,exposure=mean(flashes.map(f=>f.exposure)),answer=mean(numbers(flashes.map(f=>f.answer)));
  const place=worstPlace(rounds),fights=[...rounds.flatMap(r=>r.downs.map(d=>d.alone)),...rounds.flatMap(r=>r.fall?[r.fall.alone]:[])],found:[SmokeAdvice,number][]=[];
  if(n>=SMOKE_MIN_ROUNDS){
    const late=silent+times.filter(t=>t>LATE_SHOT).length;
    if(late>=3&&late/(times.length+silent)>=.4)found.push(['late',late/n+.1]);
    if(shots>=10&&blind/shots>=.3)found.push(['blind',blind/shots+.2]);
    if(shots>=10&&(wasted-blind)/shots>=.75)found.push(['spread',(wasted-blind)/shots-.2]);
    if(flashes.length>=5&&dodged/flashes.length<.6)found.push(['eyes',1.1-dodged/flashes.length]);
    if(answer!==null&&answer>LATE_ANSWER&&flashes.length>=5)found.push(['answer',Math.min(.8,answer/8)]);
    if(place&&place.count>=3)found.push(['place',place.count/n+.2]);
    const alone=fights.filter(Boolean).length/(fights.length||1);if(fights.length>=6&&alone<.7)found.push(['several',1.1-alone]);
  }
  return{rounds:n,wins,winRate:n?wins/n:null,react,silent,shots,wasted,blind,flashes:flashes.length,dodged,exposure,answer,downs:n?downs/n:0,place,
    advice:found.sort((a,b)=>b[1]-a[1]).slice(0,3).map(([id])=>id)};
}

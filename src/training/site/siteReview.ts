import {worstPlace,type FallPlace} from '../clutch/clutchReview';
import type {SiteRecord,SiteRound} from './siteTypes';

/** Rounds before the results give advice. */
export const SITE_MIN_ROUNDS=5;
/** Looking at the way in this much later (s) than the first bot is late. */
export const LATE_LOOK=1;
export type SiteAdvice='way'|'feint'|'plant'|'late'|'cuts'|'idle'|'place'|'several';
export interface SiteReview {
  rounds:number;wins:number;winRate:number|null;
  /** Mean seconds until the first fight, over the rounds that had one. */
  contact:number|null;
  /** Defence: mean seconds from the first bot at the way in until the player looked there, and how often they never did. */
  noticed:number|null;missed:number;arrivals:number;
  /** Defence: rounds of each way in. Rounds with noise on the wrong side, and those of them that were won. */
  ways:[number,number];feints:number;feintsWon:number;
  /** Mean seconds left on the clock in the rounds that were won. */
  left:number|null;
  /** Set-ups the player stopped, or times the player had to let go of the beacon. */
  cuts:number;
  /** Retake: mean seconds from the last bot's fall until the player started on the beacon. */
  idle:number|null;
  /** Rounds lost to a finished set-up, or to the clock. */
  tooLate:number;
  downs:number;place:FallPlace|null;advice:SiteAdvice[];
}
const mean=(list:readonly number[])=>list.length?list.reduce((a,b)=>a+b,0)/list.length:null;
const numbers=(list:readonly (number|null|undefined)[])=>list.filter((v):v is number=>typeof v==='number');

export function reviewSite({task,rounds}:Pick<SiteRecord,'task'|'rounds'>):SiteReview{
  const n=rounds.length,won=rounds.filter(r=>r.result==='win'),lost=rounds.filter(r=>r.result!=='win'),defend=task==='defend';
  // Bots that all fell on their way never came to the way in, and there was nothing to notice.
  const late=(r:SiteRound)=>r.noticed===null||(r.noticed??0)>LATE_LOOK,arrived=rounds.filter(r=>r.noticed!==undefined);
  const noticed=numbers(rounds.map(r=>r.noticed)),idle=numbers(rounds.map(r=>r.idle)),feint=rounds.filter(r=>r.feint),plain=defend?rounds.filter(r=>!r.feint):[];
  const downs=rounds.flatMap(r=>r.downs),fights=[...downs.map(d=>d.alone),...rounds.flatMap(r=>r.fall?[r.fall.alone]:[])];
  const cuts=rounds.reduce((sum,r)=>sum+r.cuts,0),place=worstPlace(rounds),tooLate=rounds.filter(r=>r.end==='planted'||r.end==='late').length;
  const rate=(list:readonly SiteRound[])=>list.length?list.filter(r=>r.result==='win').length/list.length:0,found:[SiteAdvice,number][]=[];
  if(n>=SITE_MIN_ROUNDS){
    const slow=lost.filter(r=>defend&&late(r)).length;
    if(defend&&lost.length>=3&&slow/lost.length>=.5)found.push(['way',slow/n+.1]);
    if(feint.length>=3&&plain.length>=2&&rate(plain)-rate(feint)>=.3)found.push(['feint',rate(plain)-rate(feint)+.2]);
    if(tooLate>=2)found.push([defend?'plant':'late',tooLate/n+.3]);
    if(!defend&&cuts>=3)found.push(['cuts',Math.min(1,cuts/n)]);
    const wait=mean(idle);if(!defend&&wait!==null&&idle.length>=2&&wait>2.5)found.push(['idle',Math.min(.8,wait/8)]);
    if(place&&place.count>=3)found.push(['place',place.count/n+.2]);
    const alone=fights.filter(Boolean).length/(fights.length||1);if(fights.length>=6&&alone<.7)found.push(['several',1.1-alone]);
  }
  return{rounds:n,wins:won.length,winRate:n?won.length/n:null,contact:mean(numbers(rounds.map(r=>r.contact))),noticed:mean(noticed),missed:arrived.filter(r=>r.noticed===null).length,
    arrivals:arrived.length,
    ways:[rounds.filter(r=>r.way===0).length,rounds.filter(r=>r.way===1).length],feints:feint.length,feintsWon:feint.filter(r=>r.result==='win').length,left:mean(won.map(r=>r.left)),cuts,
      idle:mean(idle),tooLate,
    downs:n?downs.length/n:0,place,advice:found.sort((a,b)=>b[1]-a[1]).slice(0,3).map(([id])=>id)};
}

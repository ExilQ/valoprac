import type {SquadRound} from '../squad/SquadRounds';
import type {ClutchRecord} from './clutchTypes';

/** Rounds before the results give advice. */
export const CLUTCH_MIN_ROUNDS=5;
/** Falls this near each other (m) count as one place. */
const PLACE=6;
export interface FallPlace {x:number;z:number;count:number;}
export type ClutchAdvice='several'|'stayed'|'place'|'time'|'first';
export interface ClutchReview {
  rounds:number;wins:number;losses:number;timeouts:number;winRate:number|null;
  /** Bots taken out per round. */
  downs:number;
  /** Share of the fights that were against one bot at a time: every bot taken out, and every fall. */
  alone:number|null;fights:number;
  /** Seconds a round in view of two or more bots at once. */
  many:number;
  /** Share of the kills after which the player left the spot before the next bot saw them. */
  moved:number|null;chances:number;
  /** The place fallen at most often, when it is more than once. */
  place:FallPlace|null;
  /** At most three, the most telling first. */
  advice:ClutchAdvice[];
}
const share=(list:readonly boolean[])=>list.length?list.filter(Boolean).length/list.length:null;

/** The place with the most falls around it. */
export function worstPlace(rounds:readonly SquadRound[]):FallPlace|null{
  const falls=rounds.flatMap(r=>r.fall?[r.fall]:[]);let best:typeof falls=[];
  for(const f of falls){const near=falls.filter(o=>Math.hypot(o.x-f.x,o.z-f.z)<=PLACE);if(near.length>best.length)best=near;}
  if(best.length<2)return null;
  const mean=(key:'x'|'z')=>best.reduce((sum,f)=>sum+f[key],0)/best.length;
  return{x:mean('x'),z:mean('z'),count:best.length};
}
export function reviewClutch({rounds}:Pick<ClutchRecord,'rounds'>):ClutchReview{
  const n=rounds.length,count=(result:SquadRound['result'])=>rounds.filter(r=>r.result===result).length;
  const downs=rounds.flatMap(r=>r.downs),fights=[...downs.map(d=>d.alone),...rounds.flatMap(r=>r.fall?[r.fall.alone]:[])];
  const moves=downs.flatMap(d=>d.moved===null?[]:[d.moved]),alone=share(fights),moved=share(moves),place=worstPlace(rounds),losses=count('loss'),timeouts=count('timeout');
  const early=rounds.filter(r=>r.result==='loss'&&!r.downs.length).length;
  const found:[ClutchAdvice,number][]=[];
  if(n>=CLUTCH_MIN_ROUNDS){
    if(alone!==null&&fights.length>=6&&alone<.75)found.push(['several',1.2-alone]);
    if(moved!==null&&moves.length>=4&&moved<.5)found.push(['stayed',.9-moved]);
    if(place&&place.count>=3)found.push(['place',place.count/n+.2]);
    if(timeouts>=2)found.push(['time',timeouts/n+.3]);
    if(losses>=4&&early/losses>=.5)found.push(['first',early/n]);
  }
  return{rounds:n,wins:count('win'),losses,timeouts,winRate:n?count('win')/n:null,downs:n?downs.length/n:0,alone,fights:fights.length,
    many:n?rounds.reduce((sum,r)=>sum+r.many,0)/n:0,moved,chances:moves.length,place,advice:found.sort((a,b)=>b[1]-a[1]).slice(0,3).map(([id])=>id)};
}

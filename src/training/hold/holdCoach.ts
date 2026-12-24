import type {Settings} from '../../engine/types';
import {ANGLE_NAMES,PEEK_NAMES,type HoldCue,type HoldRecord,type HoldRound} from './holdTypes';
import type {HoldAngle} from './holdArena';
import type {PeekKind} from '@valoprac/ai';

/** Hold practice: the verdict on single rounds, a set as a few numbers, and what to train next. No simulation
 * or AI package code here, so the scoreboard, the marks in the arena and the result can all use it. */
/** Metres past the corner to wait at, for a first shot after GAP_SHOT seconds. Measured with a scripted player over
 * 420 rounds per spot at 10, 14 and 20 m: it won most from .7 to 1 m. Closer loses to wide swings, further to a shown
 * shoulder (docs/HOLD_PRACTICE.md). */
export const DEFAULT_GAP=.8,GAP_SHOT=.33;
/** How far from the ideal spot (m) the crosshair may wait and still count as placed. */
export const GAP_TOLERANCE=.35,HEIGHT_TOLERANCE=.13;
const OWN_ROUNDS=5,RECENT=20,ELSEWHERE=1.5,MOVING=.65,SLOW=.45;
const median=(v:number[])=>{if(!v.length)return null;const s=[...v].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
/** Where this player should wait: further out the longer their first shot takes, as the bot gets further meanwhile. */
export function idealGap(rounds:readonly HoldRound[]):number{
  const shots=rounds.slice(-RECENT).flatMap(r=>r.sample.shot?[r.sample.shot.after]:[]);
  return shots.length<OWN_ROUNDS?DEFAULT_GAP:Math.max(.6,Math.min(1.05,DEFAULT_GAP*median(shots)!/GAP_SHOT));
}
export const placed=(r:HoldRound,ideal:number)=>!!r.sample.held&&Math.abs(r.sample.held.gap-ideal)<=GAP_TOLERANCE&&Math.abs(r.sample.held.height)<=HEIGHT_TOLERANCE;
/** The one thing to change after a round: what went wrong first, in the order it happened. */
export function roundCue(r:HoldRound,ideal:number):HoldCue{
  const {held,shot,early}=r.sample,cue=(id:HoldCue['id'],value=0):HoldCue=>({id,good:id==='good',value});
  if(early>0)return cue('early',early);
  if(!held)return cue('unseen');
  if(Math.abs(held.gap)>ELSEWHERE)return cue('elsewhere',held.gap);
  if(Math.abs(held.height)>HEIGHT_TOLERANCE)return cue(held.height<0?'low':'high',Math.abs(held.height));
  const off=held.gap-ideal;if(Math.abs(off)>GAP_TOLERANCE)return cue(off<0?'hugging':'wide',Math.abs(off));
  if(shot&&shot.speed>MOVING)return cue('moving',shot.speed);
  if(shot&&shot.after>SLOW)return cue('slow',shot.after);
  return cue('good');
}
export function placedStreak(rounds:readonly HoldRound[]):number{
  const ideal=idealGap(rounds);let n=0;for(let i=rounds.length-1;i>=0&&placed(rounds[i],ideal);i--)n++;return n;
}

export interface HoldSummary {rounds:number;winRate:number|null;/** Share of rounds whose crosshair waited in the right place. */placed:number|null;
  toShot:number|null;head:number|null;perMinute:number|null;/** Two bots: seconds to the second. */follow:number|null;level:number|null;}
export function holdSummary(record:HoldRecord):HoldSummary{
  const {rounds}=record,fought=rounds.filter(r=>r.result!=='draw'),held=rounds.filter(r=>r.sample.held),shots=rounds.flatMap(r=>r.sample.shot?[r.sample.shot]:[]);
  const ideal=idealGap(rounds),share=(n:number,of:number)=>of?n/of:null,time=rounds.length>1?rounds.at(-1)!.end-rounds[0].start:0;
  return{rounds:rounds.length,winRate:share(fought.filter(r=>r.result==='win').length,fought.length),placed:share(held.filter(r=>placed(r,ideal)).length,held.length),
    toShot:median(shots.map(s=>s.after)),head:share(shots.filter(s=>s.head).length,shots.length),perMinute:time>0?rounds.length/time*60:null,
    follow:median(rounds.flatMap(r=>r.follow===undefined?[]:[r.follow])),level:record.level??null};
}
export interface HoldCell {angle:HoldAngle;kind:PeekKind;fought:number;won:number;}
/** Win rate for every angle and way out that was played. */
export function holdCells(records:readonly HoldRecord[]):HoldCell[]{
  const cells=new Map<string,HoldCell>();
  for(const {rounds} of records)for(const {angle,result,sample:{kind}} of rounds){
    if(result==='draw')continue;
    const key=angle+kind,c=cells.get(key)??{angle,kind,fought:0,won:0};c.fought++;if(result==='win')c.won++;cells.set(key,c);
  }
  return[...cells.values()];
}
export interface HoldStep {id:'learn'|'weak'|'fast'|'double'|'mixed'|'repeat';patch:Partial<Settings>;reason:string;}
/** What to train next, from this set and the ones before it; null until there are enough rounds. */
export function nextHoldStep(record:HoldRecord,earlier:readonly HoldRecord[]=[]):HoldStep|null{
  const s=holdSummary(record),pct=(v:number)=>`${Math.round(v*100)}%`;
  if(s.rounds<8)return null;
  if(s.placed!==null&&s.placed<.5)
    return{id:'learn',patch:{holdProgram:'learn'},reason:`조준선이 알맞은 자리에 있던 라운드가 ${pct(s.placed)}입니다. 자리를 보면서 먼저 익히세요.`};
  const weak=holdCells([...earlier.slice(0,4),record]).filter(c=>c.fought>=4&&c.won/c.fought<=.4).sort((a,b)=>a.won/a.fought-b.won/b.fought||b.fought-a.fought)[0];
  if(weak&&record.program!=='weak')
    return{id:'weak',patch:{holdProgram:'weak'},reason:`${ANGLE_NAMES[weak.angle]}에서 ‘${PEEK_NAMES[weak.kind]}’에 진 라운드가 ${weak.fought}라운드 중 ${weak.fought-weak.won}라운드입니다. 이 조합을 모아서 연습하세요.`};
  if(s.toShot!==null&&s.toShot>.45&&record.program!=='fast')
    return{id:'fast',patch:{holdProgram:'fast'},reason:`자리는 잡혔지만 첫 발까지 ${s.toShot.toFixed(2)}초 걸립니다. 짧은 라운드를 많이 반복하세요.`};
  if((s.winRate??0)>=.55){
    if(record.arena!=='hold-mixed')return{id:'mixed',patch:{holdProgram:'match',practiceMap:'hold-mixed'},reason:'같은 거리에서는 안정적입니다. 거리와 높이가 바뀌는 각으로 넘어가세요.'};
    if(record.program!=='double')return{id:'double',patch:{holdProgram:'double'},reason:'한 명은 잘 잡습니다. 이어서 나오는 두 번째 봇까지 잡아 보세요.'};
  }
  return{id:'repeat',patch:{},reason:'같은 조건으로 한 세트 더 하면서 자리와 첫 발을 굳히세요.'};
}

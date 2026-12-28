import {Matchmaker,type MatchmakerState} from '../../../packages/valoprac-ai/src/bot/matchmaker';
import type {Settings} from '../../engine/types';

/** 13.42 adaptive bot: a difficulty of 0 (easiest skill) to 1 (hardest) that keeps the player's win chance near the
 * target. It changes when a round ends, by at most ADAPTIVE_STEP, or at once when the player asks. The estimate is
 * the coach's; everything here runs inside the simulation, so a replay reproduces it from the session option. */
export const ADAPTIVE_TARGET=.55;
export const ADAPTIVE_STEP=.05;
/** Rounds before the estimate is shown as one. */
export const ADAPTIVE_MEASURING=10;
/** Trainings that keep an estimate of their own. */
export const ADAPTIVE_TRAININGS=['duel','clutch2','clutch3','clutch4','defend3','defend4','defend5','retake2','retake3','edge1','edge2','exit1','exit2','flash1','flash2',
  'deathmatch3','deathmatch4','deathmatch5'] as const;
export type AdaptiveTraining=(typeof ADAPTIVE_TRAININGS)[number];
export type AdaptiveDirection='harder'|'easier';
export interface AdaptiveOptions {readonly version:1;readonly training:AdaptiveTraining;readonly state:Readonly<MatchmakerState>;}
export interface AdaptiveRound {/** Difficulty of the bot that was fought. */difficulty:number;result:'win'|'loss';}
export interface AdaptiveRecord {
  version:1;training:AdaptiveTraining;
  /** Difficulty and counted rounds when the session started. */
  from:number;before:number;
  /** Counted rounds of this session, oldest first. */
  rounds:AdaptiveRound[];
  /** What the next session starts from. */
  state:MatchmakerState;
}
export interface AdaptiveLive {difficulty:number;target:number;fights:number;/** The bot of this session follows the estimate right now. */active:boolean;harder:boolean;easier:boolean;}

const LIMITS=[.3,.85] as const,STATE_KEYS=6,ROUND_LIMIT=1000;
export const isAdaptiveTraining=(v:unknown):v is AdaptiveTraining=>ADAPTIVE_TRAININGS.includes(v as AdaptiveTraining);
/** A saved estimate, or null when it is not exactly one. */
export function readAdaptiveState(raw:unknown):MatchmakerState|null{
  if(!raw||typeof raw!=='object'||Object.keys(raw).length!==STATE_KEYS)return null;
  const state=Matchmaker.read(raw);
  return state&&Object.keys(state).every(key=>Object.hasOwn(raw,key))&&state.targetWinRate>=LIMITS[0]-1e-9&&state.targetWinRate<=LIMITS[1]+1e-9?state:null;
}
/** A new player starts at the skill chosen so far. */
export function firstAdaptiveState(skill:Settings['defenderSkill']):MatchmakerState{
  return new Matchmaker({targetWinRate:ADAPTIVE_TARGET,initialDifficulty:{beginner:0,normal:1/3,advanced:2/3,expert:1}[skill]}).snapshot();
}
const restore=(state:Readonly<MatchmakerState>)=>Matchmaker.restore({...state},{maxStep:ADAPTIVE_STEP});
/** How far below the player's strength the bot has to be for a win rate, at the estimate's present doubt. */
const margin=(m:Matchmaker,rate:number)=>{const p=m.winChance(0,.1),slope=Math.log(p/(1-p))/.1;return Math.log(rate/(1-rate))/slope;};
/** Whether a request in this direction would still change the bot. */
export function canShift(state:Readonly<MatchmakerState>,direction:AdaptiveDirection){
  return direction==='harder'?state.targetWinRate>LIMITS[0]+1e-9&&state.difficulty<1:state.targetWinRate<LIMITS[1]-1e-9&&state.difficulty>0;
}
/** The player asks for a harder or easier bot: the win rate to hold changes, and the difficulty follows at once. */
function shift(m:Matchmaker,direction:AdaptiveDirection){
  if(!canShift(m,direction))return false;
  const before=margin(m,m.targetWinRate),after=margin(m,m.shiftTarget(direction));
  m.difficulty=Math.max(0,Math.min(1,m.difficulty+before-after));
  return true;
}
export function shifted(state:Readonly<MatchmakerState>,direction:AdaptiveDirection):MatchmakerState{const m=restore(state);shift(m,direction);return m.snapshot();}

/** The adaptive bot of one session. */
export class AdaptiveBot {
  private readonly estimate:Matchmaker;private readonly from:number;private readonly before:number;private readonly rounds:AdaptiveRound[]=[];
  private readonly training:AdaptiveTraining;
  /** False while the player plays a fixed skill; a round that saw one does not count. */
  private active=true;private counts=true;
  constructor(options:AdaptiveOptions){this.training=options.training;this.estimate=restore(options.state);this.from=this.estimate.difficulty;this.before=this.estimate.fights;}
  get difficulty(){return this.active?this.estimate.difficulty:undefined;}
  setActive(active:boolean){this.active=active;if(!active)this.counts=false;}
  begin(){this.counts=this.active;}
  finish(result:AdaptiveRound['result']){
    if(!this.counts)return;
    this.counts=false;
    if(this.rounds.length<ROUND_LIMIT)this.rounds.push({difficulty:this.estimate.difficulty,result});
    this.estimate.record(result);
  }
  shift(direction:AdaptiveDirection){return this.active&&shift(this.estimate,direction);}
  live():AdaptiveLive{const {difficulty,targetWinRate:target,fights}=this.estimate;
    return{difficulty,target,fights,active:this.active,harder:canShift(this.estimate,'harder'),easier:canShift(this.estimate,'easier')};}
  snapshot():AdaptiveRecord{return{version:1,training:this.training,from:this.from,before:this.before,rounds:this.rounds.map(r=>({...r})),state:this.estimate.snapshot()};}
}

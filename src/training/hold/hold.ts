import {PEEK_KINDS,PeekPlanner,SeededRandom,type HoldSample,type PeekKind} from '@valoprac/ai';
import type {ShotEvent,Vec3,WeaponId} from '../../engine/types';
import {idealGap,placedStreak,roundCue} from './holdCoach';
import {holdArena,sightLimit,type HoldArena,type HoldEdge} from './holdArena';
import {ANGLE_CODES,HOLD_LEVELS,PEEK_CODES,type HoldDrill,type HoldLive,type HoldOptions,type HoldRecord,type HoldResult,type HoldRound} from './holdTypes';

/**
 * 13.23 hold practice: the player waits with the crosshair on an angle and one bot comes out, at a moment and in
 * a way that change every round. The side it comes from is known (13.25: fixed for the session, chosen by the player). This module plans the rounds and measures how the angle was held.
 * How the bot comes out is chosen by the peek planner of the AI package, which learns from who won; carrying it
 * out is HoldPeekController (engine/tactical), and everything about aiming and shooting is the usual defender AI.
 */
export const HOLD_ROUND_PAUSE=1.6;
/** Seconds the bot waits before it sets off: mostly soon, sometimes long, never a moment to count down to. */
const WAIT_MIN=1.6,WAIT_MEAN=1.8,WAIT_MAX=7;
/** The same three numbers for the other programs, and the pause after a round. */
const PACE:Readonly<Record<HoldDrill,readonly [min:number,mean:number,max:number,pause:number]>>={
  learn:[1,.9,3,HOLD_ROUND_PAUSE],fast:[.7,.5,2.4,.9],weak:[1,.9,3.5,1.3],double:[1.2,1.2,5,HOLD_ROUND_PAUSE]};
/** Learning starts with the two plainest ways out; two bots in a row use the ones that keep them moving. */
const LEARN_ROUNDS=8,PLAIN:readonly PeekKind[]=['wide','tight'],PAIR:readonly PeekKind[]=['wide','tight','crouch'];
/** Seconds the second bot follows after the first, and metres it waits behind it. */
const FOLLOW=[.35,1.5] as const,BEHIND=1.1;
/** A lost round comes back after this many others; wins in a row that raise an adaptive bot's level. */
const RETRY_AFTER=2,RETRY_MAX=4,WINS_UP=2;
/** A round nobody has won this long (s) after the bot set off is a draw. */
export const HOLD_TIME_LIMIT=10;
/** How often (s) the bot refreshes its idea of where the player started, and how far off (m) it may be. */
const BRIEF_EVERY=2;
export const BRIEF_SPREAD=.8;
const STAND_OFFSET=1.2,WALL_CLEARANCE=.5,TRACK_SECONDS=1.2,TRACK_EVERY=4,SWEEP_TICKS=30,DEG=Math.PI/180;

export interface HoldPlan {edge:HoldEdge;kind:PeekKind;setOffAt:number;wait:number;player:Vec3;yaw:number;pitch:number;from:Vec3;to:Vec3;
  /** Metres along the way the bot may go when it still has not found the player. */reach:number;seed:number;
  /** Two bots: the one that follows. */second?:Pick<HoldPlan,'kind'|'setOffAt'|'from'|'to'|'seed'>;}
/** What the recorder reads each tick (a narrow view of the simulation). */
export interface HoldWorld {time:number;dt:number;eye:Vec3;view:Vec3;speed:number;head:Vec3;
  /** Line of sight from the player's eye to the bot's head. */sees:boolean;health:number;/** Two bots: the second one's head is in view. */seesSecond?:boolean;}
const r3=(v:number)=>Math.round(v*1000)/1000,clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));

export class HoldSession {
  readonly record:HoldRecord;plan!:HoldPlan;
  private readonly arena:HoldArena;private readonly planner=new PeekPlanner();private readonly rng:SeededRandom;
  private start=0;private endedAt:number|null=null;private wins=0;private losses=0;private draws=0;
  private sample_!:HoldSample;private seen=false;private seenAt:number|null=null;private standing=1.68;private speed=0;private health=150;
  private previous:Vec3|null=null;private sweeps:number[]=[];private ticks=0;private briefedAt=-Infinity;
  // Only the programs use these. They stay undefined otherwise: this state is part of the replay checksum.
  private readonly program?:HoldDrill;private level?:number;private streak?:number;private cells?:Record<string,[lost:number,fought:number]>;
  private retries?:{cell:string;due:number}[];private secondSeenAt?:number;private firstDownAt?:number;
  constructor(course:{id:string;rows:readonly string[];cell:number;height?:number;holdDepth?:readonly [number,number]},seed:number,weapon:WeaponId,options?:HoldOptions){
    this.arena=holdArena(course);this.rng=new SeededRandom(seed);this.record={version:1,weapon,arena:course.id,...(options?.side?{direction:options.side}:{}),rounds:[]};
    for(const code of options?.recent??''){const kind=PEEK_KINDS.find(k=>PEEK_CODES[k]===code.toLowerCase());if(kind)this.planner.record(kind,code!==code.toLowerCase());}
    if(options?.program){this.program=options.program;this.record.program=options.program;}
    if(options?.rounds)this.record.goal=options.rounds;
    if(options?.level){this.level=options.level;this.streak=0;this.record.level=options.level;}
    if(options?.program==='weak'){this.cells={};this.retries=[];const past=options.cells??'';
      for(let i=0;i+1<past.length;i+=2)this.score(past[i]+past[i+1].toLowerCase(),past[i+1]!==past[i+1].toLowerCase());}
  }
  /** Seconds between a round and the next. */
  get pause(){return this.program?PACE[this.program][3]:HOLD_ROUND_PAUSE;}
  /** All rounds of the session have been played. */
  get done(){return this.record.goal!==undefined&&this.endedAt!==null&&this.record.rounds.length>=this.record.goal;}
  /** Skill of the bot this round (adaptive sessions). */
  get skill(){return this.level===undefined?null:HOLD_LEVELS[this.level-1];}
  /** The bot has not come into view yet. */
  get waiting(){return this.endedAt===null&&this.seenAt===null;}
  get headHeight(){return this.standing;}
  private score(cell:string,lost:boolean){const c=this.cells![cell]??=[0,0];for(const v of Object.values(this.cells!)){v[0]*=.97;v[1]*=.97;}c[1]++;if(lost)c[0]++;}
  /** Weak-spot program: a lost round that is due again, else a corner and way out weighted by how often they beat the player. */
  private pickWeak():{edge:HoldEdge;kind:PeekKind}{
    const {rng,arena:{edges},record:{direction,rounds}}=this,open=direction?edges.filter(e=>e.side===direction):edges;
    const options=[...new Set(open.map(e=>e.angle))].flatMap(angle=>PEEK_KINDS.map(kind=>({angle,kind,cell:ANGLE_CODES[angle]+PEEK_CODES[kind]})));
    const due=this.retries!.findIndex(r=>r.due<=rounds.length);let pick=due<0?undefined:options.find(o=>o.cell===this.retries![due].cell);
    if(due>=0)this.retries!.splice(due,1);
    if(!pick){
      const weight=(cell:string)=>{const [lost,fought]=this.cells![cell]??[0,0];const rate=(lost+.5)/(fought+1);return rate*rate+.04;};
      let left=rng.next()*options.reduce((sum,o)=>sum+weight(o.cell),0);pick=options.find(o=>(left-=weight(o.cell))<=0)??options[0];
    }
    const {angle,kind}=pick;return{edge:rng.pick(open.filter(e=>e.angle===angle)),kind};
  }
  /** Plans and starts the next round (also after a manual restart, which drops the unfinished one). */
  begin(time:number):HoldPlan{
    const {rng,arena,program}=this,weak=program==='weak'?this.pickWeak():null,edge=weak?.edge??this.pickEdge();
    const kinds=program==='double'?PAIR:program==='learn'&&this.record.rounds.length<LEARN_ROUNDS?PLAIN:PEEK_KINDS;
    const [least,mean,most]=program?PACE[program]:[WAIT_MIN,WAIT_MEAN,WAIT_MAX];
    const kind=weak?.kind??this.planner.choose(rng,kinds),wait=Math.min(most,least+rng.exponential(mean)),lane=arena.lane;
    const player={x:clamp(edge.stand+rng.range(-STAND_OFFSET,STAND_OFFSET),edge.left+.8,edge.right-.8),y:0,z:arena.starts?rng.range(...arena.starts):arena.start};
    // The view opens near the angle but never on it: putting the crosshair there is the first half of the exercise.
    const yaw=-Math.atan2(edge.stand-player.x,player.z-arena.near)+(rng.chance(.5)?1:-1)*rng.range(7,16)*DEG,pitch=-rng.range(3,11)*DEG,floor=edge.floor??0;
    // How far back it waits varies too, so counting its steps does not give the moment away.
    const back=rng.range(1.3,Math.min(3.2,edge.cover-.5)),room=edge.open-WALL_CLEARANCE;
    const out=Math.min(room,Math.max(0,sightLimit(edge,arena,player,lane))+rng.range(1.1,2.4)),at=(d:number)=>({x:edge.x+edge.side*d,y:floor,z:lane});
    this.plan={edge,kind,wait,setOffAt:time+wait,player,yaw,pitch,from:at(-back),to:at(out),reach:back+room,seed:Math.floor(rng.next()*4294967296)};
    if(program==='double'){
      // The second one stops short of the first or swings past it, so the two heads are never in one place.
      const kind=rng.pick(PAIR),further=out+(rng.chance(.5)?1:-1)*rng.range(.7,1.2);
      this.plan.second={kind,setOffAt:time+wait+rng.range(...FOLLOW),from:at(-Math.min(edge.cover-.4,back+BEHIND)),to:at(clamp(further,.6,room)),seed:Math.floor(rng.next()*4294967296)};
      this.secondSeenAt=undefined;this.firstDownAt=undefined;
    }
    this.start=time;this.endedAt=null;this.seen=false;this.seenAt=null;this.previous=null;this.sweeps=[];this.briefedAt=-Infinity;this.health=150;
    this.sample_={outcome:'draw',kind,held:null,head:[],shot:null,early:0,sweep:0};
    return this.plan;
  }
  /** With a set direction, one of the corners the bot leaves that way; else (13.23 replays) any booth, then a side of it. */
  private pickEdge(){
    const {rng,arena:{edges},record:{direction}}=this;if(direction)return rng.pick(edges.filter(e=>e.side===direction));
    const booth=Math.floor(rng.next()*(1+Math.max(...edges.map(e=>e.booth))));return rng.pick(edges.filter(e=>e.booth===booth));
  }
  /** Head height of the standing bot, measured on the model once it has been placed. */
  setStanding(height:number){this.standing=height;}
  get between(){return this.endedAt!==null;}
  timedOut(time:number){return this.endedAt===null&&time>(this.plan.second??this.plan).setOffAt+HOLD_TIME_LIMIT;}
  /** True when the bot should be told again where the player started: from the moment it sets off. */
  briefDue(time:number){if(this.endedAt!==null||time<this.plan.setOffAt||time<this.briefedAt+BRIEF_EVERY)return false;this.briefedAt=time;return true;}
  sample(w:HoldWorld){
    this.speed=w.speed;this.health=w.health;if(this.endedAt!==null)return;
    const s=this.sample_,p=this.previous;
    if(p){this.sweeps.push(Math.hypot(w.view.x-p.x,w.view.y-p.y,w.view.z-p.z)/w.dt);if(this.sweeps.length>SWEEP_TICKS)this.sweeps.shift();}
    this.previous={...w.view};
    // A later appearance (after a jiggle) counts only if the player had not shot at the first.
    if(w.sees&&!this.seen&&!s.shot){
      this.seenAt=w.time;this.ticks=0;s.head=[];s.sweep=r3(this.sweeps.length?this.sweeps.reduce((a,b)=>a+b,0)/this.sweeps.length:0);
      s.held={gap:r3(this.gap(w.eye,w.view,w.head.z)),height:r3(w.eye.y+w.view.y/Math.max(.05,Math.hypot(w.view.x,w.view.z))*Math.hypot(w.head.x-w.eye.x,w.head.z-w.eye.z)-this.standing)};
    }
    this.seen=w.sees;if(w.seesSecond)this.secondSeenAt??=w.time;
    if(this.seenAt!==null&&w.time-this.seenAt<=TRACK_SECONDS&&this.ticks++%TRACK_EVERY===0)
      (s.head as [number,number][]).push([r3(w.time-this.seenAt),r3(this.gap(w.eye,{x:w.head.x-w.eye.x,y:0,z:w.head.z-w.eye.z},w.head.z))]);
  }
  /** Metres past the corner, at depth z, of a line of sight, from where the wall itself stops hiding that depth. */
  private gap(eye:Vec3,view:Vec3,z:number){
    const {edge}=this.plan;if(view.z>-1e-3||eye.z<=this.arena.near)return 9;
    return clamp((eye.x+view.x/view.z*(z-eye.z)-edge.x)*edge.side-sightLimit(edge,this.arena,eye,z),-9,9);
  }
  shot(s:ShotEvent){
    if(this.endedAt!==null)return;
    const sample=this.sample_;if(this.seenAt===null){if(this.secondSeenAt===undefined)sample.early++;return;}
    // The review calls a first shot moving from .65 m/s; here it is moving when the weapon added movement error.
    const moving=(s.spread?.movement??0)>.01;
    sample.shot??={after:r3(Math.max(0,s.timestamp-this.seenAt)),head:s.hit==='head',speed:r3(moving?Math.max(.7,this.speed):Math.min(.6,this.speed))};
  }
  /** One of two bots is down and the other still stands. */
  oneDown(time:number){this.firstDownAt??=time;}
  botKilled(time:number){this.finish('win',time);}
  playerKilled(time:number){this.finish('loss',time);}
  finish(result:HoldResult,time:number){
    if(this.endedAt!==null)return;
    const {plan}=this,sample={...this.sample_,outcome:result};this.endedAt=time;
    if(result==='win')this.wins++;else if(result==='loss')this.losses++;else this.draws++;
    if(result!=='draw')this.planner.record(plan.kind,result==='loss');
    const level=this.level;if(result!=='draw')this.learn(result==='loss');
    const round:HoldRound={index:this.record.rounds.length,start:this.start,end:time,result,angle:plan.edge.angle,side:plan.edge.side,
      wait:r3(plan.wait),damageTaken:clamp(150-this.health,0,150),sample};
    if(result==='win'&&this.firstDownAt!==undefined)round.follow=r3(time-Math.max(this.firstDownAt,this.secondSeenAt??0));
    if(level!==undefined)round.level=level;
    this.record.rounds.push(round);
  }
  /** What the next rounds take from this one: the adaptive level, and what to repeat. */
  private learn(lost:boolean){
    if(this.level!==undefined){
      if(lost){this.level=Math.max(1,this.level-1);this.streak=0;}
      else if(++this.streak!>=WINS_UP){this.level=Math.min(HOLD_LEVELS.length,this.level+1);this.streak=0;}
      this.record.level=this.level;
    }
    if(this.cells){
      const cell=ANGLE_CODES[this.plan.edge.angle]+PEEK_CODES[this.plan.kind];this.score(cell,lost);
      if(lost&&this.retries!.length<RETRY_MAX)this.retries!.push({cell,due:this.record.rounds.length+1+RETRY_AFTER});
    }
  }
  live(time:number):HoldLive{
    const {goal}=this.record,{rounds}=this.record,last=rounds.at(-1);
    return{...(this.record.direction?{direction:this.record.direction}:{}),round:this.record.rounds.length+(this.between?0:1),wins:this.wins,losses:this.losses,draws:this.draws,between:this.between,
      resumeIn:this.endedAt===null?0:Math.max(0,this.endedAt+this.pause-time),last:last??null,
      ...(goal?{goal}:{}),...(this.level!==undefined?{level:this.level}:{}),...(last?{cue:roundCue(last,idealGap(rounds)),placedStreak:placedStreak(rounds)}:{})};
  }
  snapshot():HoldRecord{return structuredClone(this.record);}
}

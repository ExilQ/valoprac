import {PEEK_KINDS,PeekPlanner,SeededRandom,type HoldSample,type PeekKind} from '@valoprac/ai';
import type {ShotEvent,Vec3,WeaponId} from '../../engine/types';
import {holdArena,sightLimit,type HoldArena,type HoldEdge} from './holdArena';
import {PEEK_CODES,type HoldLive,type HoldOptions,type HoldRecord,type HoldResult,type HoldRound} from './holdTypes';

/**
 * 13.23 hold practice: the player waits with the crosshair on an angle and one bot comes out, at a moment and in
 * a way that change every round. The side it comes from is known (13.25: fixed for the session, chosen by the player). This module plans the rounds and measures how the angle was held.
 * How the bot comes out is chosen by the peek planner of the AI package, which learns from who won; carrying it
 * out is HoldPeekController (engine/tactical), and everything about aiming and shooting is the usual defender AI.
 */
export const HOLD_ROUND_PAUSE=1.6;
/** Seconds the bot waits before it sets off: mostly soon, sometimes long, never a moment to count down to. */
const WAIT_MIN=1.6,WAIT_MEAN=1.8,WAIT_MAX=7;
/** A round nobody has won this long (s) after the bot set off is a draw. */
export const HOLD_TIME_LIMIT=10;
/** How often (s) the bot refreshes its idea of where the player started, and how far off (m) it may be. */
const BRIEF_EVERY=2;
export const BRIEF_SPREAD=.8;
const STAND_OFFSET=1.2,WALL_CLEARANCE=.5,TRACK_SECONDS=1.2,TRACK_EVERY=4,SWEEP_TICKS=30,DEG=Math.PI/180;

export interface HoldPlan {edge:HoldEdge;kind:PeekKind;setOffAt:number;wait:number;player:Vec3;yaw:number;pitch:number;from:Vec3;to:Vec3;
  /** Metres along the way the bot may go when it still has not found the player. */reach:number;seed:number;}
/** What the recorder reads each tick (a narrow view of the simulation). */
export interface HoldWorld {time:number;dt:number;eye:Vec3;view:Vec3;speed:number;head:Vec3;/** Line of sight from the player's eye to the bot's head. */sees:boolean;health:number;}
const r3=(v:number)=>Math.round(v*1000)/1000,clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));

export class HoldSession {
  readonly record:HoldRecord;plan!:HoldPlan;
  private readonly arena:HoldArena;private readonly planner=new PeekPlanner();private readonly rng:SeededRandom;
  private start=0;private endedAt:number|null=null;private wins=0;private losses=0;private draws=0;
  private sample_!:HoldSample;private seen=false;private seenAt:number|null=null;private standing=1.68;private speed=0;private health=150;
  private previous:Vec3|null=null;private sweeps:number[]=[];private ticks=0;private briefedAt=-Infinity;
  constructor(course:{id:string;rows:readonly string[];cell:number},seed:number,weapon:WeaponId,options?:HoldOptions){
    this.arena=holdArena(course);this.rng=new SeededRandom(seed);this.record={version:1,weapon,arena:course.id,...(options?.side?{direction:options.side}:{}),rounds:[]};
    for(const code of options?.recent??''){const kind=PEEK_KINDS.find(k=>PEEK_CODES[k]===code.toLowerCase());if(kind)this.planner.record(kind,code!==code.toLowerCase());}
  }
  /** Plans and starts the next round (also after a manual restart, which drops the unfinished one). */
  begin(time:number):HoldPlan{
    const {rng,arena}=this,edge=this.pickEdge();
    const kind=this.planner.choose(rng),wait=Math.min(WAIT_MAX,WAIT_MIN+rng.exponential(WAIT_MEAN)),lane=arena.lane;
    const player={x:clamp(edge.stand+rng.range(-STAND_OFFSET,STAND_OFFSET),edge.left+.8,edge.right-.8),y:0,z:arena.start};
    // The view opens near the angle but never on it: putting the crosshair there is the first half of the exercise.
    const yaw=-Math.atan2(edge.stand-player.x,player.z-arena.near)+(rng.chance(.5)?1:-1)*rng.range(7,16)*DEG,pitch=-rng.range(3,11)*DEG;
    // How far back it waits varies too, so counting its steps does not give the moment away.
    const back=rng.range(1.3,Math.min(3.2,edge.cover-.5)),room=edge.open-WALL_CLEARANCE;
    const out=Math.min(room,Math.max(0,sightLimit(edge,arena,player,lane))+rng.range(1.1,2.4)),at=(d:number)=>({x:edge.x+edge.side*d,y:0,z:lane});
    this.plan={edge,kind,wait,setOffAt:time+wait,player,yaw,pitch,from:at(-back),to:at(out),reach:back+room,seed:Math.floor(rng.next()*4294967296)};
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
  timedOut(time:number){return this.endedAt===null&&time>this.plan.setOffAt+HOLD_TIME_LIMIT;}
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
    this.seen=w.sees;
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
    const sample=this.sample_;if(this.seenAt===null){sample.early++;return;}
    // The review calls a first shot moving from .65 m/s; here it is moving when the weapon added movement error.
    const moving=(s.spread?.movement??0)>.01;
    sample.shot??={after:r3(Math.max(0,s.timestamp-this.seenAt)),head:s.hit==='head',speed:r3(moving?Math.max(.7,this.speed):Math.min(.6,this.speed))};
  }
  botKilled(time:number){this.finish('win',time);}
  playerKilled(time:number){this.finish('loss',time);}
  finish(result:HoldResult,time:number){
    if(this.endedAt!==null)return;
    const {plan}=this,sample={...this.sample_,outcome:result};this.endedAt=time;
    if(result==='win')this.wins++;else if(result==='loss')this.losses++;else this.draws++;
    if(result!=='draw')this.planner.record(plan.kind,result==='loss');
    const round:HoldRound={index:this.record.rounds.length,start:this.start,end:time,result,angle:plan.edge.angle,side:plan.edge.side,
      wait:r3(plan.wait),damageTaken:clamp(150-this.health,0,150),sample};
    this.record.rounds.push(round);
  }
  live(time:number):HoldLive{
    return{...(this.record.direction?{direction:this.record.direction}:{}),round:this.record.rounds.length+(this.between?0:1),wins:this.wins,losses:this.losses,draws:this.draws,between:this.between,
      resumeIn:this.endedAt===null?0:Math.max(0,this.endedAt+HOLD_ROUND_PAUSE-time),last:this.record.rounds.at(-1)??null};
  }
  snapshot():HoldRecord{return structuredClone(this.record);}
}

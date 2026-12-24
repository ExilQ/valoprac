import {PeekMove,SeededRandom,type PeekKind,type PeekOrder} from '@valoprac/ai';
import type {Vec3} from '../types';
import {BOT_KINEMATICS,type StyleBody,type StyleWorld} from './botMovementStyles';

/**
 * 13.23: how the bot moves in hold practice. The way it comes out is a PeekMove of the AI package (wide, tight,
 * a shown shoulder first, quiet steps, crouching). From the moment it sees the player, feet and aim work on one
 * clock: it keeps moving until just before its own shot can go, brakes so that the stop and the shot fall
 * together, and strafes only in the gaps between bursts. It knows what a player would: where the opponent
 * started, and what it sees and hears.
 */
export interface HoldPeekPlan {kind:PeekKind;setOffAt:number;from:Vec3;to:Vec3;/** Head height of the player to look for. */watch:Vec3;reach:number;seed:number;}
export interface HoldPeekContext {time:number;dt:number;runSpeed:number;seen:boolean;
  /** Seconds (simulation time) at which this bot's next shot can go; Infinity when it has nothing to shoot at. */shotAt:number;
  /** 0 to 1: how well this bot times its stop (its tactics skill). */composure:number;}
const EYE=1.6,WALK=.48,STOP_MARGIN=.015;
const /** A gap between bursts shorter than this (s) is spent standing. */STRAFE_GAP=.17,/** Below this composure a bot stops as soon as it sees someone. */TIMED_STOP=.4;
/** With nobody in view at the end of its way, a bot looks this much further (m) after each wait (s). */
const LOOK_WAIT=.7,LOOK_STEP=.6;

export class HoldPeekController {
  /** Quiet steps this tick (they make no sound, as for a player who walks). */
  walking=false;
  private rng:SeededRandom;private peek:PeekMove|null=null;private seen=false;private baiting=false;private way:{x:number;z:number};private length:number;
  /** Metres along the way where the player was first in view; the bot never strafes back behind it. */
  private contact:number|null=null;private direction:1|-1=1;private strafing=true;private further=0;private waitingSince:number|null=null;
  constructor(readonly plan:HoldPeekPlan){
    this.rng=new SeededRandom(plan.seed);const dx=plan.to.x-plan.from.x,dz=plan.to.z-plan.from.z;
    this.length=Math.hypot(dx,dz)||1;this.way={x:dx/this.length,z:dz/this.length};
  }
  /** It never shoots while it only shows a shoulder, or through the wall at a guess. */
  get holdFire(){return this.baiting||!this.seen;}
  burstFor():number|null{return null;}
  shotFired(){}
  shotResult(_hit:boolean){}
  canShoot(speed:number,crouch:number,deadzone:number,runSpeed:number){return speed<=deadzone+1e-6||crouch>.5&&speed<=runSpeed*BOT_KINEMATICS.crouchSpeed+.05;}
  step(body:StyleBody,ctx:HoldPeekContext,world:StyleWorld){
    this.seen=ctx.seen;this.walking=false;this.baiting=false;
    if(ctx.time<this.plan.setOffAt){this.travel(body,ctx,world,0,0,false);return;}
    const {plan}=this;
    this.peek??=new PeekMove(plan.kind,plan.from,plan.to,plan.watch,EYE,{lineOfSight:(a,b)=>world.clear(a,b),isWalkable:p=>world.standing(p)},this.rng);
    const order=this.peek.step(ctx.time,body.position);this.baiting=order.baiting;
    if(ctx.seen&&!order.baiting)this.fight(body,ctx,world,order);else this.approach(body,ctx,world,order);
  }
  private along(p:{x:number;z:number}){return(p.x-this.plan.from.x)*this.way.x+(p.z-this.plan.from.z)*this.way.z;}
  private approach(body:StyleBody,ctx:HoldPeekContext,world:StyleWorld,order:PeekOrder){
    const at=this.along(body.position);let goal=this.along(order.goal);
    if(!order.baiting){
      goal=Math.min(this.plan.reach,Math.max(goal,this.contact??0)+this.further);
      // Arrived with nobody in view: wait a moment, then open the angle a little more.
      if(Math.abs(goal-at)<.12){this.waitingSince??=ctx.time;if(ctx.time-this.waitingSince>LOOK_WAIT){this.further+=LOOK_STEP;this.waitingSince=null;}}else this.waitingSince=null;
    }
    this.walking=order.walk;
    const left=goal-at,cap=ctx.runSpeed*(order.walk?WALK:1),speed=Math.min(cap,Math.sqrt(2*BOT_KINEMATICS.braking*.8*Math.abs(left)));
    this.travel(body,ctx,world,Math.abs(left)<.03?0:Math.sign(left)*speed,Number(order.crouch),false);
  }
  private fight(body:StyleBody,ctx:HoldPeekContext,world:StyleWorld,order:PeekOrder){
    const at=this.along(body.position),v=body.velocity.x*this.way.x+body.velocity.z*this.way.z;
    this.contact??=at;this.waitingSince=null;
    const left=ctx.shotAt-ctx.time,stop=Math.abs(v)/BOT_KINEMATICS.counterBraking+STOP_MARGIN;
    let wish=0;
    if(ctx.composure>=TIMED_STOP&&left>(this.strafing?stop:STRAFE_GAP)){
      // A new strafe goes the other way more often than not; the first one just carries on outward.
      if(!this.strafing){this.strafing=true;if(this.rng.chance(.7))this.direction=this.direction===1?-1:1;}
      const inner=this.contact+.12,outer=Math.max(inner+.5,Math.min(this.plan.reach,Math.max(this.length,this.contact+.5)));
      if(at<=inner)this.direction=1;else if(at>=outer)this.direction=-1;
      wish=this.direction*ctx.runSpeed;
    }else this.strafing=false;
    this.travel(body,ctx,world,wish,Number(order.crouch),true);
  }
  /** Speeds up, brakes and counter-strafes like the other bot movement styles, along the way only. */
  private travel(body:StyleBody,ctx:HoldPeekContext,world:StyleWorld,wish:number,crouch:number,counter:boolean){
    const change=ctx.dt/BOT_KINEMATICS.crouchSeconds;body.crouch+=Math.max(-change,Math.min(change,crouch-body.crouch));
    const cap=ctx.runSpeed*(body.crouch>.5?BOT_KINEMATICS.crouchSpeed:1),target=Math.max(-cap,Math.min(cap,wish)),v=body.velocity.x*this.way.x+body.velocity.z*this.way.z;
    const rate=v*target<0||counter&&target===0?BOT_KINEMATICS.counterBraking:Math.abs(target)<Math.abs(v)?BOT_KINEMATICS.braking:BOT_KINEMATICS.acceleration;
    const next=v+Math.max(-rate*ctx.dt,Math.min(rate*ctx.dt,target-v)),x=body.position.x+this.way.x*next*ctx.dt,z=body.position.z+this.way.z*next*ctx.dt,y=world.ground(x,z,body.position.y);
    if(y!==null&&world.standing({x,y,z})){body.velocity.set(this.way.x*next,0,this.way.z*next);body.position.set(x,y,z);}
    else{body.velocity.set(0,0,0);this.direction=this.direction===1?-1:1;this.further=0;}
  }
}

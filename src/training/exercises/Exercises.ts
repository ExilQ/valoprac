import {SeededRandom} from '../../engine/simulation/random';
import {EXERCISE_PROTOCOL,EXERCISE_VERSION,EXERCISE_TARGET_SIZES,EXPOSURE_DISTANCES,EXPOSURE_WIDE,EXPOSURE_SWING,WARMUP_DISTANCES,WARMUP_PACES,WARMUP_STOP,WARMUP_REVERSE,WARMUP_CHAIN,WARMUP_MIXED,WARMUP_SHUFFLE,FLASH_SIDE_CUE_DEGREES,FLASH_ABOVE_CUE_DEGREES,FLASH_BELOW_CUE_DEGREES,FLASH_BELOW_CLEARANCE_METERS,validateExerciseOptions,
 FLASH_BEHIND_HOLD_DEGREES,type ExerciseContext,type ExerciseOptions,type ExerciseReport,type FlashCue} from './types';

import type {Vec3} from '../../engine/types';
import {entryLayout} from './entries';
import {MOVEMENT} from '../../config/movement';
const EPS=1e-9,DEG=180/Math.PI;
function direction(yaw:number,pitch:number):Vec3{return{x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)};}
function cueCopy(cue:FlashCue):FlashCue{
 const copy={...cue,source:{...cue.source},initialDirection:{...cue.initialDirection}};
 if(cue.sourceDirection)copy.sourceDirection={...cue.sourceDirection};
 return copy;}
const angleDegrees=(a:Vec3,b:Vec3)=>Math.acos(Math.max(-1,Math.min(1,a.x*b.x+a.y*b.y+a.z*b.z)))*DEG;
const mean=(values:number[])=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;

/** A deterministic task controller around the existing movement, Target.step,
 * weapon and hit authority. It never drives the player's camera or movement. */
export class Exercises {
 /** 13.06: scale of the warm-up and exposure targets (EXERCISE_TARGET_SIZES). */
 private get targetScale(){
  return EXERCISE_TARGET_SIZES[this.options.kind==='flash'?'standard':this.options.size??'standard'];
 }
 /** 13.07: the warm-up crossing's share of the run speed (WARMUP_PACES). */
 private get warmupSpeed(){return this.options.kind==='warmup'&&this.options.pace?WARMUP_PACES[this.options.pace]:EXERCISE_PROTOCOL.warmup.speedMultiplier;}
 readonly ownsTargets=true;
 readonly options:ExerciseOptions;
 private rng:SeededRandom;
 private startTime=0;private elapsed=0;private initialized=false;private done=false;
 private appearances=0;private escaped=0;private firstTargetAt:number|null=null;private nextTargetAt:number|null=null;
 private stats={eliminations:0,shots:0,heads:0,bodies:0,limbs:0};
 // 13.06 exposure: when the shown target appeared, its x (so the next one moves), and kill times.
 private shownAt:number|null=null;private lastX:number|null=null;private lastBearing:number|null=null;private killSeconds:number[]=[];
 // 13.07 warm-up stop: where the current crossing brakes (null once it has) and how long it holds.
 private stopX:number|null=null;private stopHold=0;private turnX:number|null=null;private returnX:number|null=null;private turnBack=0;private settle=0;
 /** The motion of the crossing on the lane (a mixed run draws it per crossing). */
 private crossing:typeof WARMUP_SHUFFLE[number]='straight';
 private nextCueAt=0;private nextCueId=1;private active:FlashCue|null=null;private events:FlashCue[]=[];
 constructor(options:ExerciseOptions,seed:number){this.options=validateExerciseOptions(options);this.rng=new SeededRandom(seed^0xE1C15E);}
 get completed(){return this.done;}
 get cueSerial(){return this.nextCueId-1;}
 get completedCueCount(){return this.events.length;}
 get latestCueEvent(){const last=this.events.at(-1);return last?cueCopy(last):null;}
 get currentCue(){return this.active?cueCopy(this.active):null;}
 initialize(ctx:ExerciseContext){
  this.startTime=ctx.time;this.elapsed=0;this.done=false;this.initialized=true;
  this.appearances=0;
  this.escaped=0;
  this.firstTargetAt=null;
  this.nextTargetAt=null;
  this.events=[];
  this.active=null;
  this.shownAt=null;this.lastX=null;this.lastBearing=null;this.killSeconds=[];this.stopX=null;this.stopHold=0;this.turnX=null;this.returnX=null;
  this.nextCueId=1;
  this.stats={eliminations:ctx.stats.eliminations,shots:ctx.stats.shots,heads:ctx.stats.heads,bodies:ctx.stats.bodies,limbs:ctx.stats.limbs};
  this.hideTargets(ctx);
  if(this.options.kind==='warmup')this.spawn(ctx);
  else if(this.options.kind==='exposure')this.nextTargetAt=ctx.time+this.rng.range(.6,1);
  else this.nextCueAt=ctx.time+this.rng.range(.8,1.3);
 }
 private hideTargets(ctx:ExerciseContext){for(const target of ctx.targets){target.enabled=false;target.active=false;target.velocity.set(0,0,0);}}
 private spawn(ctx:ExerciseContext){
  const target=ctx.targets[0];if(!target)return;
  const sign=this.rng.next()<.5?-1:1;
  target.enabled=true;target.scale=this.targetScale;target.behavior='long';target.speedMultiplier=this.warmupSpeed;target.difficulty='normal';
  const z=this.options.kind==='warmup'?WARMUP_DISTANCES[this.options.distance??'standard']:WARMUP_DISTANCES.standard;
  target.spawn(sign*EXERCISE_PROTOCOL.warmup.startX,z,ctx.time);
  target.anchor.set(0,0,z);target.direction=-sign;target.directionZ=0;target.nextChange=ctx.time+4;target.updatePose(ctx.time);
  // A crossing starts with no pending change (a target shot before its stop or turn leaves one behind; every
  // other motion redraws its own at the next spawn, so only a mixed run can meet a stale one).
  this.stopX=null;this.turnX=null;this.returnX=null;
  // A mixed run draws this crossing's motion; the other runs draw nothing here.
  // 13.13 (C45): a shuffled run draws from all five motions the same way.
  const draw=(from:readonly (typeof WARMUP_SHUFFLE)[number][])=>from[Math.min(from.length-1,Math.floor(this.rng.next()*from.length))];
  const motion=this.options.kind!=='warmup'?'straight':this.options.motion==='mixed'?draw(WARMUP_MIXED)
   :this.options.motion==='shuffle'?draw(WARMUP_SHUFFLE):this.options.motion??'straight';
  this.crossing=motion;
  // The stop is drawn only for stopping crossings, so straight runs keep their random stream.
  if(motion==='stop'){const s=WARMUP_STOP;target.holdUntil=-1;
   this.stopX=this.rng.range(-s.span,s.span);this.stopHold=this.rng.range(s.minimumSeconds,s.maximumSeconds);}
  // A reversing run draws its turn point and back distance; the doubled-back run takes longer than the 4 s turn.
  if(motion==='reverse'){const r=WARMUP_REVERSE;target.nextChange=ctx.time+30;
   this.turnX=this.rng.range(-r.span,r.span);this.turnBack=this.rng.range(r.minimumMeters,r.maximumMeters);this.returnX=null;}
  // A chained run stops on the near half (the target starts on the `sign` side), turns back on the far half and
  // settles where the step back ends; its draws happen only for chained runs.
  if(motion==='chain'){const c=WARMUP_CHAIN,s=WARMUP_STOP,r=WARMUP_REVERSE;
   target.holdUntil=-1;target.nextChange=ctx.time+30;
   this.stopX=sign*this.rng.range(c.minimumOffset,c.maximumOffset);this.stopHold=this.rng.range(s.minimumSeconds,s.maximumSeconds);
   this.turnX=-sign*this.rng.range(c.minimumOffset,c.maximumOffset);this.turnBack=this.rng.range(r.minimumMeters,r.maximumMeters);
   this.settle=this.rng.range(c.minimumSettle,c.maximumSettle);this.returnX=null;}
  // A feint turns back on the near half first and stops on the far half after it; its draws happen only for feints.
  if(motion==='feint'){const c=WARMUP_CHAIN,s=WARMUP_STOP,r=WARMUP_REVERSE;
   target.holdUntil=-1;target.nextChange=ctx.time+30;
   this.turnX=sign*this.rng.range(c.minimumOffset,c.maximumOffset);this.turnBack=this.rng.range(r.minimumMeters,r.maximumMeters);
   this.stopX=-sign*this.rng.range(c.minimumOffset,c.maximumOffset);this.stopHold=this.rng.range(s.minimumSeconds,s.maximumSeconds);this.returnX=null;}
  this.nextTargetAt=null;this.appearances++;this.firstTargetAt??=ctx.time-this.startTime;
 }
 /** Shows one still target at a new spot in the lane; it hides after exposureSeconds. */
 private show(ctx:ExerciseContext){
  const target=ctx.targets[0];if(!target||this.options.kind!=='exposure')return;const e=EXERCISE_PROTOCOL.exposure;
  if(this.options.spread==='wide'){this.showWide(ctx,target);return;}
  if(this.options.map){this.showEntry(ctx,target);return;}
  const band=EXPOSURE_DISTANCES[this.options.distance??'standard'],minimumX=-band.maximumX,maximumX=band.maximumX;
  let x=this.rng.range(minimumX,maximumX);
  if(this.lastX!==null&&Math.abs(x-this.lastX)<e.minimumJumpMeters)x=x+(x<this.lastX?-1:1)*e.minimumJumpMeters;
  if(x<minimumX||x>maximumX)x=this.lastX!==null&&this.lastX>0?this.lastX-e.minimumJumpMeters*1.5:(this.lastX??0)+e.minimumJumpMeters*1.5;
  const draw=this.rng.range(band.farZ,band.nearZ),swing=this.options.motion==='swing',z=swing?this.swingDepth(ctx,x,draw,band):draw;
  target.enabled=true;target.scale=this.targetScale;target.behavior='appearing';target.speedMultiplier=0;target.difficulty='normal';
  // 13.13 (C58): a swinging target runs the long strafe toward the middle, already at speed, with no timed turn in its
  // window; its reaction is timed from when it shows, as a still one's. No draw is added to the task's random stream.
  if(swing){target.behavior='long';target.speedMultiplier=EXPOSURE_SWING.speedMultiplier;}
  target.spawn(x,z,ctx.time);
  if(swing){target.direction=x>0?-1:1;target.nextChange=ctx.time+30;target.changeAt=ctx.time;target.reactionRecorded=false;
   target.velocity.set(target.direction*MOVEMENT.maxSpeed*EXPOSURE_SWING.speedMultiplier,0,0);}
  this.lastX=x;this.shownAt=ctx.time;this.nextTargetAt=null;this.appearances++;this.firstTargetAt??=ctx.time-this.startTime;
 }
 /** 13.13 (C58): the depth for a swinging target drawn at (x, z): z itself unless the stretch it runs toward the middle
  * crosses an obstacle, then the depth just in front of it, or behind it where the front lies outside the band (only
  * the low crate, 1.44 m, whose top leaves the head in view). */
 private swingDepth(ctx:ExerciseContext,x:number,z:number,band:{nearZ:number;farZ:number}){
  const r=.4*this.targetScale+.05,end=x+(x>0?-1:1)*EXPOSURE_SWING.clearMeters,from=Math.min(x,end)-r,to=Math.max(x,end)+r;
  for(const {box} of ctx.obstacles??[]){
   if(box.max.x<from||box.min.x>to||z<box.min.z-r||z>box.max.z+r)continue;
   const depth=[box.max.z+r,box.min.z-r].find(d=>d<=band.nearZ&&d>=band.farZ);if(depth!==undefined)z=depth;}
  return z;
 }
 /** 13.07: one target on the wide arc, at least minimumJumpDegrees from the last one (one draw for the
  * bearing from the allowed stretches either side of it, one for the distance), facing the player. */
 private showWide(ctx:ExerciseContext,target:ExerciseContext['targets'][number]){
  const w=EXPOSURE_WIDE,last=this.lastBearing;
  const left=last===null?[-w.maximumDegrees,w.maximumDegrees]:[-w.maximumDegrees,Math.max(-w.maximumDegrees,last-w.minimumJumpDegrees)];
  const right=last===null?[w.maximumDegrees,w.maximumDegrees]:[Math.min(w.maximumDegrees,last+w.minimumJumpDegrees),w.maximumDegrees];
  const leftLength=left[1]-left[0],pick=this.rng.range(0,leftLength+right[1]-right[0]);
  const bearing=pick<leftLength?left[0]+pick:right[0]+pick-leftLength,distance=this.rng.range(w.nearMeters,w.farMeters);
  const o=w.origin,x=o.x+Math.sin(bearing/DEG)*distance,z=o.z-Math.cos(bearing/DEG)*distance;
  target.enabled=true;target.scale=this.targetScale;target.behavior='appearing';target.speedMultiplier=0;target.difficulty='normal';
  const p=ctx.movement.position;target.lookYaw=Math.atan2(p.x-x,p.z-z);
  target.spawn(x,z,ctx.time);
  this.lastX=x;this.lastBearing=bearing;this.shownAt=ctx.time;this.nextTargetAt=null;this.appearances++;this.firstTargetAt??=ctx.time-this.startTime;
 }
 /** 13.11: one target behind the left or right door at random (one draw for the door, one for the spot behind
  * it), facing the player. No new state: a run is set by its options and the random stream. */
 private showEntry(ctx:ExerciseContext,target:ExerciseContext['targets'][number]){
  if(this.options.kind!=='exposure'||!this.options.map)return;
  const entries=entryLayout(this.options.map,this.options.doors).entries,spots=entries[this.rng.next()<.5?0:1];
  const spot=spots[Math.min(spots.length-1,Math.floor(this.rng.next()*spots.length))];
  target.enabled=true;target.scale=this.targetScale;target.behavior='appearing';target.speedMultiplier=0;target.difficulty='normal';
  const p=ctx.movement.position;target.lookYaw=Math.atan2(p.x-spot.x,p.z-spot.z);
  target.spawn(spot.x,spot.z,ctx.time,spot.y);
  this.lastX=spot.x;this.shownAt=ctx.time;this.nextTargetAt=null;this.appearances++;this.firstTargetAt??=ctx.time-this.startTime;
 }
 /** A manual target reset changes the target appearance, not the session clock,
  * random stream or score. Its existing Simulation command is replayed normally. */
 resetTargets(ctx:ExerciseContext){this.hideTargets(ctx);if(!this.done&&this.options.kind==='warmup')this.spawn(ctx);
  if(this.options.kind==='exposure'){this.shownAt=null;if(!this.done&&this.nextTargetAt===null)this.scheduleTarget(ctx);}}
 private scheduleTarget(ctx:ExerciseContext){
  if(this.nextTargetAt!==null||this.done)return;
  const gap=this.options.kind==='exposure'?EXERCISE_PROTOCOL.exposure:EXERCISE_PROTOCOL.warmup;
  this.nextTargetAt=ctx.time+this.rng.range(gap.minimumGapSeconds,gap.maximumGapSeconds);
 }
 beforeTargets(ctx:ExerciseContext,_dt:number){
  if(!this.initialized)this.initialize(ctx);
  // Configuration edits cannot accidentally re-enable the ordinary free-range
  // targets while this protocol owns its target slots.
  for(let i=this.options.kind==='flash'?0:1;i<ctx.targets.length;i++){ctx.targets[i].enabled=false;ctx.targets[i].active=false;}
  if(this.done)return;
  if(this.options.kind==='warmup'){
   const t=ctx.targets[0];if(!t)return;t.enabled=true;t.scale=this.targetScale;t.behavior='long';t.speedMultiplier=this.warmupSpeed;t.difficulty='normal';
   if(this.nextTargetAt!==null&&ctx.time+EPS>=this.nextTargetAt)this.spawn(ctx);
   // A stopping crossing brakes once it reaches its stop point (Target holds desired speed at 0 until holdUntil).
   // A feint's stop waits until its turn and step back are done (the step back runs toward the stop point's side).
   const stopReady=this.crossing!=='feint'||this.turnX===null&&this.returnX===null;
   if(this.stopX!==null&&stopReady&&t.active&&(t.position.x-this.stopX)*t.direction>=0){t.holdUntil=ctx.time+this.stopHold;this.stopX=null;}
   // A reversing crossing turns at its turn point, runs back turnBack metres past it, then turns again.
   if(this.turnX!==null&&t.active&&(t.position.x-this.turnX)*t.direction>=0){
    t.direction*=-1;this.returnX=this.turnX+t.direction*this.turnBack;this.turnX=null;}
   else if(this.returnX!==null&&t.active&&(t.position.x-this.returnX)*t.direction>=0){t.direction*=-1;this.returnX=null;
    // A chained crossing settles where its step back ends before it runs on.
    if(this.crossing==='chain')t.holdUntil=ctx.time+this.settle;}
  }else if(this.options.kind==='exposure'){
   const t=ctx.targets[0];if(!t)return;t.enabled=true;
   if(this.nextTargetAt!==null&&ctx.time+EPS>=this.nextTargetAt)this.show(ctx);
  }
 }
 afterTargets(ctx:ExerciseContext,_dt:number){
  if(this.done)return;
  const t=ctx.targets[0];if(!t)return;
  if(this.options.kind==='exposure'){
   if(t.active&&this.shownAt!==null&&ctx.time+EPS>=this.shownAt+this.options.exposureSeconds){t.eliminate(ctx.time);this.escaped++;this.shownAt=null;this.scheduleTarget(ctx);}
   return;
  }
  if(this.options.kind!=='warmup')return;
  if(t.active&&Math.abs(t.position.x)>=EXERCISE_PROTOCOL.warmup.exitX){t.eliminate(ctx.time);this.escaped++;}
  if(!t.active)this.scheduleTarget(ctx);
 }
 afterStep(ctx:ExerciseContext,_dt:number){
  if(!this.initialized)this.initialize(ctx);
  this.elapsed=Math.max(0,Math.min(this.options.durationSeconds,ctx.time-this.startTime));
  this.stats={eliminations:ctx.stats.eliminations,shots:ctx.stats.shots,heads:ctx.stats.heads,bodies:ctx.stats.bodies,limbs:ctx.stats.limbs};
  if(this.done)return;
  if(this.options.kind==='warmup'){
   if(ctx.targets[0]&&!ctx.targets[0].active)this.scheduleTarget(ctx);
  }else if(this.options.kind==='exposure'){
   // A shown target that is no longer active and was not hidden by the window was eliminated this tick.
   const t=ctx.targets[0];
   if(t&&!t.active&&this.shownAt!==null){this.killSeconds.push(ctx.time-this.shownAt);if(this.killSeconds.length>256)this.killSeconds.shift();this.shownAt=null;this.scheduleTarget(ctx);}
  }else this.flashStep(ctx);
  if(this.elapsed+EPS>=this.options.durationSeconds){
   this.done=true;this.nextTargetAt=null;this.shownAt=null;
   if(this.active){this.active.success=false;this.events.push(cueCopy(this.active));this.active=null;}
   for(const target of ctx.targets)if(target.active)target.eliminate(ctx.time);
  }
 }
 private flashStep(ctx:ExerciseContext){
  if(this.options.kind!=='flash')return;
  const end=this.startTime+this.options.durationSeconds;
  if(!this.active&&ctx.time+EPS>=this.nextCueAt&&ctx.time+this.options.responseWindowSeconds<=end+EPS){
   const forward=direction(ctx.viewYaw,ctx.viewPitch),p=ctx.movement.position;
   // 13.07: a side cue draws its side from the task's random stream; front cues draw nothing, so earlier runs replay.
   // A mixed task first draws the cue's direction: front a quarter of the time, side half, above a quarter.
   // 13.09: the full mix adds below: front, either side, above and below a fifth each (the side draws left or right).
   // 13.10: the front-and-behind setting draws a front cue (dodge) or a cue behind the player (hold), half each.
   // 13.13 (C47): around draws front, either side, above, below or behind, a sixth each, and treats every cue as the
   // full mix does (pitch-aware sides, the 85° flip, over the floor); its cue behind starts straight behind the view.
   const chosen=this.options.cueDirection??'front',mix=chosen==='all'||chosen==='around';
   const r=chosen==='mixed'||mix||chosen==='behind'?this.rng.next():0;
   let place=chosen==='mixed'?(r<.25?'front':r<.75?'side':'above'):chosen==='all'?(r<.2?'front':r<.6?'side':r<.8?'above':'below')
    :chosen==='around'?(r<1/6?'front':r<3/6?'side':r<4/6?'above':r<5/6?'below':'behind'):chosen==='behind'?(r<.5?'front':'behind'):chosen;
   // 13.10: stacked vertical dodges in the full mix can leave the view near the 85° limit, where an above or below
   // cue was clamped onto the view (0.2° away at 85°, 25° at 60°). It comes from the other side, which has room.
   if(mix){if(place==='above'&&ctx.viewPitch+FLASH_ABOVE_CUE_DEGREES/DEG>85/DEG)place='below';
    else if(place==='below'&&ctx.viewPitch-FLASH_BELOW_CUE_DEGREES/DEG<-85/DEG)place='above';}
   const side=place==='side'?(this.rng.next()<.5?1:-1):0,above=place==='above',below=place==='below',behind=place==='behind',off=!!side||above||below||behind;
   const pitch=below?Math.max(ctx.viewPitch-FLASH_BELOW_CUE_DEGREES/DEG,-85/DEG):Math.min(ctx.viewPitch+FLASH_ABOVE_CUE_DEGREES/DEG,85/DEG);
   // 13.10: in the full mix a side cue turns about the view's own up axis, so it starts 60° beside the view however far
   // the last dodge left it pitched (at 0° pitch, as the other settings use, the view could sit 64-80° away and the cue
   // read as above or below). The other settings keep the level cue, so their runs replay.
   const level=side&&!mix,ss=Math.sin(FLASH_SIDE_CUE_DEGREES/DEG)*side,cs=Math.cos(FLASH_SIDE_CUE_DEGREES/DEG),left=direction(ctx.viewYaw+Math.PI/2,0);
   const toSource=level?direction(ctx.viewYaw+side*FLASH_SIDE_CUE_DEGREES/DEG,0):side?{x:forward.x*cs+left.x*ss,y:forward.y*cs,z:forward.z*cs+left.z*ss}
    :above||below?direction(ctx.viewYaw,pitch):behind?(mix?{x:-forward.x,y:-forward.y,z:-forward.z}:direction(ctx.viewYaw+Math.PI,0)):forward;
   // 13.09: a below cue comes in until it sits over the floor (the 6 m distance would put it under it). 13.10: in the
   // full mix every cue does, since a side or front cue from a view pitched down can point under the floor too.
   const eye=ctx.movement.eyeHeight,full=EXERCISE_PROTOCOL.flash.cueDistanceMeters;
   const d=(below||mix)&&toSource.y<0?Math.min(full,(eye-FLASH_BELOW_CLEARANCE_METERS)/-toSource.y):full;
   const source={x:p.x+toSource.x*d,y:p.y+eye+toSource.y*d,z:p.z+toSource.z*d};
   this.active={id:this.nextCueId++,cueTime:ctx.time,deadline:ctx.time+this.options.responseWindowSeconds,source,initialDirection:forward,
    ...(off?{sourceDirection:toSource}:{}),...(behind?{hold:true as const}:{}),movementOnset:null,
    maximumTurnDegrees:off&&!behind?angleDegrees(forward,toSource):0,completionTime:null,success:null};
  }
  const cue=this.active;if(!cue)return;
  // Onset is any turn of the view; the threshold is the angle away from the cue (the start view for a front cue).
  const current=direction(ctx.viewYaw,ctx.viewPitch),moved=angleDegrees(current,cue.initialDirection);
  // A held cue (behind the player) measures the turn from the start view and fails once it passes the hold limit.
  const turn=cue.sourceDirection&&!cue.hold?angleDegrees(current,cue.sourceDirection):moved;
  if(ctx.time<=cue.deadline+EPS){
   cue.maximumTurnDegrees=Math.max(cue.maximumTurnDegrees,turn);
   if(moved+EPS>=EXERCISE_PROTOCOL.flash.movementOnsetDegrees)cue.movementOnset??=ctx.time;
   if(cue.hold){if(turn+EPS>=FLASH_BEHIND_HOLD_DEGREES){cue.completionTime=ctx.time;cue.success=false;}}
   else if(turn+EPS>=this.options.turnThresholdDegrees){cue.completionTime=ctx.time;cue.success=true;}
  }
  if(cue.success!==null||ctx.time+EPS>=cue.deadline){
   cue.success=cue.hold?cue.success!==false:cue.success===true;this.events.push(cueCopy(cue));if(this.events.length>128)this.events.shift();
   this.active=null;this.nextCueAt=ctx.time+this.rng.range(EXERCISE_PROTOCOL.flash.minimumRestSeconds,EXERCISE_PROTOCOL.flash.maximumRestSeconds);
  }
 }
 snapshot():ExerciseReport {
  const base={schema:1 as const,version:EXERCISE_VERSION,kind:this.options.kind,durationSeconds:60 as const,elapsedSeconds:this.elapsed,completed:this.done,score:0};
  if(this.options.kind==='warmup'){
   const hits=this.stats.heads+this.stats.bodies+this.stats.limbs;
   return{...base,score:this.stats.eliminations,warmup:{appearances:this.appearances,escaped:this.escaped,eliminations:this.stats.eliminations,shots:this.stats.shots,hits,headshots:this.stats.heads,hitAccuracy:this.stats.shots?hits/this.stats.shots*100:0,firstTargetAt:this.firstTargetAt,targetActive:this.nextTargetAt===null&&!this.done,nextTargetAt:this.nextTargetAt===null?null:this.nextTargetAt-this.startTime}};
  }
  if(this.options.kind==='exposure'){
   const hits=this.stats.heads+this.stats.bodies+this.stats.limbs,kills=this.killSeconds;
   return{...base,score:this.stats.eliminations,exposure:{appearances:this.appearances,eliminations:this.stats.eliminations,escaped:this.escaped,shots:this.stats.shots,hits,headshots:this.stats.heads,
    hitAccuracy:this.stats.shots?hits/this.stats.shots*100:0,
    meanKillSeconds:mean(kills),fastestKillSeconds:kills.length?Math.min(...kills):null,killSeconds:[...kills],targetActive:this.shownAt!==null}};
  }
  // 13.10: held cues (behind the player) stay out of the turn timings: their turn is a flinch, not a dodge.
  const successes=this.events.filter(e=>e.success).length,failures=this.events.length-successes,dodges=this.events.filter(e=>!e.hold);
  const onsets=dodges.flatMap(e=>e.movementOnset===null?[]:[e.movementOnset-e.cueTime]),completions=dodges.flatMap(e=>e.completionTime===null?[]:[e.completionTime-e.cueTime]);
  return{...base,score:successes,flash:{cues:this.events.length+Number(!!this.active),successes,failures,successRate:this.events.length?successes/this.events.length*100:0,meanOnsetSeconds:mean(onsets),meanCompletionSeconds:mean(completions),events:this.events.map(cueCopy),active:this.currentCue}};
 }
 /** All controller state that can affect subsequent targets/cues/outcomes.
  * UI records and local personal-best storage never enter this state. */
 integrityState(){return{version:EXERCISE_VERSION,options:{...this.options},rngState:(this.rng as unknown as {state:number}).state,startTime:this.startTime,elapsed:this.elapsed,initialized:this.initialized,completed:this.done,appearances:this.appearances,escaped:this.escaped,firstTargetAt:this.firstTargetAt,nextTargetAt:this.nextTargetAt,nextCueAt:this.nextCueAt,nextCueId:this.nextCueId,active:this.currentCue,events:this.events.map(cueCopy),stats:{...this.stats},
  // Only the exposure task adds state, so warm-up and flash replays keep their recorded checksums.
  ...(this.options.kind==='warmup'&&this.options.motion==='stop'?{warmup:{stopX:this.stopX,stopHold:this.stopHold}}:{}),
  ...(this.options.kind==='warmup'&&this.options.motion==='reverse'?{warmup:{turnX:this.turnX,turnBack:this.turnBack,returnX:this.returnX}}:{}),
  ...(this.options.kind==='warmup'&&this.options.motion==='chain'?{warmup:{stopX:this.stopX,stopHold:this.stopHold,turnX:this.turnX,
   turnBack:this.turnBack,returnX:this.returnX,settle:this.settle}}:{}),
  ...(this.options.kind==='warmup'&&this.options.motion==='feint'?{warmup:{stopX:this.stopX,stopHold:this.stopHold,turnX:this.turnX,
   turnBack:this.turnBack,returnX:this.returnX}}:{}),
  ...(this.options.kind==='warmup'&&(this.options.motion==='mixed'||this.options.motion==='shuffle')?{warmup:{crossing:this.crossing,stopX:this.stopX,stopHold:this.stopHold,
   turnX:this.turnX,turnBack:this.turnBack,returnX:this.returnX,settle:this.settle}}:{}),
  ...(this.options.kind==='exposure'?{exposure:{shownAt:this.shownAt,lastX:this.lastX,killSeconds:[...this.killSeconds],
   // 13.07: only the wide arc adds its last bearing, so lane runs keep their recorded checksums.
   ...(this.options.spread==='wide'?{lastBearing:this.lastBearing}:{})}}:{})};}
}

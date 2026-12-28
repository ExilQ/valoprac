import {CROUCH_REFERENCE,CS2_REFERENCE,VALORANT_REFERENCE} from '../config/reference';
import {RECOVERY_GROUND_ACCELERATION} from '../config/consistency';
import {Vec3,type Vec3Like} from '../math/vec3';
import {PORTABLE_MATH_LIB,type MathLib} from '../math/mathlib';
import {CS2_PHYSICS,MOVEMENT,MOVEMENT_PHYSICS_VERSION,AIR_STEERING_MOVEMENT_PHYSICS_VERSION,VALORANT_BUNNY_HOP,VALORANT_AIR_RESISTANCE,MATERIALS_MOVEMENT_PHYSICS_VERSION,LEGACY_MOVEMENT_PHYSICS_VERSION,VALORANT_PHYSICS,resolveMovementPhysics,type MovementProfile,type MovementPhysicsProfile,type MovementPhysicsSettings} from '../config/movement';
import type {MoveInput} from './input';
import type {Obstacle} from '../world/obstacle';
import {CollisionController,type HorizontalCollisionOptions} from './CollisionController';
import {CURRENT_SIMULATION_RULES,usesBunnyHopCalibration,usesTrainingRules,usesAudioRules,usesConsistencyRules,usesRecoveryAcceleration,usesReferenceRules,usesBrakingRules,usesAirControlRules,usesResistedAirRules,type SimulationRulesId} from '../rules';
import {TRAINING_RULES} from '../config/training';
import {JumpController} from './JumpController';
import {type WishMovement,wishMovement,solveGroundMovement,solveAirMovement,steerTacticalAir,steerUnrealAir,steerResistedAir,resistedLandingRetention,limitContactSpeed,landingRetention} from './solvers';

export interface HopEvent {kind:'jump'|'chain'|'land'|'missed';time:number;speed:number;inputTimingMs:number|null;groundContactSeconds:number;position:Vec3Like;}
export interface HopSnapshot {jumps:number;
  chainedJumps:number;
  missedInputs:number;
  landings:number;
  peakSpeed:number;
  lastLandingInterval:number|null;
  lastInputTimingMs:number|null;
  timingMeanMs:number|null;
  timingDeviationMs:number|null;
  groundContactSeconds:number;
  speedPreservation:number|null;
  events:HopEvent[];}
export interface TakeoffState {
 kind:'jump'|'fall';time:number;position:Vec3Like;velocity:Vec3Like;horizontalSpeed:number;
 movementState:'running'|'walking'|'crouching'|'crouch-walking'|'stationary';
 weapon:string|null;weaponRunSpeed:number;ads:boolean;speedCap:number|null;
 calibration:'report-provisional'|'source-profile';
}
export interface MovementPose {
 schema:1;map:string;physicsVersion:string;profile:MovementPhysicsProfile['id'];preset:MovementPhysicsProfile['preset'];capturedAt:number;
 position:Vec3Like;velocity:Vec3Like;yaw:number;pitch:number;crouch:number;grounded:boolean;takeoff:TakeoffState|null;
}
export type MovementRestoreFailure='mismatch'|'invalid-values'|'invalid-bounds'|'out-of-bounds'|'no-support'|'inside-support'|'blocked'|'invalid-takeoff'|'invalid-air-budget';
export interface MovementRestore {ok:boolean;reason?:MovementRestoreFailure;yaw?:number;pitch?:number;}
/** A rollback snapshot of everything a tick reads or writes, including the
 * weapon context. Configuration (profile, rules, obstacles) is not part of it:
 * load a state only into a Movement configured the same way. Make one with Movement.createState() and reuse it;
 * saving and loading allocate nothing except a takeoff record on load. */
export interface MovementState {readonly values:Float64Array;takeoffWeapon:string|null;weaponId:string|null;eventTotal:number;}
const STATE_SLOTS=96;
const TAKEOFF_KINDS:readonly TakeoffState['kind'][]=['jump','fall'];
const MOVEMENT_STATES:readonly TakeoffState['movementState'][]=['running','walking','crouching','crouch-walking','stationary'];
const CALIBRATIONS:readonly TakeoffState['calibration'][]=['report-provisional','source-profile'];
const EPS=1e-9;
const plain=(v:Vec3Like):Vec3Like=>({x:v.x,y:v.y,z:v.z});
/** Shared contact/command integration with distinct tactical and Source-inspired
 * solvers. Gameplay, weapon and sound systems consume the resolved real velocity. */
export class Movement {
 /** Makes the body's vectors (position, velocity, normals). A host overrides it to
  * use its own vector class, which must do the same arithmetic as Vec3 (three.js
  * Vector3 does). Called while fields initialize, so it must not read this. */
 protected vec(x=0,y=0,z=0):Vec3{return new Vec3(x,y,z);}
 get jumpSerial(){return this.hops.jumps;}
 position=this.vec(0,0,5);previous=this.vec(0,0,5);velocity=this.vec();
 previousVelocity=this.vec();acceleration=this.vec();desiredDirection=this.vec();previousSpeed=0;braking=false;deceleration=0;opposedInput=false;
 airAcceleration=this.vec();groundNormal=this.vec(0,1,0);supportHeight=0;
 speedModifier=1;grounded=true;crouch=0;eyeHeight=1.64;previousEyeHeight=1.64;speed=0;landedAt=-100;
 landingSerial=0;lastLandingImpactSpeed=0;lastLandingTime=-Infinity;
 readonly weaponSpeedReference=5.4;profile:MovementPhysicsProfile;
 private rules:SimulationRulesId=CURRENT_SIMULATION_RULES;
 setSimulationRules(rules:SimulationRulesId){
  this.rules=rules;this.collision.setSimulationRules(rules);
  if(this.profile.airModel==='tactical'){
   const v=this.profile,calibrated=VALORANT_BUNNY_HOP.vertical;
   const standardPair=v.gravity===MOVEMENT.gravity&&v.jumpImpulse===MOVEMENT.jumpImpulse;
   const calibratedPair=v.gravity===calibrated.gravity&&v.jumpImpulse===calibrated.jumpImpulse;
   if(standardPair||calibratedPair){
    v.gravity=usesBunnyHopCalibration(this.rules)?calibrated.gravity:MOVEMENT.gravity;
    v.jumpImpulse=usesBunnyHopCalibration(this.rules)?calibrated.jumpImpulse:MOVEMENT.jumpImpulse;
   }
   const calibratedCap=MOVEMENT.maxSpeed*VALORANT_BUNNY_HOP.runningSpeedCap;
   if(v.hopSpeedCap===VALORANT_PHYSICS.hopSpeedCap||v.hopSpeedCap===calibratedCap)
    v.hopSpeedCap=usesBunnyHopCalibration(this.rules)?calibratedCap:VALORANT_PHYSICS.hopSpeedCap;
   if(v.airSpeedLimit===VALORANT_PHYSICS.airSpeedLimit||v.airSpeedLimit===calibratedCap)
    v.airSpeedLimit=usesBunnyHopCalibration(this.rules)?calibratedCap:VALORANT_PHYSICS.airSpeedLimit;
   if(v.groundAcceleration===MOVEMENT.groundAcceleration||v.groundAcceleration===RECOVERY_GROUND_ACCELERATION)
    v.groundAcceleration=usesRecoveryAcceleration(this.rules)?RECOVERY_GROUND_ACCELERATION:MOVEMENT.groundAcceleration;
   // reference-v11: braking fitted to Riot's published stop timings.
   const ref=VALORANT_REFERENCE,standardBrake=v.friction===MOVEMENT.friction&&v.groundDeceleration===MOVEMENT.groundDeceleration,referenceBrake=v.friction===ref.braking.friction&&v.groundDeceleration===ref.braking.deceleration;
   if(standardBrake||referenceBrake){const on=usesReferenceRules(this.rules);
     v.friction=on?ref.braking.friction:MOVEMENT.friction;
     v.groundDeceleration=on?ref.braking.deceleration:MOVEMENT.groundDeceleration;}
  }
  if(this.profile.preset==='cs2'){
   // reference-v11: Counter-Strike 2 server defaults for the CS2 option (the
   // classic Source preset keeps its own deliberately different air control).
   const v=this.profile,on=usesReferenceRules(this.rules),base=CS2_PHYSICS;
   for(const key of ['jumpImpulse','airWishSpeedCap','groundStopSpeed','stepHeight'] as const)if(v[key]===base[key]||v[key]===CS2_REFERENCE[key])v[key]=on?CS2_REFERENCE[key]:base[key];
  }
  if(this.profile.airModel==='tactical'){const v=this.profile,ref=VALORANT_REFERENCE;
   if(usesBrakingRules(this.rules))v.overMaxBraking=true;else delete v.overMaxBraking;
   if(usesReferenceRules(this.rules)){v.counterFriction=ref.counterStrafe.friction;v.counterDeceleration=ref.counterStrafe.deceleration;}else{delete v.counterFriction;delete v.counterDeceleration;}
  }
 }
 get physicsVersion(){return this.rules==='legacy-v2'?LEGACY_MOVEMENT_PHYSICS_VERSION:this.rules==='materials-v3'?MATERIALS_MOVEMENT_PHYSICS_VERSION:this.rules==='air-steering-v4'?AIR_STEERING_MOVEMENT_PHYSICS_VERSION:MOVEMENT_PHYSICS_VERSION;}
 private supportContact(maxY:number){return this.rules==='legacy-v2'?this.collision.support(this.position,maxY,this.profile.maxSlopeCos):this.collision.supportFootprint(this.position,maxY,this.profile.radius,this.profile.maxSlopeCos,this.profile.stepMinLandingWidth??.1);}
 private takeoff:TakeoffState|null=null;
 private weaponContext:{id:string;runSpeed:number;ads:boolean}|null=null;
 private activeInput:Pick<MoveInput,'walk'|'crouch'>={walk:false,crouch:false};
 // Per-tick scratch: the step reuses these records instead of allocating them.
 private wish:WishMovement={x:0,z:0,amount:0,speed:0};private collisionOptions:HorizontalCollisionOptions={radius:0,bodyHeight:0,grounded:false,stepHeight:0,maxSlopeCos:0,minLandingWidth:0};
 private baseSpeed:number;private jumps=new JumpController();private collision:CollisionController;
 private lastTakeoff=-Infinity;private lastLanding=-Infinity;private landingSpeed=0;private groundContact=0;private landingPenaltyPending=false;private landingImpact=0;private lastTime=0;
 private hopEventTotal=0;
 private hops={jumps:0,chainedJumps:0,missedInputs:0,landings:0,peakSpeed:0,lastLandingInterval:null as number|null,lastInputTimingMs:null as number|null,timingMean:0,timingM2:0,timingCount:0,speedPreservation:null as number|null,events:[] as HopEvent[]};
 /** math: the transcendental functions the simulation uses (portable by default, see MathLib). */
 constructor(profile:MovementProfile={...MOVEMENT},public obstacles:readonly Obstacle[]=[],readonly m:MathLib=PORTABLE_MATH_LIB){this.profile={...VALORANT_PHYSICS,...profile};
   this.baseSpeed=profile.maxSpeed;
   this.collision=new CollisionController(obstacles);
   this.setSimulationRules(this.rules);}
 /** Presentation and ADS modifiers remain separate from the weapon's unscoped
  * run speed. Freeze this context at takeoff; switching midair cannot refill it. */
 setWeaponContext(id:string,runSpeed:number,ads:boolean){
  if(Number.isFinite(runSpeed)&&runSpeed>0){const context=this.weaponContext;if(context){context.id=id;context.runSpeed=runSpeed;context.ads=ads;}else this.weaponContext={id,runSpeed,ads};}
 }
 private hopRunningSpeed(takeoff:Pick<TakeoffState,'kind'|'movementState'|'ads'|'horizontalSpeed'|'weaponRunSpeed'>){
  return usesBunnyHopCalibration(this.rules)&&takeoff.kind==='jump'&&takeoff.movementState==='running'&&!takeoff.ads&&takeoff.horizontalSpeed>=takeoff.weaponRunSpeed*VALORANT_BUNNY_HOP.runningTakeoffThreshold?takeoff.weaponRunSpeed:0;
 }
 private airSpeedBudget(takeoff:Pick<TakeoffState,'kind'|'movementState'|'ads'|'horizontalSpeed'|'weaponRunSpeed'>){
  const p=this.profile;
  const momentumLimit=takeoff.horizontalSpeed+(p.airTakeoffAllowance??.75);
  const run=this.hopRunningSpeed(takeoff);
  const weaponLimit=run>0?run*VALORANT_BUNNY_HOP.runningSpeedCap:takeoff.weaponRunSpeed*(p.airWeaponRunFactor??1.05);
  const scale=this.capScale(takeoff.weaponRunSpeed);
  return Math.min(momentumLimit,weaponLimit,(p.hopSpeedCap??Infinity)*scale,(p.airSpeedLimit??Infinity)*scale);
 }
 /** audio-v8: the rifle-based air caps (1.05-1.10 x 5.4 m/s) scale up for a
  * faster weapon, so knife jumps keep the knife's speed. Slower weapons and
  * ADS are already limited by their own run speed. */
 private capScale(runSpeed:number){return usesAudioRules(this.rules)?Math.max(1,runSpeed/this.weaponSpeedReference):1;}
 private recordTakeoff(time:number,kind:TakeoffState['kind']){
  const p=this.profile,speed=this.m.hypot2(this.velocity.x,this.velocity.z),weaponRun=this.weaponContext?.runSpeed??p.maxSpeed*Math.min(1,this.speedModifier),tactical=p.airModel==='tactical';
  const takeoff:TakeoffState={kind,time,position:plain(this.position),velocity:plain(this.velocity),horizontalSpeed:speed,movementState:speed<.01?'stationary':this.activeInput.crouch?(this.activeInput.walk?'crouch-walking':'crouching'):this.activeInput.walk?'walking':'running',weapon:this.weaponContext?.id??null,weaponRunSpeed:weaponRun,ads:this.weaponContext?.ads??false,speedCap:null,calibration:tactical?'report-provisional':'source-profile'};
  if(tactical)takeoff.speedCap=this.airSpeedBudget(takeoff);
  this.takeoff=takeoff;
 }
 get profileBaseMaxSpeed(){return this.baseSpeed;}
 /** Speed at or below which shots carry no movement penalty. reference-v11: the
  * official deadzone, 27.5% of the held weapon's run speed. */
 get accuracyLimit(){return usesReferenceRules(this.rules)&&this.profile.id==='valorant'?VALORANT_REFERENCE.deadzone*(this.weaponContext?.runSpeed??this.weaponSpeedReference):this.profile.accuracyVelocityThreshold;}
 get accurate(){return this.grounded&&this.speed<=this.accuracyLimit;}
 /** gameplay-v16 landings (VALORANT profile): a missed hop slows the body. */
 private get resistedLandings(){return usesResistedAirRules(this.rules)&&this.profile.airModel==='tactical';}
 /** Share of the top speed allowed now: the landing's retention, recovering linearly over
  * VALORANT_AIR_RESISTANCE.landing.recoverySeconds from the end of the jump buffer. Derived from the
  * last landing (no extra state), and 1 once the body has jumped again. */
 private landingRecovery(time:number){
  if(!(this.lastLanding>this.lastTakeoff))return 1;
  const elapsed=time-(this.lastLanding+this.buffer);if(elapsed<-EPS)return 1;
  const start=resistedLandingRetention(this.landingImpact),recovery=VALORANT_AIR_RESISTANCE.landing.recoverySeconds;
  return Math.min(1,start+(1-start)*Math.max(0,elapsed)/recovery);
 }
 private get buffer(){return Math.max(0,Math.min(.14,this.profile.jumpBufferSeconds??.08));}
 private bodyHeight(){return this.crouch>.5?1.35:1.85;}
 /** Profile changes are controlled horizontal resets at the current position.
  * Air/contact state, vertical momentum and crouch headroom are not invented. */
 configurePhysics(settings:MovementPhysicsSettings,time=this.lastTime){
  const next=resolveMovementPhysics(settings),changed=next.id!==this.profile.id||next.preset!==this.profile.preset;
  this.profile=next;this.baseSpeed=next.maxSpeed;this.setSimulationRules(this.rules);
  if(changed){this.velocity.x=this.velocity.z=0;
    this.previous.copy(this.position);
    this.previousVelocity.copy(this.velocity);
    this.speed=0;
    this.previousSpeed=0;
    this.acceleration.set(0,0,0);
    this.airAcceleration.set(0,0,0);
    this.desiredDirection.set(0,0,0);
    this.braking=false;
    this.deceleration=0;
    this.opposedInput=false;
    this.jumps.reset(time);
    this.lastTakeoff=this.lastLanding=-Infinity;
    this.takeoff=null;
    this.landingPenaltyPending=false;
    this.groundContact=0;
    this.landingSpeed=0;}
  return changed;
 }
 private hopEvent(kind:HopEvent['kind'],time:number,timing:number|null=null){const events=this.hops.events;
   this.hopEventTotal++;
   events.push({kind,time,speed:this.m.hypot2(this.velocity.x,this.velocity.z),inputTimingMs:timing,groundContactSeconds:this.groundContact,position:plain(this.position)});
   if(events.length>64)events.shift();}
 private launch(time:number){
  if(!this.grounded||!this.jumps.canLaunch(time))return false;
  const p=this.profile,window=p.preset==='cs2'?p.landingWindow/2:this.buffer;
  const timing=Number.isFinite(this.lastLanding)?(this.jumps.requestedAt-this.lastLanding)*1000:null;
  const chain=Number.isFinite(this.lastTakeoff)&&time-this.lastLanding<=window+EPS&&timing!==null&&Math.abs(timing)<=window*1000+1e-6;
  if(p.jumpSpeedLimit!==null){
   const run=this.weaponContext?.runSpeed??p.maxSpeed*Math.min(1,this.speedModifier);
   const max=chain&&usesBunnyHopCalibration(this.rules)&&p.airModel==='tactical'&&!this.activeInput.walk&&!this.activeInput.crouch&&!this.weaponContext?.ads
    ?Math.min(run*VALORANT_BUNNY_HOP.runningSpeedCap,(p.hopSpeedCap??Infinity)*this.capScale(run),(p.airSpeedLimit??Infinity)*this.capScale(run)):p.jumpSpeedLimit*(usesAudioRules(this.rules)?this.speedModifier:Math.min(1,this.speedModifier));
   limitContactSpeed(this.m,this.velocity,max);
  }
  this.recordTakeoff(time,'jump');
  this.velocity.y=p.jumpImpulse*(usesBrakingRules(this.rules)&&p.airModel==='tactical'?1-(1-CROUCH_REFERENCE.crouchedJumpScale)*this.crouch:1);
  this.grounded=false;
  this.jumps.consume(time,p);
  this.lastTakeoff=time;
  this.landingPenaltyPending=false;
  this.hops.jumps++;
  if(chain){this.hops.chainedJumps++;
    this.hops.lastInputTimingMs=timing;
    this.hops.speedPreservation=this.landingSpeed>1e-6?this.m.hypot2(this.velocity.x,this.velocity.z)/this.landingSpeed:null;
    if(timing!==null){const h=this.hops;
    h.timingCount++;
    const delta=timing-h.timingMean;
    h.timingMean+=delta/h.timingCount;
    h.timingM2+=delta*(timing-h.timingMean);}}
  this.hopEvent(chain?'chain':'jump',time,chain?timing:null);this.groundContact=0;return true;
 }
 step(input:MoveInput,yaw:number,dt:number,time:number){
  if(!(dt>0)||!Number.isFinite(dt)||!Number.isFinite(time))return;
  const p=this.profile;this.activeInput.walk=input.walk;this.activeInput.crouch=input.crouch;this.lastTime=time;this.collision.obstacles=this.obstacles;
  this.previous.copy(this.position);
  this.previousEyeHeight=this.eyeHeight;
  this.previousVelocity.copy(this.velocity);
  this.previousSpeed=this.m.hypot2(this.velocity.x,this.velocity.z);
  const wasGrounded=this.grounded;
  this.jumps.update(input,time,p);
  let crouchTarget=input.crouch?1:0;if(!crouchTarget&&this.crouch>.5&&!this.collision.canStand(this.position,1.35,1.85,p.radius))crouchTarget=1;
  const crouchBefore=this.crouch;
  this.crouch+=Math.sign(crouchTarget-this.crouch)*Math.min(Math.abs(crouchTarget-this.crouch),dt*(usesBrakingRules(this.rules)?1/CROUCH_REFERENCE.crouchSeconds:8));
  this.eyeHeight=p.standingEyeHeight+(p.crouchingEyeHeight-p.standingEyeHeight)*this.crouch;
  // training-v7: crouching in the air tucks the legs. The feet rise (the eyes
  // stay where they were), so the body falls further and lands later, and the
  // player can clear a higher ledge. Uncrouching in the air lowers the feet
  // again, never below the floor under them.
  if(!wasGrounded&&usesTrainingRules(this.rules)&&this.crouch!==crouchBefore){
   const shift=(usesBrakingRules(this.rules)?CROUCH_REFERENCE.airCrouchTuck:TRAINING_RULES.airCrouchTuck)*(this.crouch-crouchBefore);
   if(shift>0)this.position.y+=shift;
   else{const floor=this.supportContact(this.position.y+.01);this.position.y=Math.max(floor.height,this.position.y+shift);}
  }
  const forward=input.forward,side=input.strafe,modifier=(input.walk?p.walkModifier:1)*(1+(p.crouchModifier-1)*this.crouch)*(forward<0?p.backwardModifier:1)*(Math.abs(side)>0?p.lateralModifier:1)*this.speedModifier;
  const wish=wishMovement(this.m,forward,side,yaw,p.maxSpeed,modifier,this.wish);
  this.desiredDirection.set(wish.x*wish.amount,0,wish.z*wish.amount);
  this.opposedInput=wish.amount>0&&wish.x*this.previousVelocity.x+wish.z*this.previousVelocity.z<-.05;
  const supportBefore=this.supportContact(this.position.y+.01);
  if(this.grounded&&(this.position.y-supportBefore.height>.08||!supportBefore.walkable)){this.grounded=false;this.recordTakeoff(time,'fall');}
  // Manual timing is evaluated before ground friction. Merely holding Space
  // cannot issue a fresh request after a real contact transition.
  // A fresh grounded edge occurs at its own point inside this tick. A zero
  // early-landing buffer must not discard ordinary ground jumps merely because
  // the input arrived between fixed boundaries. Stale edges retain their age.
  const requestTime=this.jumps.requestedAt;
  this.launch(requestTime>=time-dt-EPS&&requestTime<=time?requestTime:time);
  if(this.grounded){
   const resisted=this.resistedLandings;
   if(this.landingPenaltyPending&&time-this.lastLanding>=(resisted?this.buffer:p.landingWindow/2)-EPS){
     const retention=resisted?resistedLandingRetention(this.landingImpact):landingRetention(p,this.landingImpact);
     this.velocity.x*=retention;
     this.velocity.z*=retention;
     this.landingPenaltyPending=false;}
   // gameplay-v16: after a missed hop the top speed climbs back from the landing's retention.
   if(resisted)wish.speed*=this.landingRecovery(time);
   solveGroundMovement(this.m,this.velocity,wish,p,dt);this.airAcceleration.set(0,0,0);
  }else{
   if(!this.takeoff)this.recordTakeoff(time,'fall');
   const takeoff=this.takeoff!;
   if(p.airModel==='tactical'&&(this.rules==='air-steering-v4'||usesBunnyHopCalibration(this.rules))){
    const run=this.hopRunningSpeed(takeoff),diagonal=run>0&&!input.walk&&!input.crouch&&!this.weaponContext?.ads
     ?Math.sign(side)*Math.max(0,Math.min(forward,Math.abs(side))):0;
    const steer=usesResistedAirRules(this.rules)?steerResistedAir:usesAirControlRules(this.rules)?steerUnrealAir:steerTacticalAir;
    steer(this.m,this.velocity,wish,p,dt,this.airAcceleration,takeoff.speedCap,diagonal,run,usesConsistencyRules(this.rules)?this.capScale(takeoff.weaponRunSpeed):1);
   }else solveAirMovement(this.m,this.velocity,wish,p,dt,this.airAcceleration,takeoff.speedCap);
  }
  const beforeVertical=this.velocity.y;
  if(!this.grounded)this.velocity.y=Math.max(-55,this.velocity.y-p.gravity*dt);
  const gravityTime=!this.grounded&&p.verticalIntegration==='ballistic'?(p.gravity>0?Math.min(dt,Math.max(0,(beforeVertical+55)/p.gravity)):dt):0;
  const verticalTravel=gravityTime>0?beforeVertical*gravityTime-.5*p.gravity*gravityTime*gravityTime+this.velocity.y*(dt-gravityTime):this.velocity.y*dt;
  const airborneSweep=this.rules!=='legacy-v2'&&!this.grounded,airborneOldY=this.position.y;
  const collisionOptions=this.collisionOptions;collisionOptions.radius=p.radius;collisionOptions.bodyHeight=this.bodyHeight();collisionOptions.grounded=this.grounded;collisionOptions.stepHeight=p.stepHeight;collisionOptions.maxSlopeCos=p.maxSlopeCos;collisionOptions.minLandingWidth=p.stepMinLandingWidth??.1;
  if(airborneSweep)this.collision.moveAirborne(this.position,this.velocity,dt,verticalTravel,collisionOptions);
  else this.collision.moveHorizontal(this.position,this.velocity,dt,collisionOptions);
  // Tactical vertical motion uses the exact constant-gravity displacement.
  // Legacy replays retain their previous integration and collision order.
  const oldY=airborneSweep?airborneOldY:this.position.y;
  if(!airborneSweep)this.position.y+=verticalTravel;
  const contact=this.supportContact(this.grounded?oldY+p.stepHeight:oldY+.01);
  this.supportHeight=contact.height;
  this.groundNormal.copy(contact.normal);
  if(this.velocity.y<=0&&this.position.y<=contact.height+1e-6){
   const landed=!this.grounded,impact=Math.max(0,-this.velocity.y),dy=airborneSweep?Math.max(0,-verticalTravel):oldY-this.position.y;
   const fraction=dy>EPS?Math.min(1,Math.max(0,(oldY-contact.height)/dy)):1;
   const contactTime=p.preset==='cs2'?time-dt+fraction*dt:time;
   this.position.y=contact.height;
   if(contact.walkable){this.velocity.y=0;this.grounded=true;
    if(landed){this.landedAt=contactTime;
      this.hops.landings++;
      this.hops.lastLandingInterval=Number.isFinite(this.lastLanding)?contactTime-this.lastLanding:null;
      this.lastLanding=contactTime;
      this.landingSpeed=this.m.hypot2(this.velocity.x,this.velocity.z);
      this.groundContact=0;
      this.landingImpact=impact;
      this.landingPenaltyPending=p.preset==='cs2'||this.resistedLandings;
      this.landingSerial++;
      this.lastLandingImpactSpeed=impact;
      this.lastLandingTime=contactTime;
      this.hopEvent('land',contactTime);
     const launchTime=Math.max(contactTime,this.jumps.requestedAt);
     if(this.launch(launchTime)&&time>launchTime){const remainder=time-launchTime;
       this.velocity.y-=p.gravity*remainder;
       this.position.y+=this.velocity.y*remainder+(p.verticalIntegration==='ballistic'?.5*p.gravity*remainder*remainder:0);
      // A buffered CS2-inspired jump can start at contact inside this tick.
      // Its new vertical remainder was not part of the preceding falling sweep.
      if(this.rules!=='legacy-v2')this.collision.resolveCeiling(this.position,this.velocity,contact.height,this.bodyHeight(),p.radius);
     }
    }
   }else{this.grounded=false;const normalSpeed=this.velocity.dot(contact.normal);if(normalSpeed<0)this.velocity.addScaledVector(contact.normal,-normalSpeed);}
  }else if(this.grounded){if(contact.walkable&&contact.height>=oldY-p.stepHeight&&contact.height<=oldY+p.stepHeight)this.position.y=contact.height;else this.grounded=false;}
  if(!airborneSweep)this.collision.resolveCeiling(this.position,this.velocity,oldY,this.bodyHeight(),p.radius);
  if(this.jumps.expire(time)){this.hops.missedInputs++;this.hopEvent('missed',time);}
  this.speed=this.m.hypot2(this.velocity.x,this.velocity.z);this.hops.peakSpeed=Math.max(this.hops.peakSpeed,this.speed);if(this.grounded)this.groundContact+=dt;
  this.acceleration.copy(this.velocity).sub(this.previousVelocity).multiplyScalar(1/dt);this.deceleration=Math.max(0,(this.previousSpeed-this.speed)/dt);
  const brakingPower=this.previousVelocity.x*this.acceleration.x+this.previousVelocity.z*this.acceleration.z;
  this.braking=wasGrounded&&this.grounded&&this.previousSpeed>.08&&this.previousSpeed-this.speed>.0001&&this.deceleration>.1&&brakingPower<-.01;
 }
 reset(position:Vec3Like={x:0,y:0,z:5},time=0,preserveHopStats=false){
  this.position.set(position.x,position.y,position.z);
  this.previous.copy(this.position);
  this.velocity.set(0,0,0);
  this.previousVelocity.set(0,0,0);
  this.acceleration.set(0,0,0);
  this.airAcceleration.set(0,0,0);
  this.desiredDirection.set(0,0,0);
  this.previousSpeed=0;
  this.speed=0;
  this.braking=false;
  this.deceleration=0;
  this.opposedInput=false;
  this.grounded=true;
  this.crouch=0;
  this.eyeHeight=this.previousEyeHeight=this.profile.standingEyeHeight;
  this.landedAt=-100;
  this.jumps.reset(time);
  this.lastTakeoff=this.lastLanding=-Infinity;
  this.takeoff=null;
  this.activeInput={walk:false,crouch:false};
  this.groundContact=0;
  this.landingSpeed=0;
  this.landingPenaltyPending=false;
  this.lastLandingImpactSpeed=0;
  this.lastLandingTime=-Infinity;
  this.lastTime=time;
  this.groundNormal.set(0,1,0);
  this.supportHeight=position.y;
  if(!preserveHopStats)this.hops={jumps:0,chainedJumps:0,missedInputs:0,landings:0,peakSpeed:0,lastLandingInterval:null,lastInputTimingMs:null,timingMean:0,timingM2:0,timingCount:0,speedPreservation:null,events:[]};
 }
 createState():MovementState{const state={values:new Float64Array(STATE_SLOTS),takeoffWeapon:null,weaponId:null,eventTotal:0};this.saveState(state);return state;}
 /** Writes the full simulation state; a later loadState() resumes bit for bit. */
 saveState(state:MovementState){
  const v=state.values,h=this.hops,t=this.takeoff;let i=0;
  v[i++]=this.position.x;v[i++]=this.position.y;v[i++]=this.position.z;
  v[i++]=this.previous.x;v[i++]=this.previous.y;v[i++]=this.previous.z;
  v[i++]=this.velocity.x;v[i++]=this.velocity.y;v[i++]=this.velocity.z;
  v[i++]=this.previousVelocity.x;v[i++]=this.previousVelocity.y;v[i++]=this.previousVelocity.z;
  v[i++]=this.acceleration.x;v[i++]=this.acceleration.y;v[i++]=this.acceleration.z;
  v[i++]=this.desiredDirection.x;v[i++]=this.desiredDirection.y;v[i++]=this.desiredDirection.z;
  v[i++]=this.airAcceleration.x;v[i++]=this.airAcceleration.y;v[i++]=this.airAcceleration.z;
  v[i++]=this.groundNormal.x;v[i++]=this.groundNormal.y;v[i++]=this.groundNormal.z;
  v[i++]=this.previousSpeed;v[i++]=this.braking?1:0;v[i++]=this.deceleration;v[i++]=this.opposedInput?1:0;
  v[i++]=this.supportHeight;v[i++]=this.speedModifier;v[i++]=this.grounded?1:0;v[i++]=this.crouch;
  v[i++]=this.eyeHeight;v[i++]=this.previousEyeHeight;v[i++]=this.speed;v[i++]=this.landedAt;
  v[i++]=this.landingSerial;v[i++]=this.lastLandingImpactSpeed;v[i++]=this.lastLandingTime;
  v[i++]=this.activeInput.walk?1:0;v[i++]=this.activeInput.crouch?1:0;
  v[i++]=this.lastTakeoff;v[i++]=this.lastLanding;v[i++]=this.landingSpeed;v[i++]=this.groundContact;
  v[i++]=this.landingPenaltyPending?1:0;v[i++]=this.landingImpact;v[i++]=this.lastTime;
  v[i++]=h.jumps;v[i++]=h.chainedJumps;v[i++]=h.missedInputs;v[i++]=h.landings;v[i++]=h.peakSpeed;
  v[i++]=h.lastLandingInterval===null?0:1;v[i++]=h.lastLandingInterval??0;
  v[i++]=h.lastInputTimingMs===null?0:1;v[i++]=h.lastInputTimingMs??0;
  v[i++]=h.timingMean;v[i++]=h.timingM2;v[i++]=h.timingCount;
  v[i++]=h.speedPreservation===null?0:1;v[i++]=h.speedPreservation??0;
  this.jumps.save(v,i);i+=7;
  v[i++]=t?1:0;
  if(t){v[i++]=TAKEOFF_KINDS.indexOf(t.kind);v[i++]=t.time;
   v[i++]=t.position.x;v[i++]=t.position.y;v[i++]=t.position.z;
   v[i++]=t.velocity.x;v[i++]=t.velocity.y;v[i++]=t.velocity.z;
   v[i++]=t.horizontalSpeed;v[i++]=MOVEMENT_STATES.indexOf(t.movementState);v[i++]=t.weaponRunSpeed;v[i++]=t.ads?1:0;
   v[i++]=t.speedCap===null?0:1;v[i++]=t.speedCap??0;v[i++]=CALIBRATIONS.indexOf(t.calibration);}
  else i+=15;
  const w=this.weaponContext;v[i++]=w?1:0;v[i++]=w?w.runSpeed:0;v[i++]=w&&w.ads?1:0;
  state.weaponId=w?w.id:null;
  state.takeoffWeapon=t?t.weapon:null;state.eventTotal=this.hopEventTotal;
 }
 /** Restores a state saved from a Movement with the same configuration. Hop
  * events after the snapshot are removed; at most the last 64 are kept, so a
  * rollback across more than 64 events cannot bring back older ones. */
 loadState(state:MovementState){
  const v=state.values,h=this.hops;let i=0;
  this.position.set(v[i++],v[i++],v[i++]);this.previous.set(v[i++],v[i++],v[i++]);
  this.velocity.set(v[i++],v[i++],v[i++]);this.previousVelocity.set(v[i++],v[i++],v[i++]);
  this.acceleration.set(v[i++],v[i++],v[i++]);this.desiredDirection.set(v[i++],v[i++],v[i++]);
  this.airAcceleration.set(v[i++],v[i++],v[i++]);this.groundNormal.set(v[i++],v[i++],v[i++]);
  this.previousSpeed=v[i++];this.braking=v[i++]!==0;this.deceleration=v[i++];this.opposedInput=v[i++]!==0;
  this.supportHeight=v[i++];this.speedModifier=v[i++];this.grounded=v[i++]!==0;this.crouch=v[i++];
  this.eyeHeight=v[i++];this.previousEyeHeight=v[i++];this.speed=v[i++];this.landedAt=v[i++];
  this.landingSerial=v[i++];this.lastLandingImpactSpeed=v[i++];this.lastLandingTime=v[i++];
  this.activeInput.walk=v[i++]!==0;this.activeInput.crouch=v[i++]!==0;
  this.lastTakeoff=v[i++];this.lastLanding=v[i++];this.landingSpeed=v[i++];this.groundContact=v[i++];
  this.landingPenaltyPending=v[i++]!==0;this.landingImpact=v[i++];this.lastTime=v[i++];
  h.jumps=v[i++];h.chainedJumps=v[i++];h.missedInputs=v[i++];h.landings=v[i++];h.peakSpeed=v[i++];
  h.lastLandingInterval=v[i++]!==0?v[i]:null;i++;
  h.lastInputTimingMs=v[i++]!==0?v[i]:null;i++;
  h.timingMean=v[i++];h.timingM2=v[i++];h.timingCount=v[i++];
  h.speedPreservation=v[i++]!==0?v[i]:null;i++;
  this.jumps.load(v,i);i+=7;
  if(v[i++]!==0){
   const kind=TAKEOFF_KINDS[v[i++]],time=v[i++];
   const position={x:v[i++],y:v[i++],z:v[i++]},velocity={x:v[i++],y:v[i++],z:v[i++]};
   const horizontalSpeed=v[i++],movementState=MOVEMENT_STATES[v[i++]],weaponRunSpeed=v[i++],ads=v[i++]!==0;
   const speedCap=v[i++]!==0?v[i]:null;i++;
   this.takeoff={kind,time,position,velocity,horizontalSpeed,movementState,weapon:state.takeoffWeapon,weaponRunSpeed,ads,speedCap,calibration:CALIBRATIONS[v[i++]]};
  }else{this.takeoff=null;i+=15;}
  if(v[i++]!==0){const runSpeed=v[i++],ads=v[i++]!==0,w=this.weaponContext;
   if(w){w.id=state.weaponId!;w.runSpeed=runSpeed;w.ads=ads;}else this.weaponContext={id:state.weaponId!,runSpeed,ads};
  }else{this.weaponContext=null;i+=2;}
  const extra=Math.min(h.events.length,Math.max(0,this.hopEventTotal-state.eventTotal));
  if(extra>0)h.events.length-=extra;
  this.hopEventTotal=state.eventTotal;
 }
 clearJumpInput(){this.jumps.clear();}
 /** Obstacles that move between ticks (platforms, crates near the body), in
  * addition to the static map. Rulesets from materials-v3 on collide with them. */
 setMovers(movers:readonly Obstacle[]){this.collision.movers=movers;}
 /** The obstacle under the feet, or null in the air and on the y=0 floor. */
 groundObstacle():Obstacle|null{return this.grounded?this.supportContact(this.position.y+.01).obstacle:null;}
 /** Moves the body with what it stands on, without touching its own velocity.
  * Walls still stop it, and it does not rise into a ceiling. Returns true when it moved the whole way. */
 carry(dx:number,dy:number,dz:number):boolean{
  if(!Number.isFinite(dx)||!Number.isFinite(dy)||!Number.isFinite(dz))return false;
  const p=this.profile,o=this.collisionOptions,height=this.bodyHeight(),from=this.vec().copy(this.position);let free=true;
  if(dy){this.position.y+=dy;if(dy>0&&!this.collision.canOccupy(this.position,height,p.radius,p.maxSlopeCos)){this.position.y=from.y;free=false;}}
  if(dx||dz){o.radius=p.radius;o.bodyHeight=height;o.grounded=false;o.stepHeight=p.stepHeight;o.maxSlopeCos=p.maxSlopeCos;o.minLandingWidth=p.stepMinLandingWidth??.1;
   if(this.collision.moveHorizontal(this.position,this.vec(dx,0,dz),1,o))free=false;}
  return free;
 }
 /** Adds velocity from outside (a jump pad, a blast). An upward push or a push in
  * the air starts a new flight whose speed budget covers the pushed speed. */
 push(x:number,y:number,z:number,time=this.lastTime){
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))return;
  this.velocity.x+=x;this.velocity.y+=y;this.velocity.z+=z;this.speed=this.m.hypot2(this.velocity.x,this.velocity.z);
  if(this.grounded&&!(y>0)){this.velocity.y=0;return;}
  this.grounded=false;this.landingPenaltyPending=false;this.recordTakeoff(time,'fall');
  const takeoff=this.takeoff!;if(takeoff.speedCap!==null)takeoff.speedCap=Math.max(takeoff.speedCap,this.speed);
 }
 capturePose(map:string,yaw:number,pitch:number,time=this.lastTime):MovementPose {
  return{schema:1,map,physicsVersion:this.physicsVersion,profile:this.profile.id,preset:this.profile.preset,capturedAt:time,position:plain(this.position),velocity:plain(this.velocity),yaw,pitch,crouch:this.crouch,grounded:this.grounded,takeoff:this.takeoff?{...this.takeoff,position:plain(this.takeoff.position),velocity:plain(this.takeoff.velocity)}:null};
 }
 /** Repositions a practice attempt without awarding a landing or jump event.
  * Inputs and chain timing are cleared; real velocity and the original airborne
  * budget resume. The caller resets sound/braking encounter trackers separately. */
 restorePose(pose:MovementPose,currentMap:string,time=this.lastTime,bounds:readonly number[]=[-256,-256,512,512]):MovementRestore {
  const fail=(reason:MovementRestoreFailure):MovementRestore=>({ok:false,reason}),p=this.profile;
  if(!pose||pose.schema!==1||pose.map!==currentMap||pose.physicsVersion!==this.physicsVersion||pose.profile!==p.id||pose.preset!==p.preset)return fail('mismatch');
  const finiteVec=(v:Vec3Like)=>!!v&&[v.x,v.y,v.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=1000);
  if(!finiteVec(pose.position)||!finiteVec(pose.velocity)||![pose.yaw,pose.pitch,pose.crouch,pose.capturedAt,time].every(Number.isFinite)||Math.abs(pose.yaw)>1e9||Math.abs(pose.pitch)>1.55||pose.crouch<0||pose.crouch>1||pose.capturedAt<0||time<0||typeof pose.grounded!=='boolean'||this.m.hypot2(pose.velocity.x,pose.velocity.z)>100||pose.velocity.y< -55||pose.velocity.y>Math.max(20,p.jumpImpulse))return fail('invalid-values');
  if(bounds.length<4||!bounds.slice(0,4).every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0)return fail('invalid-bounds');
  const position=this.vec(pose.position.x,pose.position.y,pose.position.z),radius=p.radius,bodyHeight=pose.crouch>.5?1.35:1.85;
  if(position.x-radius<bounds[0]||position.x+radius>bounds[0]+bounds[2]||position.z-radius<bounds[1]||position.z+radius>bounds[1]+bounds[3]||position.y<-.01||position.y>64)return fail('out-of-bounds');
  this.collision.obstacles=this.obstacles;
  const support=this.rules==='legacy-v2'?this.collision.support(position,position.y+.05,p.maxSlopeCos):this.collision.supportFootprint(position,position.y+.05,radius,p.maxSlopeCos,p.stepMinLandingWidth??.1);
  if(pose.grounded){if(!support.walkable||Math.abs(position.y-support.height)>.05)return fail('no-support');position.y=support.height;}
  else if(position.y<=support.height+1e-6)return fail('inside-support');
  if(!this.collision.canOccupy(position,bodyHeight,radius,p.maxSlopeCos))return fail('blocked');
  const takeoff=pose.takeoff;
  if(!pose.grounded){
   if(!takeoff||!['jump','fall'].includes(takeoff.kind)||!finiteVec(takeoff.position)||!finiteVec(takeoff.velocity)||![takeoff.time,takeoff.horizontalSpeed,takeoff.weaponRunSpeed].every(Number.isFinite)||takeoff.horizontalSpeed<0||takeoff.horizontalSpeed>100||takeoff.weaponRunSpeed<=0||takeoff.weaponRunSpeed>20||takeoff.time>pose.capturedAt+1e-6||takeoff.speedCap!==null&&(!Number.isFinite(takeoff.speedCap)||takeoff.speedCap<0||takeoff.speedCap>100))return fail('invalid-takeoff');
   if(p.airModel==='tactical'){
    const cap=this.airSpeedBudget(takeoff);
    if(takeoff.speedCap===null||takeoff.speedCap>cap+1e-6||this.m.hypot2(pose.velocity.x,pose.velocity.z)>takeoff.speedCap+1e-6)return fail('invalid-air-budget');
   }
  }
  const normal=support.normal.clone(),supportHeight=support.height;
  this.reset(position,time,true);this.crouch=pose.crouch;this.eyeHeight=this.previousEyeHeight=p.standingEyeHeight+(p.crouchingEyeHeight-p.standingEyeHeight)*pose.crouch;
  this.velocity.set(pose.velocity.x,pose.grounded?0:pose.velocity.y,pose.velocity.z);
  this.previousVelocity.copy(this.velocity);
  this.speed=this.previousSpeed=this.m.hypot2(this.velocity.x,this.velocity.z);
  this.grounded=pose.grounded;
  this.groundNormal.copy(normal);
  this.supportHeight=supportHeight;
  this.takeoff=!pose.grounded&&takeoff?{...takeoff,time:Math.max(0,time-(pose.capturedAt-takeoff.time)),position:plain(takeoff.position),velocity:plain(takeoff.velocity)}:null;
  this.activeInput={walk:false,crouch:pose.crouch>.5};return{ok:true,yaw:pose.yaw,pitch:pose.pitch};
 }
 /** Jumps launched so far, and the latest launch (time, position, speed). */
 get jumpCount(){return this.hops.jumps;}
 lastJump(){for(let i=this.hops.events.length-1;i>=0;i--){const e=this.hops.events[i];if(e.kind==='jump'||e.kind==='chain')return e;}return null;}
 hopSnapshot():HopSnapshot{const h=this.hops;
   return{jumps:h.jumps,chainedJumps:h.chainedJumps,missedInputs:h.missedInputs,landings:h.landings,peakSpeed:h.peakSpeed,lastLandingInterval:h.lastLandingInterval,lastInputTimingMs:h.lastInputTimingMs,timingMeanMs:h.timingCount?h.timingMean:null,timingDeviationMs:h.timingCount>1?Math.sqrt(h.timingM2/(h.timingCount-1)):null,groundContactSeconds:this.groundContact,speedPreservation:h.speedPreservation,events:h.events.map(e=>({...e,position:plain(e.position)}))};}
 physicsSnapshot(){const takeoff=this.takeoff?{...this.takeoff,position:plain(this.takeoff.position),velocity:plain(this.takeoff.velocity)}:null;
   const speed=this.m.hypot2(this.velocity.x,this.velocity.z),p=this.profile;
   return{takeoff,profile:p.id,label:p.label,preset:p.preset,horizontalSpeed:speed,verticalSpeed:this.velocity.y,velocity:plain(this.velocity),velocityDirection:{x:speed>EPS?this.velocity.x/speed:0,y:0,z:speed>EPS?this.velocity.z/speed:0},acceleration:plain(this.acceleration),airAcceleration:plain(this.airAcceleration),wishDirection:plain(this.desiredDirection),groundNormal:plain(this.groundNormal),supportHeight:this.supportHeight,grounded:this.grounded,lastJumpAt:Number.isFinite(this.lastTakeoff)?this.lastTakeoff:null,lastLandingAt:Number.isFinite(this.lastLanding)?this.lastLanding:null,jumpTimingMs:this.hops.lastInputTimingMs,chainedJumps:this.hops.chainedJumps,landingRetention:this.hops.speedPreservation,effectiveJumpBufferMs:this.buffer*1000,landingWindowMs:p.landingWindow*1000,jumpSpamBlockedUntil:Number.isFinite(this.jumps.blockedUntil)?this.jumps.blockedUntil:null};}
 estimateReadyTime(input:MoveInput,yaw:number,dt=1/120,threshold=this.profile.accuracyVelocityThreshold){
  if(!this.grounded)return null;
  const v=this.velocity.clone(),p=this.profile,modifier=(input.walk?p.walkModifier:1)*(1+(p.crouchModifier-1)*this.crouch)*(input.forward<0?p.backwardModifier:1)*(Math.abs(input.strafe)>0?p.lateralModifier:1)*this.speedModifier,wish=wishMovement(this.m,input.forward,input.strafe,yaw,p.maxSpeed,modifier);
  if(wish.amount&&wish.x*v.x+wish.z*v.z>=0&&this.speed>threshold)return null;
  for(let n=0;n<240;n++){if(this.m.hypot2(v.x,v.z)<=threshold)return n*dt;solveGroundMovement(this.m,v,wish,p,dt);}return null;
 }
}

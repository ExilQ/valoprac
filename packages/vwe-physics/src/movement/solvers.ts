import {VALORANT_AIR_CONTROL,VALORANT_AIR_RESISTANCE,VALORANT_AIR_STEERING,VALORANT_BUNNY_HOP} from '../config/movement';
import type {Vec3} from '../math/vec3';
import type {MathLib} from '../math/mathlib';
import type {MovementPhysicsProfile} from '../config/movement';

export interface WishMovement {x:number;z:number;amount:number;speed:number;}
/** Camera pitch is deliberately absent: only the horizontal camera basis
 * affects a movement request. Fractional tick intent remains fractional. */
export function wishMovement(m:MathLib,forward:number,side:number,yaw:number,maxSpeed:number,modifier:number,out?:WishMovement):WishMovement{
 const length=m.hypot2(forward,side),amount=Math.min(1,length),normal=length>0?1/length:0;
 forward*=normal;side*=normal;const sin=m.sin(yaw),cos=m.cos(yaw);
 const x=side*cos-forward*sin,z=-forward*cos-side*sin,speed=maxSpeed*modifier*amount;
 if(!out)return{x,z,amount,speed};
 out.x=x;out.z=z;out.amount=amount;out.speed=speed;return out;
}
export function friction(m:MathLib,v:Vec3,dt:number,coefficient:number,stopSpeed=0,constant=0){
 const speed=m.hypot2(v.x,v.z);if(speed<=1e-12)return;
 const next=Math.max(0,speed-(Math.max(speed,stopSpeed)*coefficient+constant)*dt);v.x*=next/speed;v.z*=next/speed;
}
export function solveGroundMovement(m:MathLib,v:Vec3,w:WishMovement,p:MovementPhysicsProfile,dt:number){
 if(p.groundModel==='source'){
  // The trainer's walk/crouch modifiers reduce wish speed. Scale stop-speed
  // with that request so its minimum friction cannot overpower every legal
  // low-speed acceleration tick. Neutral braking keeps the full stop scale.
  const stopScale=w.amount>0?Math.min(1,w.speed/p.maxSpeed):1;
  friction(m,v,dt,p.friction,p.groundStopSpeed*stopScale);
  if(w.amount>0){const current=v.x*w.x+v.z*w.z,add=Math.min(p.groundAcceleration*w.speed*dt,Math.max(0,w.speed-current));
    v.x+=w.x*add;
    v.z+=w.z*add;
    const speed=m.hypot2(v.x,v.z);
    if(speed>w.speed&&current>=0){v.x*=w.speed/speed;
    v.z*=w.speed/speed;}}
  return;
 }
 if(w.amount<=0){friction(m,v,dt,p.friction,0,p.groundDeceleration);return;}
 // A short press within a tick receives only its fraction of the impulse.
 if(w.amount<1)friction(m,v,dt*(1-w.amount),p.friction,0,p.groundDeceleration);
 if(p.counterFriction!==undefined&&p.counterDeceleration!==undefined&&w.x*v.x+w.z*v.z<0){
  // reference-v11 counter-strafe: brake the current motion (fitted to Riot's
  // timings), then any part of the input across the old motion accelerates.
  const speed=m.hypot2(v.x,v.z),ux=v.x/speed,uz=v.z/speed;
  // braking-v12: counter-strafing never brakes less than releasing the key.
  const weaker=p.overMaxBraking&&p.friction*speed+p.groundDeceleration>p.counterFriction*speed+p.counterDeceleration;
  friction(m,v,dt*w.amount,weaker?p.friction:p.counterFriction,0,weaker?p.groundDeceleration:p.counterDeceleration);
  const across=w.x*(-uz)+w.z*ux;
  if(Math.abs(across)>1e-9){const add=Math.min(p.groundAcceleration*dt*w.amount*Math.abs(across),w.speed*Math.abs(across));
    v.x+=-uz*Math.sign(across)*add;
    v.z+=ux*Math.sign(across)*add;}
  return;
 }
 if(p.overMaxBraking){
  // braking-v12 (Unreal CalcVelocity): faster than the wished speed, brake as
  // when releasing the keys, never below that speed while still moving its way.
  const speed=m.hypot2(v.x,v.z);
  if(speed>w.speed+1e-9&&w.x*v.x+w.z*v.z>0){
   const ox=v.x/speed,oz=v.z/speed;friction(m,v,dt,p.friction,0,p.groundDeceleration);
   const braked=m.hypot2(v.x,v.z);
   if(braked<=w.speed){v.x=ox*w.speed;v.z=oz*w.speed;}
   else{
    // Still above the wished speed: input only turns the motion, clamped to
    // the current speed (Unreal clamps input acceleration to it).
    const nx=v.x+w.x*p.groundAcceleration*dt*w.amount,nz=v.z+w.z*p.groundAcceleration*dt*w.amount,length=m.hypot2(nx,nz);
    if(length>1e-12){v.x=nx/length*braked;v.z=nz/length*braked;}
    return;
   }
  }
 }
 const dot=w.x*v.x+w.z*v.z,acceleration=dot<0?p.reverseAcceleration:p.groundAcceleration,tx=w.x*w.speed-v.x,tz=w.z*w.speed-v.z,length=m.hypot2(tx,tz),amount=Math.min(length,acceleration*dt*w.amount);
 if(length>1e-12){v.x+=tx/length*amount;v.z+=tz/length*amount;}
}
/** Steer the existing horizontal momentum with a bounded lateral acceleration
 * expressed as a turn rate. Only the component along the velocity adds speed
 * or brakes. Thus a sideways input can curve a run at its speed cap. */
export function steerTacticalAir(m:MathLib,v:Vec3,w:WishMovement,p:MovementPhysicsProfile,dt:number,out:Vec3,takeoffCap:number|null,diagonalStrafe=0,runSpeed=0,capScale=1){
 const beforeX=v.x,beforeZ=v.z,speed=m.hypot2(beforeX,beforeZ);
 // capScale (consistency-v9): the profile's rifle-based caps scale with the
 // takeoff weapon's run speed, so a faster weapon is not cut to rifle speed.
 const standardCap=Math.min(takeoffCap??Infinity,(p.airSpeedLimit??Infinity)*capScale,(p.hopSpeedCap??Infinity)*capScale);
 const cap=runSpeed>0?(takeoffCap??standardCap):standardCap;
 if(w.amount>0){
  const wishSpeed=Math.min(p.airMaxSpeed*w.amount,w.speed),impulse=p.airAcceleration*w.amount*dt;
  if(speed<1e-9){
   const next=Math.min(impulse,wishSpeed,cap);v.x=w.x*next;v.z=w.z*next;
  }else{
   const dot=(beforeX*w.x+beforeZ*w.z)/speed,cross=(beforeX*w.z-beforeZ*w.x)/speed;
   const reverse=dot<=m.cos((p.reverseAirThresholdDegrees??150)*Math.PI/180)+1e-12;
   const response=reverse?(p.reverseAirSteeringMultiplier??.5):1;
   const projection=dot*speed;
   const throttle=Math.min(impulse*response,Math.max(0,wishSpeed-projection))*dot;
   // The small extra speed requires a forward diagonal cut into the
   // current heading. Steeper turns and straight travel receive no bonus.
   const gain=runSpeed*VALORANT_BUNNY_HOP.diagonalAcceleration*dt*Math.max(0,2*diagonalStrafe*cross*Math.max(0,dot));
   const ordinaryLimit=Math.min(standardCap,runSpeed*(p.airWeaponRunFactor??1.05));
   const ordinary=runSpeed>0?Math.min(throttle,Math.max(0,ordinaryLimit-speed)):throttle;
   const next=Math.min(cap,Math.max(0,speed+ordinary+gain));
   const angle=m.atan2(cross,dot),limit=VALORANT_AIR_STEERING.maxTurnRate*w.amount*response*dt*Math.abs(cross);
   const turn=Math.sign(angle)*Math.min(limit,Math.abs(angle)),cos=m.cos(turn),sin=m.sin(turn);
   v.x=(beforeX*cos-beforeZ*sin)*(next/speed);v.z=(beforeX*sin+beforeZ*cos)*(next/speed);
  }
 }
 limitContactSpeed(m,v,cap);
 out.set((v.x-beforeX)/dt,0,(v.z-beforeZ)/dt);
}

/** air-control-v15: VALORANT air control as Unreal's falling CalcVelocity. The
 * velocity moves toward its own speed along the input direction (a side input
 * turns it and keeps its speed; an opposite input brakes and then reverses), then the input
 * accelerates it, clamped to the wished speed or to the current speed when that
 * is higher. No reverse-input penalty and no per-tick turn-rate limit apply.
 * The exponential factor keeps the result independent of the step size. */
export function steerUnrealAir(m:MathLib,v:Vec3,w:WishMovement,p:MovementPhysicsProfile,dt:number,out:Vec3,takeoffCap:number|null,diagonalStrafe=0,runSpeed=0,capScale=1){
 const beforeX=v.x,beforeZ=v.z,speed=m.hypot2(beforeX,beforeZ);
 const standardCap=Math.min(takeoffCap??Infinity,(p.airSpeedLimit??Infinity)*capScale,(p.hopSpeedCap??Infinity)*capScale);
 const cap=runSpeed>0?(takeoffCap??standardCap):standardCap;
 if(w.amount>0){
  // With a running hop, ordinary input accelerates only to the weapon's run
  // allowance (as in steerTacticalAir); the diagonal gain alone reaches the cap.
  const ordinaryLimit=runSpeed>0?Math.min(standardCap,runSpeed*(p.airWeaponRunFactor??1.05)):Infinity;
  const wishSpeed=Math.min(p.airMaxSpeed*w.amount,w.speed,ordinaryLimit),impulse=p.airAcceleration*w.amount*dt;
  const dot=speed>1e-9?(beforeX*w.x+beforeZ*w.z)/speed:0,cross=speed>1e-9?(beforeX*w.z-beforeZ*w.x)/speed:0;
  const turn=1-m.exp(-VALORANT_AIR_CONTROL.lateralFriction*w.amount*dt);
  v.x+=(w.x*speed-v.x)*turn;
  v.z+=(w.z*speed-v.z)*turn;
  // VALORANT keeps speed through an air turn: when the input does not oppose the
  // motion, only the direction of that blend is used. An opposing input brakes.
  const blended=m.hypot2(v.x,v.z);
  if(dot>=0&&blended>1e-9){v.x*=speed/blended;v.z*=speed/blended;}
  const turned=m.hypot2(v.x,v.z),limit=Math.max(wishSpeed,turned);
  v.x+=w.x*impulse;
  v.z+=w.z*impulse;
  const accelerated=m.hypot2(v.x,v.z);
  if(accelerated>limit){v.x*=limit/accelerated;v.z*=limit/accelerated;}
  // The bunny-hop gain (refitted for this model) still needs a forward
  // diagonal cut into the takeoff heading; the takeoff cap bounds it below.
  const gain=runSpeed*VALORANT_AIR_CONTROL.diagonalAcceleration*dt*Math.max(0,2*diagonalStrafe*cross*Math.max(0,dot));
  const now=m.hypot2(v.x,v.z);
  if(gain>0&&now>1e-9){const next=now+gain;v.x*=next/now;v.z*=next/now;}
 }
 limitContactSpeed(m,v,cap);
 out.set((v.x-beforeX)/dt,0,(v.z-beforeZ)/dt);
}

/** gameplay-v16: Unreal's stock falling CalcVelocity (FallingLateralFriction 0). Input adds
 * MaxAcceleration x AirControl along the input direction and never rotates the existing velocity;
 * the result may not pass the larger of the wished speed and the speed it already had. An opposing
 * input therefore brakes only at that rate, and no input keeps the takeoff momentum. */
export function steerResistedAir(m:MathLib,v:Vec3,w:WishMovement,p:MovementPhysicsProfile,dt:number,out:Vec3,takeoffCap:number|null,diagonalStrafe=0,runSpeed=0,capScale=1){
 const beforeX=v.x,beforeZ=v.z,speed=m.hypot2(beforeX,beforeZ);
 const standardCap=Math.min(takeoffCap??Infinity,(p.airSpeedLimit??Infinity)*capScale,(p.hopSpeedCap??Infinity)*capScale);
 const cap=runSpeed>0?(takeoffCap??standardCap):standardCap;
 if(w.amount>0){
  const ordinaryLimit=runSpeed>0?Math.min(standardCap,runSpeed*(p.airWeaponRunFactor??1.05)):Infinity;
  const wishSpeed=Math.min(p.airMaxSpeed*w.amount,w.speed,ordinaryLimit);
  const impulse=VALORANT_AIR_RESISTANCE.maxAcceleration*VALORANT_AIR_RESISTANCE.airControl*w.amount*dt;
  const dot=speed>1e-9?(beforeX*w.x+beforeZ*w.z)/speed:0,cross=speed>1e-9?(beforeX*w.z-beforeZ*w.x)/speed:0;
  const limit=Math.max(wishSpeed,speed);
  v.x+=w.x*impulse;
  v.z+=w.z*impulse;
  const accelerated=m.hypot2(v.x,v.z);
  if(accelerated>limit){v.x*=limit/accelerated;v.z*=limit/accelerated;}
  // A chained running hop keeps the small forward-diagonal gain (VALORANT_BUNNY_HOP.diagonalAcceleration).
  const gain=runSpeed*VALORANT_BUNNY_HOP.diagonalAcceleration*dt*Math.max(0,2*diagonalStrafe*cross*Math.max(0,dot));
  const now=m.hypot2(v.x,v.z);
  if(gain>0&&now>1e-9){const next=now+gain;v.x*=next/now;v.z*=next/now;}
 }
 limitContactSpeed(m,v,cap);
 out.set((v.x-beforeX)/dt,0,(v.z-beforeZ)/dt);
}
/** gameplay-v16: horizontal speed kept by a landing that did not chain into a jump. */
export function resistedLandingRetention(impactVelocity:number){const l=VALORANT_AIR_RESISTANCE.landing;
 return Math.max(l.minimum,Math.min(1,l.retention-Math.max(0,impactVelocity)*l.impactPenalty));}

/** A takeoff budget restricts tactical air steering only. Callers without a
 * takeoff (unit probes / ledge fallback) retain the profile's explicit cap. */
export function solveAirMovement(m:MathLib,v:Vec3,w:WishMovement,p:MovementPhysicsProfile,dt:number,out:Vec3,airSpeedCap:number|null=null){
 const beforeX=v.x,beforeZ=v.z;
 if(w.amount>0){
  const current=v.x*w.x+v.z*w.z;
  // Wish speed already includes the fraction of a short input pulse. Respect
  // walk/crouch/weapon/ADS modifiers without multiplying that fraction twice.
  const limit=p.airModel==='projection'?Math.min(w.speed,p.airWishSpeedCap):Math.min(p.airMaxSpeed*w.amount,w.speed);
  const speed=m.hypot2(v.x,v.z),reverse=p.airModel==='tactical'&&speed>1e-9&&current/speed<=m.cos((p.reverseAirThresholdDegrees??150)*Math.PI/180)+1e-12;
  const steering=reverse?(p.reverseAirSteeringMultiplier??.5):1;
  const requested=p.airModel==='projection'?p.airAcceleration*w.speed*dt:p.airAcceleration*w.amount*dt*steering;
  const add=Math.min(requested,Math.max(0,limit-current));v.x+=w.x*add;v.z+=w.z*add;
 }
 // Tactical air control has an explicit small horizontal allowance. Source
 // presets constrain contact/takeoff speed instead of rotating/clamping each
 // airborne velocity vector, retaining projection-based strafe behavior.
 if(p.airSpeedLimit!==null){const cap=Math.min(p.hopSpeedCap??p.airSpeedLimit,airSpeedCap??Infinity),speed=m.hypot2(v.x,v.z);if(speed>cap){v.x*=cap/speed;v.z*=cap/speed;}}
 out.set((v.x-beforeX)/dt,0,(v.z-beforeZ)/dt);
}
export function limitContactSpeed(m:MathLib,v:Vec3,limit:number|null){const speed=m.hypot2(v.x,v.z);if(limit!==null&&speed>limit&&speed>0){v.x*=limit/speed;v.z*=limit/speed;}}
export function landingRetention(p:MovementPhysicsProfile,impactVelocity:number){return Math.max(.5,1-p.landingFriction-Math.max(0,impactVelocity)*p.landingImpactPenalty);}

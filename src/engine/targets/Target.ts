import {BOT_DIFFICULTY} from './locomotion';
import {stride} from './stride';
import {intersectCharacterPart,missesCharacterPart} from './CharacterShape';
import {FIELD_CHARACTER_GEOMETRY,usesBodyFacing,usesCrouchStance,usesSpanReturn,usesDistinctStrafes,usesDirectionalGait,usesTailoredRig,
  type CharacterGeometryVersion} from './characterProfile';
import {AIR_TUCK,FOOTWORK,airLegs,emptyGaitPose,gaitAdvance,gaitPose,travelTwist} from './gait';
import {tagPace,type Tag} from '../../config/combat';
import {MOVEMENT} from '../../config/movement';
import { Box3, Matrix4, Object3D, Ray, Sphere, Vector3 } from 'three';
import type { Behavior, HitZone } from '../types';
import { SeededRandom } from '../simulation/random';
export interface HitPart {zone:HitZone;node:Object3D;shape:'sphere'|'box';size:Vector3;inverse:Matrix4;box:Box3;sphere:Sphere}
const MIXED_PATTERNS=['short','long','reactive','stopGo','wide','crouch'] as const;
/** field-agent-6 strafe shapes: a wide swing's reach and its hold at the edge (s); a long
 * strafe's timer, long enough that it turns at the edge of its span. */
const WIDE_SWING_SPAN=4.2,WIDE_SWING_HOLD=[.2,.34] as const,LONG_RUN_SECONDS=[2.4,3.4] as const;
/** Half the x range a pattern swings over around its centre (m). */
function swingSpan(pattern:Behavior,distinct:boolean){
  return pattern==='short'?.85:distinct&&pattern==='wide'?WIDE_SWING_SPAN:pattern==='long'||pattern==='wide'?3.1:pattern==='peek'?1.25:2.4;
}
/** field-agent-6 mixed movement keeps each sub-pattern for two turns (one run edge to edge). */
const MIXED_TURNS=2;
/** field-agent-6 mixed movement: a new sub-pattern swings around where the target is, kept within
 * a wide swing's reach of the anchor, so a short sub-pattern stays short wherever it starts. */
function mixedCentre(anchor:number,x:number,pattern:Behavior){
  const room=Math.max(0,WIDE_SWING_SPAN-swingSpan(pattern,true));return Math.min(anchor+room,Math.max(anchor-room,x));
}
const localRay=new Ray(),localHit=new Vector3(),worldHit=new Vector3(),model=new Matrix4(),modelInverse=new Matrix4();
/** Fastest a field-agent-5 body turns toward where it looks (rad/s): half a turn in ~0.26 s. */
export const BODY_TURN_RATE=12;
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const smooth01=(x:number)=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t);};

// VWE 4.3: every bot's pose and footwork are written into these and read straight away (outside the
// replay checksum, which walks a target's own fields), instead of a new object per bot per tick.
const POSE=emptyGaitPose(),FOOTWORK_RESULT={twist:0,march:0,stepped:0,spin:0};
export class Target {
  root=new Object3D();parts:HitPart[]=[];head!:HitPart;previous=new Vector3();anchor=new Vector3();
  upper=new Object3D();leftHip=new Object3D();rightHip=new Object3D();leftKnee=new Object3D();rightKnee=new Object3D();
  leftArm=new Object3D();rightArm=new Object3D();
  private hitResult:{zone:HitZone;distance:number}={zone:'miss',distance:Infinity};
  difficulty:'easy'|'normal'|'hard'='normal';
  enabled=true;
  scale=1;
  speedMultiplier=1;
  health=150;
  position=new Vector3();
  velocity=new Vector3();
  active=true;
  deadAt=-100;
  spawnAt=0;
  generation=0;
  shotsReceived=0;
  /** field-agent-6 wide swing: no x drive until this time (a hold at the edge). */
  declare holdUntil?:number;
  /** field-agent-6 mixed movement: x the current sub-pattern swings around. */
  declare mixCentre?:number;
  /** field-agent-6 mixed movement: turns left before the next sub-pattern. */
  declare mixTurns?:number;
  /** combat-v18: the last bullet that slowed this body. Set by a hit only, so earlier checksums stay the same. */
  declare tag?:Tag;
  /** Share of its speed a body may use now: 1 unless a bullet just slowed it. */
  pace(time:number){return tagPace(this.tag,time);}
  direction=1;directionZ=0;nextChange=0;changeAt=-100;reactionRecorded=true;crouch=0;phase=0;
  /** 12.58 step cycle (radians) and the sim time it was last advanced. Derived
   * from motion, so the replay checksum omits them (engine/replay/integrity.ts). */
  gaitPhase=0;gaitClock=0;
  /** 12.59 (field-agent-5): where the body faces (radians about +Y, 0 = +Z)
   * and where it wants to face (the player, or a bot's aim). The body turns
   * at most BODY_TURN_RATE. Omitted from the replay checksum like the gait. */
  bodyYaw=0;lookYaw:number|null=null;
  /** 13.10 (field-agent-9): where the hips face (radians, world) and whether a standing body is
   * stepping round to its shoulders (and how far into that step, eased in and out). Set only for that body; omitted from the checksum like the gait. */
  declare legYaw?:number;declare legTurning?:boolean;declare legMarch?:number;declare legSpin?:number;declare legLeft?:number;
  /** field-agent-9: off the ground (a 1v1 opponent's jump) and how far the legs have tucked (0-1). */
  declare airborne?:boolean;declare legAir?:number;
  constructor(public id:number,public behavior:Behavior,public rng:SeededRandom,readonly characterGeometry:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY){
    const tailored=usesTailoredRig(characterGeometry);
    this.root.add(this.upper,this.leftHip,this.rightHip);
    this.head=this.part('head',this.upper,0,1.68,0,0.34,0.34,0.34,'sphere');
    this.part('torso',this.upper,0,tailored ? 1.208 : 1.13,0,0.48,tailored ? .50 : .58,0.28);
    this.part('torso',this.upper,0,tailored ? .888 : .735,0,0.43,tailored ? .20 : .21,0.27);
    this.upper.add(this.leftArm,this.rightArm);this.leftArm.position.set(-0.34,1.36,0);this.rightArm.position.set(0.34,1.36,0);
    this.part('arm',this.leftArm,0,-0.2,0,0.17,0.4,0.18);this.part('arm',this.leftArm,0,-0.51,0.025,0.15,0.22,0.16);
    this.part('arm',this.rightArm,0,-0.2,0,0.17,0.4,0.18);this.part('arm',this.rightArm,0,-0.51,0.025,0.15,0.22,0.16);
    if(tailored){
      // Pivot each forearm around the elbow in parent space; the normalized
      // mesh still uses its centre as origin, shared by rendering and hit tests.
      for(const i of [4,6]){
        const forearm=this.parts[i].node;
        const bend=i===4?-.38:-.53;
        forearm.rotation.x=bend;
        forearm.position.y=-.4-.11*Math.cos(bend);
        forearm.position.z=.025-.11*Math.sin(bend);
      }
    }
    for(const [hip,knee,x] of [[this.leftHip,this.leftKnee,-0.13],[this.rightHip,this.rightKnee,0.13]] as const){
      const thigh=tailored ? .37 : .29,shin=tailored ? .42 : .34;
      hip.position.set(tailored ? x*.86 : x,thigh+shin,0);hip.add(knee);knee.position.y=-thigh;
      this.part('leg',hip,0,-thigh/2,0,tailored ? .21 : .18,thigh,0.2);this.part('leg',knee,0,-shin/2,0.01,tailored ? .18 : .16,shin,0.18);
    }
  }
  private part(zone:HitZone,parent:Object3D,x:number,y:number,z:number,w:number,h:number,d:number,shape:'sphere'|'box'='box'){
    const node=new Object3D();node.position.set(x,y,z);parent.add(node);const size=new Vector3(w,h,d);
    const p:HitPart={zone,node,shape,size,inverse:new Matrix4(),box:new Box3(new Vector3(-w/2,-h/2,-d/2),new Vector3(w/2,h/2,d/2)),sphere:new Sphere(new Vector3(),w/2)};
    this.parts.push(p);return p;
  }
  spawn(x:number,z:number,time:number,y=0){this.position.set(x,y,z);
    this.previous.copy(this.position);
    this.anchor.copy(this.position);
    this.active=true;
    this.spawnAt=time;
    this.gaitPhase=0;
    this.gaitClock=time;
    this.bodyYaw=this.lookYaw??0;
    if(usesCrouchStance(this.characterGeometry)){this.legYaw=this.bodyYaw;this.legTurning=false;this.legMarch=0;this.legSpin=0;this.legLeft=0;this.airborne=false;this.legAir=0;}
    this.generation++;if(this.tag)delete this.tag;
    this.shotsReceived=0;
    this.health=150;
    this.phase=this.rng.range(0,6.28);
    this.nextChange=time+this.rng.range(0.65,1.5);
    // Set only where it is used: an own field enters the replay checksum of every version.
    if(usesDistinctStrafes(this.characterGeometry)){this.holdUntil=-1;if(this.behavior==='mixed'){this.mixCentre=this.anchor.x;this.mixTurns=MIXED_TURNS;}}
    this.direction=this.rng.next()>0.5?1:-1;
    this.directionZ=0;
    this.velocity.set(0,0,0);
    this.crouch=0;
    this.changeAt=this.behavior==='appearing'?time:-100;
    this.reactionRecorded=this.behavior!=='appearing';
    this.updatePose(time);}
  eliminate(time:number){this.active=false;this.deadAt=time;}
  /** `asPlayer` (footwork rules): speeds up and brakes as a player does. */
  step(time:number,dt:number,asPlayer=false){
    this.previous.copy(this.position);if(!this.active)return;
    let pattern=this.behavior;
    if(pattern==='mixed')pattern=MIXED_PATTERNS[Math.floor(this.phase)%6];
    const moving=pattern!=='stationary'&&pattern!=='appearing';
    const distinct=usesDistinctStrafes(this.characterGeometry);
    // field-agent-6: a mixed target moves with each sub-pattern's own span (it used 2.4 m for all of them).
    const span=this.behavior==='mixed'&&!distinct?2.4:swingSpan(pattern,distinct);
    const centre=this.mixCentre??this.anchor.x;
    const outward=usesSpanReturn(this.characterGeometry)?(this.position.x-centre)*this.direction>0:this.velocity.x*this.direction>0;
    const atEdge=Math.abs(this.position.x-centre)>span&&outward;
    if(moving&&(time>=this.nextChange||atEdge)){
      this.direction*=-1;
      const complexity=BOT_DIFFICULTY[this.difficulty].complexity;
      if(distinct&&(pattern==='long'||pattern==='wide'))this.nextChange=time+this.rng.range(...LONG_RUN_SECONDS);
      else this.nextChange=time+this.rng.range((pattern==='short'?.28:.55)*(1.3-complexity*.3),(pattern==='reactive'?.8:1.4)*(1.4-complexity*.4));
      if(distinct&&pattern==='wide'&&atEdge)this.holdUntil=time+this.rng.range(...WIDE_SWING_HOLD);
      this.changeAt=time;
      this.reactionRecorded=false;
      if(['random','reactive','mixed'].includes(this.behavior))this.directionZ=this.rng.range(-.6,.6);
      if(this.mixTurns===undefined){if(this.behavior==='mixed')this.phase=this.rng.range(0,6);}
      else if(--this.mixTurns<=0){this.mixTurns=MIXED_TURNS;this.phase=this.rng.range(0,6);
        this.mixCentre=mixedCentre(this.anchor.x,this.position.x,MIXED_PATTERNS[Math.floor(this.phase)%6]);}
    }
    const pace=this.pace(time);
    let desired=pace*(moving?this.direction*MOVEMENT.maxSpeed*Math.min(1,Math.max(0,this.speedMultiplier)):0);
    // Explicit stop windows, not a sinusoidal position path.
    if(pattern==='stopGo'&&this.nextChange-time<.24||time<(this.holdUntil??-1))desired=0;
    const targetCrouch=pattern==='crouch'&&this.nextChange-time<.35?1:0;
    this.crouch+=Math.sign(targetCrouch-this.crouch)*Math.min(Math.abs(targetCrouch-this.crouch),dt*8);
    desired*=1+(MOVEMENT.crouchModifier-1)*this.crouch;
    let desiredZ=moving?this.directionZ*MOVEMENT.maxSpeed*pace:0;
    if(Math.abs(this.position.z-this.anchor.z)>1&&desiredZ*(this.position.z-this.anchor.z)>0){this.directionZ*=-1;
      desiredZ*=-1;}
    stride(this.velocity,desired,desiredZ,dt,asPlayer);
    const speed=Math.hypot(this.velocity.x,this.velocity.z),cap=MOVEMENT.maxSpeed*Math.min(1,Math.max(0,this.speedMultiplier));
    if(speed>cap&&speed>0)this.velocity.multiplyScalar(cap/speed);
    this.position.x+=this.velocity.x*dt;
    this.position.z+=this.velocity.z*dt;
    this.updatePose(time);
  }
  /**
   * Poses the hit rig for `time`. `finalize=false` leaves the world matrices
   * for the caller, which adjusts joints and updates them once (DefenderAI).
   * 12.64: per-part inverse matrices are no longer rebuilt here every tick;
   * nothing reads them (hit tests invert the scaled part matrix themselves)
   * and they are outside the replay checksum.
   */
  updatePose(time:number,finalize=true){
    this.root.position.copy(this.position);this.root.scale.setScalar(this.scale);
    // VWE 4.3: a body that faces somewhere sets its own turn below; each Euler write rebuilds the quaternion.
    const directional=usesDirectionalGait(this.characterGeometry);
    if(!directional||!usesBodyFacing(this.characterGeometry))this.root.rotation.y=0;
    if(directional){this.directionalPose(time,finalize);return;}
    const stride=Math.sin(time*9+this.phase)*Math.min(0.32,Math.hypot(this.velocity.x,this.velocity.z)*0.13);
    this.upper.position.y=-0.43*this.crouch+Math.abs(stride)*0.025;this.upper.rotation.z=stride*0.04;
    this.leftHip.position.y=this.rightHip.position.y= (usesTailoredRig(this.characterGeometry) ? .79 : .63)-0.2*this.crouch;
    this.leftHip.rotation.x=stride-0.7*this.crouch;this.rightHip.rotation.x=-stride-0.7*this.crouch;
    this.leftKnee.rotation.x=Math.max(0,-stride)+1.25*this.crouch;this.rightKnee.rotation.x=Math.max(0,stride)+1.25*this.crouch;
    this.leftArm.rotation.x=-stride*0.6;this.rightArm.rotation.x=stride*0.6;
    if(finalize)this.root.updateMatrixWorld(true);
  }
  private directionalPose(time:number,finalize:boolean){
    const dt=Math.min(.05,Math.max(0,time-this.gaitClock));this.gaitClock=time;
    let vx=this.velocity.x,vz=this.velocity.z;
    if(usesBodyFacing(this.characterGeometry)){
      if(this.lookYaw!==null){const delta=wrap(this.lookYaw-this.bodyYaw),turn=BODY_TURN_RATE*dt;
        this.bodyYaw+=Math.max(-turn,Math.min(turn,delta));
        this.bodyYaw=wrap(this.bodyYaw);}
      // The gait works in the body's own axes: +Z forward, +X to its side.
      const c=Math.cos(this.bodyYaw),s=Math.sin(this.bodyYaw),wx=vx,wz=vz;vx=wx*c-wz*s;vz=wx*s+wz*c;
    }
    const stance=usesCrouchStance(this.characterGeometry);let speed=Math.hypot(vx,vz),twist=0,march=0;
    let spin=0;
    if(stance){const f=this.footwork(vx,vz,speed,dt),stepped=f.stepped;twist=f.twist;march=f.march;spin=f.spin;
      // The step cycle runs in the hips' frame; turning on the spot steps too (a cycle per 2 turnStep).
      const lateral=speed>1e-6?Math.abs((vx*Math.cos(twist)-vz*Math.sin(twist))/speed):0;
      this.gaitPhase=(this.gaitPhase+gaitAdvance(speed,dt,lateral,true,this.crouch)+Math.abs(stepped)/FOOTWORK.turnStep*Math.PI)%(2*Math.PI);}
    else{speed=Math.hypot(vx,vz);this.gaitPhase=(this.gaitPhase+gaitAdvance(speed,dt,speed>1e-6?Math.abs(vx)/speed:0))%(2*Math.PI);}
    const g=gaitPose(this.gaitPhase,vx,vz,this.crouch,stance,march,twist,spin,POSE);
    if(usesBodyFacing(this.characterGeometry))this.root.rotation.y=this.bodyYaw;
    this.upper.position.y=g.upperY;this.upper.rotation.set(g.upperX,0,g.upperZ);
    // field-agent-9: the stance already lowers the hips by the crouch and sits them back, and the
    // hips turn `twist` from the shoulders about the body's centre.
    if(stance){this.upper.position.z=g.upperShift;const c=Math.cos(twist),s=Math.sin(twist);
      const x=FOOTWORK.hipX;
      this.leftHip.position.set(-x*c+g.hipShift*s,.79-g.hipDrop,x*s+g.hipShift*c);
      this.rightHip.position.set(x*c+g.hipShift*s,.79-g.hipDrop,-x*s+g.hipShift*c);
      // Setting the order rebuilds the quaternion even when it does not change; the set() below rebuilds it anyway.
      if(this.leftHip.rotation.order!=='YZX')this.leftHip.rotation.order='YZX';if(this.rightHip.rotation.order!=='YZX')this.rightHip.rotation.order='YZX';
      this.leftHip.rotation.set(g.leftHipX,twist,g.leftHipZ);this.rightHip.rotation.set(g.rightHipX,twist,g.rightHipZ);}
    else{this.leftHip.position.y=this.rightHip.position.y=.79-.2*this.crouch-g.hipDrop;
      this.leftHip.rotation.set(g.leftHipX,0,g.leftHipZ);this.rightHip.rotation.set(g.rightHipX,0,g.rightHipZ);}
    if(stance){const was=this.legAir??0,goal=this.airborne?1:0,rate=this.airborne?AIR_TUCK.rate:AIR_TUCK.settle;
      const air=this.legAir=was+Math.max(-dt*rate,Math.min(dt*rate,goal-was));
      if(air>0){const a=airLegs(.79-g.hipDrop),k=smooth01(air),mix=(from:number,to:number)=>from+(to-from)*k;
        this.leftHip.rotation.set(mix(g.leftHipX,a.leftHipX),twist,mix(g.leftHipZ,a.leftHipZ));
        this.rightHip.rotation.set(mix(g.rightHipX,a.rightHipX),twist,mix(g.rightHipZ,a.rightHipZ));
        this.leftKnee.rotation.x=mix(g.leftKnee,a.leftKnee);this.rightKnee.rotation.x=mix(g.rightKnee,a.rightKnee);}
      else{this.leftKnee.rotation.x=g.leftKnee;this.rightKnee.rotation.x=g.rightKnee;}}
    else{this.leftKnee.rotation.x=g.leftKnee;this.rightKnee.rotation.x=g.rightKnee;}
    this.leftArm.rotation.x=g.leftArm;this.rightArm.rotation.x=g.rightArm;
    if(finalize)this.root.updateMatrixWorld(true);
  }
  /**
   * field-agent-9 hips. Moving, they turn toward a diagonal (travelTwist). Standing, they stay where
   * they are while the shoulders turn up to FOOTWORK.idleTwist, then step round to face them a whole
   * step at a time (a turn of 2 turnStep x half a cycle starts and ends with both feet under the hips,
   * so no foot slides). Returns the hips' turn from the shoulders, how much the legs step in place
   * (0-1), how far they stepped round this tick (rad) and its direction for the planted foot.
   */
  private footwork(vx:number,vz:number,speed:number,dt:number){
    const F=FOOTWORK,settle=smooth01(speed/.6),quantum=2*F.turnStep*.5;let yaw=this.legYaw??this.bodyYaw,step=0,stepped=0;
    const m=this.legMarch??0,goal=this.legTurning?1:0;this.legMarch=m+Math.max(-dt*8,Math.min(dt*8,goal-m));
    if(settle>.05){
      this.legTurning=false;this.legLeft=0;
      const rel=wrap(yaw-this.bodyYaw),want=speed>1e-6?travelTwist(vx/speed,vz/speed)*settle:0,turn=F.turnRate*dt;
      step=Math.max(-turn,Math.min(turn,want-rel));
    }else{
      const rel=wrap(yaw-this.bodyYaw);
      if(!this.legTurning&&Math.abs(rel)>F.idleTwist){this.legTurning=true;this.legLeft=0;this.gaitPhase=Math.PI/2;}
      if(this.legTurning){
        // Planned end beyond the shoulders' reach (a flick): one more step.
        let left=this.legLeft??0;const after=rel+left;if(Math.abs(after)>F.idleTwist||left===0)left+=quantum*Math.sign(-after||-rel);
        // The turn eases in with the stepping (1/8 s).
        const turn=F.turnRate*dt*smooth01(this.legMarch);step=Math.sign(left)*Math.min(Math.abs(left),turn);left-=step;stepped=step;
        this.legLeft=left;this.legSpin=Math.sign(step)||this.legSpin;
        if(Math.abs(left)<1e-9){this.legTurning=false;this.legLeft=0;this.legSpin=0;}
      }
    }
    yaw+=step;
    // Never more than maxTwist from the shoulders: past it the shoulders drag the hips round.
    const free=wrap(yaw-this.bodyYaw),rel=Math.max(-F.maxTwist,Math.min(F.maxTwist,free));this.legYaw=wrap(this.bodyYaw+rel);
    // A drag during a turn is part of the turn: the feet step it off instead of sliding.
    const drag=free-rel;if(this.legTurning&&drag!==0){const left=this.legLeft??0;
      const take=Math.sign(left)===Math.sign(-drag)?Math.sign(left)*Math.min(Math.abs(left),Math.abs(drag)):0;
      this.legLeft=left-take;stepped-=drag;if(Math.abs(this.legLeft)<1e-9){this.legTurning=false;this.legLeft=0;}}
    const march=smooth01(this.legMarch);if(march===0&&!this.legTurning)this.legSpin=0;
    const out=FOOTWORK_RESULT;out.twist=rel;out.march=march;out.stepped=stepped;out.spin=(this.legSpin??0)*(this.legTurning?1:march);return out;
  }
  headPosition(out:Vector3){return out.setFromMatrixPosition(this.head.node.matrixWorld);}
  intersect(ray:Ray,out:Vector3,matrices?:readonly Matrix4[]):{zone:HitZone;distance:number}|null{
    if(!this.active)return null;let distance=Infinity;let zone:HitZone='miss';
    for(let i=0;i<this.parts.length;i++){
      const p=this.parts[i];
      if(matrices){if(!matrices[i]||missesCharacterPart(ray,matrices[i],null,i,this.characterGeometry))continue;model.copy(matrices[i]);}
      else{if(missesCharacterPart(ray,p.node.matrixWorld,p.size,i,this.characterGeometry))continue;model.copy(p.node.matrixWorld).scale(p.size);}
      modelInverse.copy(model).invert();localRay.copy(ray).applyMatrix4(modelInverse);
      const hit=intersectCharacterPart(localRay,i,localHit,this.characterGeometry);
      if(hit){worldHit.copy(localHit).applyMatrix4(model);
        const d=ray.origin.distanceTo(worldHit);
        if(d<distance-1e-6||(Math.abs(d-distance)<1e-6&&hit.zone==='head')){distance=d;
        zone=hit.zone;
        out.copy(worldHit);}}
    }this.hitResult.zone=zone;this.hitResult.distance=distance;return Number.isFinite(distance)?this.hitResult:null;
  }
}

import {Matrix4,Object3D,Quaternion,Vector3} from 'three';
import type {WeaponId} from '../types';
import type {Target} from './Target';
import {characterPartSourceGeometry} from '../rendering/CharacterGeometry';
import {usesCrouchStance} from './characterProfile';
import {crouchLean} from './gait';

/** 13.06 (field-agent-6): defenders hold their weapon with both hands.
 * Before, the gun was placed in front of the body by one formula and the arms
 * were rotated by another: the firing hand sat 10–13 cm off the pistol grip
 * and the support hand 24–47 cm to the left of the gun. Now the gun is posed
 * in the upper body (butt in the shoulder for long guns, pistols pushed out
 * two-handed) and both arms reach it by two-bone IK, so the arm hit boxes
 * follow the visible hold. Older replays keep their recorded arm poses. */

interface HoldSpec {
 /** Gun-local point that stays fixed while the gun pitches (butt or grip). */
 pivot:[number,number,number];
 /** Where `pivot` sits in the upper body at low ready (pose 0) and aimed (pose 1), unbladed. */
 low:[number,number,number];aim:[number,number,number];
 /** Firing hand target (pistol grip) and the support hand's range along the gun's underside. */
 grip:[number,number,number];support:{x:number;y:number;z:[number,number]};
 /** Upper body turned toward the support side, a bladed stance (radians). */
 blade:number;
}
const RIFLE:HoldSpec={pivot:[0,-.03,-.34],low:[.12,1.25,.05],aim:[.12,1.27,.07],grip:[0,-.07,-.025],support:{x:0,y:-.04,z:[.06,.3]},blade:.44};
const HOLDS:Record<'rifle'|'operator'|'pistol',HoldSpec>={
 rifle:RIFLE,
 operator:{...RIFLE,support:{x:0,y:-.04,z:[.065,.4]}},
 // Two-handed pistol: support hand cups the firing hand from the left.
 pistol:{pivot:[0,-.065,-.02],low:[.05,1.06,.3],aim:[.03,1.27,.48],grip:[0,-.065,-.02],support:{x:-.035,y:-.075,z:[-.01,-.01]},blade:0},
};
const holdFor=(weapon:WeaponId)=>weapon==='sheriff'?HOLDS.pistol:weapon==='operator'?HOLDS.operator:HOLDS.rifle;
/** Muzzle angle below the line of sight at low ready (radians). */
export const LOW_READY_PITCH=.75;
/** Shoulder joints come forward this far when aimed (m). */
const PROTRACTION=.04;
const UPPER_ARM=new Vector3(0,-.4,.025),FOREARM=.22,REACH_MIN=.3,REACH_MAX=.615;

const v=new Vector3(),w=new Vector3(),f=new Vector3(),e=new Vector3(),pole=new Vector3(),qa=new Quaternion(),qb=new Quaternion(),m=new Matrix4();
const pivotAt=new Vector3(),local=new Vector3(),bladeQ=new Quaternion(),UP=new Vector3(0,1,0);

/** Gun transform in the target's upper-body frame for `pose` (0 low ready, 1
 * aimed), aim `pitch` (radians, + up) and `yaw` offset (recoil, compensation).
 * `tilt` (radians, + forward) is how far the upper body leans; the gun pitches back by it. */
export function heldWeaponPose(weapon:WeaponId,pose:number,pitch:number,yaw:number,out:Object3D,tilt=0){
 const h=holdFor(weapon),p=Math.min(1,Math.max(0,pose));
 out.rotation.set((1-p)*LOW_READY_PITCH-pitch*p-tilt,yaw*p,0,'YXZ');
 pivotAt.set(h.low[0]+(h.aim[0]-h.low[0])*p,h.low[1]+(h.aim[1]-h.low[1])*p,h.low[2]+(h.aim[2]-h.low[2])*p);
 out.quaternion.premultiply(bladeQ.setFromAxisAngle(UP,-h.blade));
 pivotAt.applyQuaternion(bladeQ);
 out.position.copy(pivotAt).sub(local.set(...h.pivot).applyQuaternion(out.quaternion));
 out.scale.setScalar(1);out.updateMatrix();
 return out;
}

/** How far the gun pitches back in the upper body's frame (heldWeaponPose `tilt`). From field-agent-9 a
 * crouched torso leans forward (gait.ts crouch stance); the gun makes up for it, so an aimed gun still points
 * where the body aims and a lowered one does not tip toward the floor. */
export function holdTilt(t:Pick<Target,'crouch'|'characterGeometry'>){
 return usesCrouchStance(t.characterGeometry)?crouchLean(t.crouch):0;
}

/** Shoulder-to-hand distance squared is ELBOW_BASE+ELBOW_SPAN*cos(b+ELBOW_LEAD) for a forearm bend b. */
const ELBOW_BASE=.4*.4+.025*.025+FOREARM*FOREARM,ELBOW_SPAN=2*FOREARM*Math.sqrt(.4*.4+.025*.025),ELBOW_LEAD=.06241880999595735;
/** Within this many radians of the solution a bisection step still measures the arm; farther away the
 * closed form already decides it (its error is about 1e-14). */
const BEND_TOLERANCE=1e-9;
/** Forearm bend (radians, negative flexes forward) putting the hand `distance` from the shoulder.
 * The answer is the 24-step bisection's, bit for bit (replays and hit shapes depend on it): the closed form
 * picks each half, so the sines and cosines are only needed for a step that lands on the solution itself.
 * The reach rises through REACH_MIN..REACH_MAX exactly once over the bracket, so each half is unambiguous. */
export function bendFor(distance:number){
 let lo=-2.4,hi=0;const d=Math.min(REACH_MAX,Math.max(REACH_MIN,distance)),solution=-ELBOW_LEAD-Math.acos((d*d-ELBOW_BASE)/ELBOW_SPAN);
 for(let i=0;i<24;i++){const b=(lo+hi)/2,off=b-solution;
  if(off>BEND_TOLERANCE)hi=b;else if(off< -BEND_TOLERANCE)lo=b;
  else if(Math.hypot(.4+FOREARM*Math.cos(b),.025-FOREARM*Math.sin(b))>d)hi=b;else lo=b;}
 return (lo+hi)/2;
}
/** Scratch pose of the arm being solved. Only the last pass reaches the scene nodes: writing a node's
 * rotation or quaternion rebuilds the other one, which was most of the cost of the passes thrown away. */
const elbowAt=new Vector3(),elbowQ=new Quaternion(),armMatrix=new Matrix4(),elbowMatrix=new Matrix4();let bend=0;
/** Two-bone IK: shoulder `arm` (child of upper) and hand target in upper space. Leaves the shoulder's turn
 * in `qa` and the forearm in `bend`, `elbowQ` and `elbowAt`. */
function reach(arm:Object3D,target:Vector3,side:number){
 v.copy(target).sub(arm.position);const b=bend=bendFor(v.length()),c=Math.cos(b),s=Math.sin(b);
 // The quaternion of the Euler turn (b,0,0).
 elbowQ.set(Math.sin(b/2),0,0,Math.cos(b/2));elbowAt.set(0,-.4-.11*c,.025-.11*s);
 f.set(0,-.4-FOREARM*c,.025-FOREARM*s);
 qa.setFromUnitVectors(w.copy(f).normalize(),v.normalize());
 // Swing the elbow round the shoulder–hand line toward down, out and back.
 e.copy(UPPER_ARM).applyQuaternion(qa);pole.set(.55*side,-1,-.35);
 e.addScaledVector(v,-e.dot(v));pole.addScaledVector(v,-pole.dot(v));
 if(e.lengthSq()>1e-10&&pole.lengthSq()>1e-10){e.normalize();pole.normalize();
  const angle=Math.atan2(w.crossVectors(e,pole).dot(v),e.dot(pole));qb.setFromAxisAngle(v,angle);qa.premultiply(qb);}
}
/** Puts the last solved reach on the arm's nodes. */
function setArm(arm:Object3D,forearm:Object3D){
 forearm.rotation.set(bend,0,0);forearm.position.copy(elbowAt);arm.quaternion.copy(qa);
 arm.updateMatrix();forearm.updateMatrix();
}

/** 13.07 (M32): centre of each glove (vertices below y -0.16) in its forearm part's normalized frame.
 * The arm meshes are drawn 51 mm in from their joints, so aiming the joint at the grip left the firing
 * glove 46 mm inside and 51 mm behind the pistol grip and the support glove up to 30 mm off the fore-end. */
const GLOVES=new Map<number,Vector3>();
function gloveCentre(index:number){let c=GLOVES.get(index);if(c)return c;
 const p=characterPartSourceGeometry(index).getAttribute('position');c=new Vector3();let n=0;
 for(let i=0;i<p.count;i++)if(p.getY(i)<-.16){c.x+=p.getX(i);c.y+=p.getY(i);c.z+=p.getZ(i);n++;}
 c.multiplyScalar(1/Math.max(1,n));GLOVES.set(index,c);return c;}
const aim=new Vector3(),glove=new Vector3();
/** How far the support glove may end from its point on the fore-end (m). */
const SUPPORT_TOLERANCE=.008,GRASP_PASSES=3;
/** Reaches so the glove centre, not the forearm joint line, lands on `target` (upper-body space);
 * returns how far the glove ends from it (out of reach). setArm() applies the result. */
function grasp(t:Target,arm:Object3D,index:number,target:Vector3,side:number){
 const part=t.parts[index],forearm=part.node;aim.copy(target);let miss=0;
 for(let k=0;k<GRASP_PASSES;k++){reach(arm,aim,side);
  armMatrix.compose(arm.position,qa,arm.scale);elbowMatrix.compose(elbowAt,elbowQ,forearm.scale);
  glove.copy(gloveCentre(index)).multiply(part.size).applyMatrix4(elbowMatrix).applyMatrix4(armMatrix);
  miss=v.subVectors(target,glove).length();aim.add(v);}
 return miss;
}

const gun=new Object3D(),hand=new Vector3();
/** Poses the arms of a field-agent-6 defender onto its weapon (upper-body space). */
export function poseWeaponHold(t:Target,weapon:WeaponId,pose:number,pitch:number,yaw:number){
 const h=holdFor(weapon),p=Math.min(1,Math.max(0,pose));
 t.upper.rotation.y=h.blade;
 t.leftArm.position.set(-.34,1.36,PROTRACTION*p);t.rightArm.position.set(.34,1.36,PROTRACTION*p);
 heldWeaponPose(weapon,p,pitch,yaw,gun,holdTilt(t));m.copy(gun.matrix);
 grasp(t,t.rightArm,6,hand.set(...h.grip).applyMatrix4(m),1);setArm(t.rightArm,t.parts[6].node);
 // Support hand: as far forward along the underside as the left arm reaches.
 const [z0,z1]=h.support.z;let z=z1;
 for(let i=0;i<12&&z>z0;i++){hand.set(h.support.x,h.support.y,z).applyMatrix4(m);if(hand.distanceTo(t.leftArm.position)<=REACH_MAX-.01)break;z=Math.max(z0,z-(z1-z0)/10);}
 // 13.07 (M32): the drawn glove, not the joint line, must reach the point: step back while it falls short.
 for(let i=0;i<6;i++){hand.set(h.support.x,h.support.y,z).applyMatrix4(m);
  if(grasp(t,t.leftArm,4,hand,-1)<=SUPPORT_TOLERANCE||z<=z0)break;z=Math.max(z0,z-(z1-z0)/10);}
 setArm(t.leftArm,t.parts[4].node);
}

/** Puts the arms of `t` back as the rig builds them (Target constructor) after a hold, for a body that
 * puts its gun away (13.10, the other player in a 1:1 match drawing the knife). The gait sets only the
 * arms' swing, so without this they would keep the last hold. */
export function releaseWeaponHold(t:Target){
 t.upper.rotation.y=0;
 for(const [arm,x] of [[t.leftArm,-.34],[t.rightArm,.34]] as const){arm.position.set(x,1.36,0);arm.rotation.set(arm.rotation.x,0,0);}
 for(const [i,bend] of [[4,-.38],[6,-.53]] as const){const forearm=t.parts[i].node;
  forearm.rotation.set(bend,0,0);forearm.position.set(0,-.4-.11*Math.cos(bend),.025-.11*Math.sin(bend));}
}

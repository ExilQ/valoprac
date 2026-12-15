import {Matrix4,Quaternion,Vector3} from 'three';

/**
 * 13.11 skeleton of the sculpted body (visual only). Eleven bones ride the hit parts exactly (a bone's
 * world matrix is its part's unscaled matrix), so what you see where a bullet lands is what it tests.
 * The rest are worked out from those each frame and never feed back into the simulation:
 * - pelvis: between the hip joints, turned partly with the hips and partly with the chest;
 * - feet: on the ankle, kept level on the ground and rolling onto the toes as the heel lifts,
 *   following the shin when the leg leaves the ground;
 * - joint helpers at the knees, elbows, shoulders and hips, half way between the two bones they join,
 *   so bending keeps the joint's volume instead of pinching (plain blend skinning collapses a 90° knee).
 */
export const BODY_BONES=['head','chest','abdomen','upperArmLeft','forearmLeft','upperArmRight','forearmRight','thighLeft','shinLeft',
  'thighRight','shinRight','pelvis','footLeft','footRight','kneeLeft','kneeRight','elbowLeft','elbowRight','shoulderLeft','shoulderRight',
  'hipLeft','hipRight'] as const;
export type BodyBone=typeof BODY_BONES[number];
export const BONE=Object.fromEntries(BODY_BONES.map((b,i)=>[b,i])) as Record<BodyBone,number>;
export const BODY_BONE_COUNT=BODY_BONES.length;

/** Joint points in each part's own (unscaled) frame: field-agent rig of engine/targets/Target.ts. */
export const RIG_POINTS={
  shoulder:new Vector3(0,.2,0),elbow:new Vector3(0,.11,0),knee:new Vector3(0,.21,-.01),hip:new Vector3(0,.185,0),
  ankle:new Vector3(0,-.11,-.01),
  /** Ankle height above the ground at rest (m) and its reach to the ball of the foot. */
  ankleHeight:.1,toe:.15,
} as const;

/** What the rig reads from a target each frame (all world space). */
export interface RigInput {
  /** The 11 hit parts' world matrices without their size scale (death fall already applied). */
  parts:readonly Matrix4[];
  /** Ground height under the target and its body scale. */
  ground:number;scale:number;
  /** 0 standing on the ground, 1 fully in the air (a jump's leg tuck). */
  air:number;
  /** 0 alive, 1 dead (feet stop holding the ground and ride the shins). */
  limp:number;
}

const q=[new Quaternion(),new Quaternion(),new Quaternion(),new Quaternion()];
const v=[new Vector3(),new Vector3(),new Vector3(),new Vector3()],unit=new Vector3(1,1,1);
const Y=new Vector3(0,1,0),Z=new Vector3(0,0,1),X=new Vector3(1,0,0);
const rotationOf=(m:Matrix4,out:Quaternion)=>{m.decompose(v[3],out,v[2]);return out;};
const scaleOf=(m:Matrix4)=>v[2].setFromMatrixScale(m).x;

function compose(out:Matrix4,position:Vector3,rotation:Quaternion,scale:number){
  return out.compose(position,rotation,v[2].copy(unit).multiplyScalar(scale));
}
/** A helper half way between two bones, placed at the joint given in the child's frame. */
function blendJoint(out:Matrix4,parent:Matrix4,child:Matrix4,joint:Vector3,t:number){
  const a=rotationOf(parent,q[0]),b=rotationOf(child,q[1]);const s=scaleOf(child);
  return compose(out,v[0].copy(joint).applyMatrix4(child),a.slerp(b,t),s);
}

/**
 * Writes every bone's world matrix. `out` holds BODY_BONE_COUNT matrices; the first 11 are copies of
 * the part matrices.
 */
export function poseBodyRig(input:RigInput,out:Matrix4[]){
  const P=input.parts;
  for(let i=0;i<11;i++)out[i].copy(P[i]);
  const s=scaleOf(P[1]);
  // Pelvis: between the hip joints, its side axis along the line through them, a third of the way to the chest's turn.
  // The chest's turn is read before the side axis: rotationOf writes v[3], and when the side axis was there it became
  // the chest's world position, so the pelvis grew with the distance from the map's centre (8x at 15 m) (13.0.12).
  const chest=rotationOf(P[1],q[2]);
  const left=v[0].copy(RIG_POINTS.hip).applyMatrix4(P[7]),right=v[1].copy(RIG_POINTS.hip).applyMatrix4(P[9]);
  const across=v[3].subVectors(right,left).normalize();
  const chestForward=v[2].copy(Z).applyQuaternion(chest);
  // Forward is across x up, kept on the chest's side so a lying body does not flip.
  const forward=new Vector3().crossVectors(across,Y);if(forward.lengthSq()<1e-8)forward.copy(chestForward);forward.normalize();
  if(forward.dot(chestForward)<0&&input.limp<.5)forward.negate();
  const up=new Vector3().crossVectors(forward,across).normalize();
  const hips=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across,up,forward));
  const middle=new Vector3().addVectors(left,right).multiplyScalar(.5);
  compose(out[BONE.pelvis],middle,hips.slerp(chest,.35),s);
  // Joint helpers.
  blendJoint(out[BONE.kneeLeft],P[7],P[8],RIG_POINTS.knee,.5);
  blendJoint(out[BONE.kneeRight],P[9],P[10],RIG_POINTS.knee,.5);
  blendJoint(out[BONE.elbowLeft],P[3],P[4],RIG_POINTS.elbow,.5);
  blendJoint(out[BONE.elbowRight],P[5],P[6],RIG_POINTS.elbow,.5);
  blendJoint(out[BONE.shoulderLeft],P[1],P[3],RIG_POINTS.shoulder,.5);
  blendJoint(out[BONE.shoulderRight],P[1],P[5],RIG_POINTS.shoulder,.5);
  blendJoint(out[BONE.hipLeft],out[BONE.pelvis],P[7],RIG_POINTS.hip,.5);
  blendJoint(out[BONE.hipRight],out[BONE.pelvis],P[9],RIG_POINTS.hip,.5);
  foot(out[BONE.footLeft],P[8],input);
  foot(out[BONE.footRight],P[10],input);
}

const flat=new Quaternion(),roll=new Quaternion(),shin=new Quaternion(),ankle=new Vector3(),heading=new Vector3();
/** Foot on the ankle: level and rolling onto the toes on the ground, the shin's own turn in the air. */
function foot(out:Matrix4,shinMatrix:Matrix4,input:RigInput){
  rotationOf(shinMatrix,shin);const s=scaleOf(shinMatrix);
  ankle.copy(RIG_POINTS.ankle).applyMatrix4(shinMatrix);
  heading.copy(Z).applyQuaternion(shin);heading.y=0;
  if(heading.lengthSq()<1e-6)heading.copy(Z);heading.normalize();
  flat.setFromUnitVectors(Z,heading);
  // Heel lift: the ankle above its standing height rolls the foot over the ball, toes down.
  const rest=RIG_POINTS.ankleHeight*input.scale,lift=ankle.y-input.ground-rest;
  const pitch=Math.max(0,Math.min(.75,Math.asin(Math.max(-1,Math.min(1,lift/(RIG_POINTS.toe*input.scale))))));
  roll.setFromAxisAngle(X,pitch);flat.multiply(roll);
  // Off the ground (a high swing, a jump, a fall) the foot gradually rides the shin.
  const grounded=(1-Math.max(0,Math.min(1,(lift-.09*input.scale)/(.12*input.scale))))*(1-input.air)*(1-input.limp);
  // An ankle bends about 0.6 rad either way: past that the foot gives with the shin.
  const angle=2*Math.acos(Math.min(1,Math.abs(shin.dot(flat))));
  const reach=angle>.65?Math.max(0,1-(angle-.65)/.5):1;
  // A shin leaning far over lowers its ankle below standing height: the planted foot stays on the floor.
  if(lift<0)ankle.y-=lift*grounded;
  compose(out,ankle,shin.clone().slerp(flat,grounded*reach),s);
}

/** Rest matrices (for the bind pose): the rig posed on the target's rest parts. */
export function restBodyRig(restParts:readonly Matrix4[]):Matrix4[]{
  const out=Array.from({length:BODY_BONE_COUNT},()=>new Matrix4());
  poseBodyRig({parts:restParts,ground:0,scale:1,air:0,limp:0},out);
  return out;
}
export const rigAxes={X,Y,Z};

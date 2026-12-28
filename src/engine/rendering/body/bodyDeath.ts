import {Matrix4,Quaternion,Vector3} from 'three';
import {deathProgress} from '../deathPose';

/**
 * 13.11 death of the sculpted body (visual only: a dead bot has no hitboxes). The part-based body
 * drops its legs straight down through the floor, which reads as kneeling only while the legs are hidden
 * by the floor line. A seamless body shows its legs, so here they fold instead:
 *  - the knees give forward and come down onto the floor while the hips drop;
 *  - as the upper body topples away from the shooter the hips sit back onto the heels, the knees
 *    sliding forward along the floor with the shins tucked under;
 *  - the arms go slack: the gun hold lets go and they swing out from the shoulders.
 * The upper body's fall (deathFall) is unchanged, so the head and chest land where they did before.
 */
export const BODY_DEATH={
  /** Knee and ankle height above the floor once down (m, before scale): the kneecap and the instep. */
  knee:.055,ankle:.08,
  /** Thigh and knee-to-ankle lengths (field-agent rig) and the knee's reach forward when the hips are high. */
  thigh:.37,shin:.32,lean:.25,
  /** Slack arms: out from the side (rad), forward, elbow left bent, and how far toward that they go. */
  armOut:.75,armForward:.35,elbow:.25,slack:.85,
} as const;

const HIP=new Vector3(0,.185,0),ELBOW_UPPER=new Vector3(0,-.2,.025),KNEE_THIGH=new Vector3(0,-.185,0),KNEE_SHIN=new Vector3(0,.21,-.01),SHOULDER=new Vector3(0,.2,0),ELBOW=new Vector3(0,.11,0);
const UP=new Vector3(0,1,0);
const p=[new Vector3(),new Vector3(),new Vector3(),new Vector3(),new Vector3(),new Vector3()];
const qa=new Quaternion(),qb=new Quaternion(),qc=new Quaternion(),basis=new Matrix4(),tmp=new Matrix4(),unit=new Vector3(1,1,1);

const scaleOf=(m:Matrix4)=>p[5].setFromMatrixScale(m).x;
const rotationOf=(m:Matrix4,out:Quaternion)=>{m.decompose(p[4],out,p[5]);return out;};
/** A rotation whose +Y runs along `y`, turning about the body's side axis (the leg bends in the sagittal plane). */
function sagittal(out:Quaternion,y:Vector3,forward:Vector3){
  const side=p[3].crossVectors(UP,forward).normalize(),z=p[4].crossVectors(side,y).normalize(),x=p[5].crossVectors(y,z);
  return out.setFromRotationMatrix(basis.makeBasis(x,y,z));
}
/** Places a part so that `local` (its own frame) lands on `world`. */
function place(out:Matrix4,rotation:Quaternion,local:Vector3,world:Vector3,scale:number){
  const offset=p[4].copy(local).multiplyScalar(scale).applyQuaternion(rotation);
  return out.compose(p[5].subVectors(world,offset),rotation,p[3].copy(unit).multiplyScalar(scale));
}

/**
 * Poses the 11 part matrices of a dead bot (unscaled world matrices as the bot last stood) in place.
 * `upper` is deathFall's upper-body transform; `ground` and `scale` the bot's floor height and size.
 */
export function crumpleBody(parts:Matrix4[],age:number,upper:Matrix4,ground:number,scale:number,sinks=true){
  const d=deathProgress(age);if(!sinks)d.sink=0;
  const fall=Math.min(1,Math.max(0,d.fall)),kneel=d.kneel;
  // Body forward: the chest's facing, level. Taken before the topple.
  const forward=p[0].set(0,0,1).transformDirection(parts[1]);forward.y=0;
  if(forward.lengthSq()<1e-8)forward.set(0,0,1);forward.normalize();const fwd=forward.clone();
  const legs:Matrix4[]=[parts[7].clone(),parts[8].clone(),parts[9].clone(),parts[10].clone()];
  for(let i=0;i<7;i++)parts[i].premultiply(upper);
  slackArm(parts,3,4,-1,fall);slackArm(parts,5,6,1,fall);
  const drop=d.drop*scale,kneeY=ground+BODY_DEATH.knee*scale,ankleY=ground+BODY_DEATH.ankle*scale;
  const L1=BODY_DEATH.thigh*scale,L2=BODY_DEATH.shin*scale;
  for(let leg=0;leg<2;leg++){
    const thigh=legs[leg*2],shin=legs[leg*2+1],s=scaleOf(thigh);
    const hip=p[0].copy(HIP).applyMatrix4(thigh);hip.y-=drop;const hipAt=hip.clone();
    // Knee on the floor ahead of the hip, or as low as the thigh reaches while the hips are still high.
    const high=hipAt.y-kneeY,reach=Math.sqrt(Math.max(0,L1*L1-high*high));
    const thighDir=new Vector3().copy(fwd).multiplyScalar(high>=L1?BODY_DEATH.lean*L1:reach).addScaledVector(UP,-Math.min(high,L1)).normalize();
    const knee=new Vector3().copy(hipAt).addScaledVector(thighDir,L1);
    // Shin back along the floor from the knee, the ankle a little higher (the instep on the floor).
    const rise=Math.min(L2,Math.max(0,ankleY-knee.y)),back=Math.sqrt(Math.max(0,L2*L2-rise*rise));
    const shinUp=new Vector3().copy(fwd).multiplyScalar(back).addScaledVector(UP,-rise).normalize();
    const thighGoal=sagittal(qa,thighDir.clone().negate(),fwd).clone(),shinGoal=sagittal(qb,shinUp,fwd).clone();
    const thighTurn=rotationOf(thigh,qc).clone().slerp(thighGoal,kneel),shinTurn=rotationOf(shin,qc).clone().slerp(shinGoal,kneel);
    place(parts[7+leg*2],thighTurn,HIP,hipAt,s);
    const joint=p[1].copy(KNEE_THIGH).applyMatrix4(parts[7+leg*2]);
    place(parts[8+leg*2],shinTurn,KNEE_SHIN,joint,s);
    if(d.sink>0){tmp.makeTranslation(0,-d.sink,0);parts[7+leg*2].premultiply(tmp);parts[8+leg*2].premultiply(tmp);}
  }
}

/** Lets an arm go: the upper arm swings out and a little forward from the shoulder, the elbow straightens. */
function slackArm(parts:Matrix4[],upperArm:number,forearm:number,side:number,amount:number){
  if(amount<=0)return;
  const chest=rotationOf(parts[1],new Quaternion()),s=scaleOf(parts[upperArm]),k=amount*BODY_DEATH.slack;
  const shoulder=p[0].copy(SHOULDER).applyMatrix4(parts[upperArm]).clone();
  const goal=new Quaternion().setFromAxisAngle(p[1].set(0,0,1),side*BODY_DEATH.armOut)
    .multiply(qa.setFromAxisAngle(p[1].set(1,0,0),-BODY_DEATH.armForward));
  const armTurn=rotationOf(parts[upperArm],new Quaternion()).slerp(chest.clone().multiply(goal),k);
  place(parts[upperArm],armTurn,SHOULDER,shoulder,s);
  // The forearm hinges at the elbow: from its hold toward a slight bend in line with the upper arm.
  const bend=qb.setFromAxisAngle(p[1].set(1,0,0),-BODY_DEATH.elbow);
  const lower=rotationOf(parts[forearm],new Quaternion()).slerp(armTurn.clone().multiply(bend),k);
  const at=p[2].copy(ELBOW_UPPER).applyMatrix4(parts[upperArm]);
  place(parts[forearm],lower,ELBOW,at,scaleOf(parts[forearm]));
}

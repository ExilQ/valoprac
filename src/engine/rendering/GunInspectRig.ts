import * as T from 'three';
import type {Pose6} from './gunInspect';

/** What the rig needs from createArms. */
interface InspectArms {hold(m:T.Matrix4|null):void;release?(amount:number):void;holdPoint?(out?:T.Vector3):T.Vector3}
/** The part of a gun inspect frame that moves the gun inside its viewmodel root. */
export interface GunInspectPose {gun:Pose6;toss:Pose6|null;release:number}

/**
 * 13.22: lets a gun viewmodel turn its gun while the shoulders stay put (see gunInspect.ts). The gun's
 * parts go into one `gun` group (the skinned arms and their bones stay on the root), unless the view
 * already keeps one (FORM STUDY rifles). The gun turns about the point between the hands; the hands
 * follow it through `arms.hold`. During a toss the hands stay where the gun left them, the firing hand
 * opens, and the gun flies off them and turns about its own centre.
 */
export function createGunInspectRig(root:T.Group,arms:InspectArms,existing?:T.Group){
 let gun=existing;
 if(!gun){gun=new T.Group();gun.name='gun';
  const parts=root.children.filter(o=>!(o as T.Bone).isBone&&!(o as T.SkinnedMesh).isSkinnedMesh);
  for(const part of parts)gun.add(part);root.add(gun);}
 const pivot=arms.holdPoint?.(new T.Vector3())??new T.Vector3();
 // The gun's own centre (its shape, without the muzzle flash) for the toss.
 const box=new T.Box3();root.updateMatrixWorld(true);
 const inverse=new T.Matrix4().copy(root.matrixWorld).invert(),part=new T.Box3();
 gun.traverse(o=>{const m=o as T.Mesh;if(!m.isMesh||!m.visible||/muzzle/i.test(m.name)||/flash|smoke|heat/i.test(m.name))return;
  if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
  part.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld).applyMatrix4(inverse);box.union(part);});
 const center=box.isEmpty()?pivot.clone():box.getCenter(new T.Vector3());
 const hand=new T.Matrix4(),flight=new T.Matrix4(),turn=new T.Quaternion(),euler=new T.Euler(0,0,0,'YXZ'),
  a=new T.Matrix4(),b=new T.Matrix4(),one=new T.Vector3(1,1,1),zero=new T.Vector3();
 /** Turn `pose` about `point`: translate(point + offset) * rotate * translate(-point). */
 const about=(out:T.Matrix4,pose:Pose6,point:T.Vector3)=>{euler.set(pose[3],pose[4],pose[5],'YXZ');turn.setFromEuler(euler);
  out.compose(zero.set(pose[0],pose[1],pose[2]).add(point),turn,one).multiply(b.makeTranslation(-point.x,-point.y,-point.z));return out;};
 return {gun,pivot,center,
  /** Pose the gun for an inspect frame, or put it back at rest (null). */
  apply(pose:GunInspectPose|null){const g=gun!;
   if(!pose){g.position.set(0,0,0);g.quaternion.identity();g.updateMatrix();arms.hold(null);arms.release?.(0);return;}
   about(hand,pose.gun,pivot);arms.hold(hand);arms.release?.(pose.release);
   if(pose.toss){const t=pose.toss;
    // Lifted in viewmodel space, turned about the gun's own centre (in the hand's frame).
    about(flight,[0,0,0,t[3],t[4],t[5]],center);a.makeTranslation(t[0],t[1],t[2]).multiply(hand).multiply(flight);}
   else a.copy(hand);
   a.decompose(g.position,g.quaternion,g.scale);g.updateMatrix();}};
}
export type GunInspectRig=ReturnType<typeof createGunInspectRig>;

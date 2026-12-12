import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {GRIPS} from '../engine/rendering/ViewmodelArms';

// 13.06 (M28): rifleA's front sight frame stands 7 mm over the fore-end, too close for a finger to pass
// under. The ring finger's curl met it as a 17 mm step in the surface and climbed on top of it, so it
// stood 15 mm over the other fingers, with its tip beside the sight in first person. A curl now ends
// where the surface steps out by more than a finger can climb; the fingertip meets the frame's side.
function ringFingerAndSight(){
 const v=createWeaponView('rifleA',g=>g,m=>m);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 const toRoot=new T.Matrix4().copy(v.root.matrixWorld).invert();
 let glove:T.SkinnedMesh|undefined,sight:T.Object3D|undefined;
 v.root.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.name.startsWith('support'))glove=o;if(o.name==='open sight posts')sight=o;});
 const spec=GRIPS.rifleA![1],center=new T.Vector3(...spec.center),axis=new T.Vector3(...spec.axis).normalize();
 const p=glove!.geometry.attributes.position,si=glove!.geometry.attributes.skinIndex,sw=glove!.geometry.attributes.skinWeight;
 let ring=0,others=0;
 for(let i=0;i<p.count;i++){const bone=sw.getX(i)>=.5?si.getX(i):si.getY(i);if(bone<3||bone>8)continue;
  const w=glove!.getVertexPosition(i,new T.Vector3()).applyMatrix4(glove!.matrixWorld).applyMatrix4(toRoot);
  const up=w.clone().sub(center).projectOnPlane(axis).y;
  if(bone>=7)ring=Math.max(ring,up);else others=Math.max(others,up);}
 // M29 stood the frame on a base clamped to the fore-end; the frame is the legs and bars above it.
 const frame=new T.Box3();
 sight!.traverse(o=>{if(o instanceof T.Mesh&&o.name!=='sight base')frame.union(new T.Box3().setFromObject(o));});
 frame.applyMatrix4(toRoot);
 return {ring,others,frameBottom:frame.min.y-center.y};
}
describe('13.06 support fingertips stop at a wall',()=>{
 it('rifleA: the ring finger stays level with the others, under the sight frame',()=>{
  const r=ringFingerAndSight();
  expect(r.ring-r.others,`ring ${(r.ring*1000).toFixed(1)} mm, index/middle ${(r.others*1000).toFixed(1)} mm`).toBeLessThan(.006);
  expect(r.ring).toBeLessThan(r.frameBottom+.006);
 },60000);
});

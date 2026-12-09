import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';

/**
 * 13.06 hands that work the action. The pump of the pump shotgun and the bolt
 * knob of the bolt rifle moved on every shot (and on the draw) while both
 * hands stayed put: the pump slid 7 cm out from under the support fingers and
 * the knob travelled back on its own. The support hand now rides the pump;
 * the firing hand opens off the grip, swings clear of the stock, closes its fist
 * around the knob and follows it, without passing through the gun.
 */
const named=(root:T.Object3D,name:string)=>{let found:T.Object3D|undefined;root.traverse(o=>{if(o.name===name)found=o;});return found!;};
const rig=(root:T.Object3D,support:boolean)=>{
 let found:T.SkinnedMesh|undefined;root.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.name.startsWith(support?'support':'dominant'))found=o;});return found!;};
const world=(o:T.Object3D)=>o.getWorldPosition(new T.Vector3());

describe('13.06 hands that work the action',()=>{
 it('bucky: the support hand rides the pump through its stroke',()=>{
  const v=createArsenalView('bucky',g=>g,m=>m),pump=named(v.root,'pump'),wrist=rig(v.root,true).skeleton.bones[1];
  v.animateAction!(0);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
  const pump0=world(pump),wrist0=world(wrist);
  for(const a of [.25,.5,1]){v.animateAction!(a);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
   const pumpMove=world(pump).sub(pump0),wristMove=world(wrist).sub(wrist0);
   expect(pumpMove.length(),`pump moves at ${a}`).toBeGreaterThan(.07*a-1e-6);
   expect(wristMove.distanceTo(pumpMove),`hand follows the pump at ${a}`).toBeLessThan(1e-4);}
 });

 it('marshal: the firing hand closes on the bolt knob and follows it without clipping',()=>{
  const v=createArsenalView('marshal',g=>g,m=>m),hand=rig(v.root,false),bones=hand.skeleton.bones;
  let knob:T.Mesh|undefined;named(v.root,'action').traverse(o=>{if((o as T.Mesh).isMesh&&(o as T.Mesh).geometry instanceof T.SphereGeometry)knob=o as T.Mesh;});
  const parts:T.Mesh[]=[];v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(o);});
  for(const m of parts)for(const material of ([] as T.Material[]).concat(m.material))material.side=T.DoubleSide;
  const ray=new T.Raycaster(),directions=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
  const inside=(w:T.Vector3)=>parts.some(m=>{let odd=0;for(const d of directions){ray.set(w,d);if(ray.intersectObject(m,false).length%2===1)odd++;}return odd>=2;});
  // Rest pose first: the share inside the gun there is the baseline the motion must not exceed by much.
  const share=()=>{const g=hand.geometry,p=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;let n=0,hits=0;const w=new T.Vector3();
   for(let i=0;i<p.count;i+=3){if((sw.getX(i)>=.5?si.getX(i):si.getY(i))<2)continue;n++;if(inside(hand.getVertexPosition(i,w).applyMatrix4(hand.matrixWorld)))hits++;}return hits/n;};
  v.animateAction!(0);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);const rest=share();
  for(const a of [.05,.1,.2,.35,.6,1]){v.animateAction!(a);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
   expect(share(),`hand inside the gun at ${a}`).toBeLessThan(rest+.01);
   if(a<.35)continue;
   // Fist around the knob: palm and the middle and ring fingers' joints all within a hand's reach of it.
   const k=world(knob!);
   expect(world(bones[2]).distanceTo(k),`palm at the knob at ${a}`).toBeLessThan(.06);
   for(const joint of [6,8])expect(world(bones[joint]).distanceTo(k),`finger ${joint} around the knob at ${a}`).toBeLessThan(.06);}
 },60000);
});

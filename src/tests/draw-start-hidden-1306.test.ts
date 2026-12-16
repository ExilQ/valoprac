import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,ALL_WEAPONS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';

// 13.13 model audit M67: a draw starts below the screen. Before, the first frame of the draw already showed part of
// every gun but the Bucky at 4:3 (a quarter of a pistol, a third of the Sheriff, the rifle sights; at 16:9 the pistols
// and Vandal/Phantom too), so the gun appeared out of nothing the moment the old one left.
function rig(id:typeof ALL_GUNS[number]){
 const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m),holder=new T.Group();holder.add(v.root);
 /** Highest point in front of the camera and inside the view's width, in NDC (-1 is the screen's bottom edge). */
 return (aspect:number,p:number,lift=0)=>{
  const cam=new T.PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4);cam.add(holder);
  poseViewmodel(id,0,0,1-p,0,0,0,0,0,holder);holder.position.y+=lift;v.animate?.(0,0,0,0,0);cam.updateMatrixWorld(true);
  let top=-Infinity;const w=new T.Vector3(),c=new T.Vector3();
  v.root.traverseVisible(o=>{if(!(o instanceof T.Mesh))return;const g=o.geometry.attributes.position;
   for(let i=0;i<g.count;i++){(o instanceof T.SkinnedMesh?o.getVertexPosition(i,w):w.fromBufferAttribute(g,i)).applyMatrix4(o.matrixWorld);
    if(c.copy(w).applyMatrix4(cam.matrixWorldInverse).z>-.03)continue;w.project(cam);if(Math.abs(w.x)<=1)top=Math.max(top,w.y);}});
  return top;};
}
describe('M67 the draw starts below the screen',()=>{
 for(const id of ALL_GUNS)it(id,()=>{
  const top=rig(id),frames=Math.round(ALL_WEAPONS[id].equipTime*60);
  for(const aspect of [4/3,16/9,21/9]){
   // Hidden in the first frame, with room for the walk bob (10 mm).
   expect(top(aspect,0,.01),`${id} ${aspect.toFixed(2)} first frame`).toBeLessThan(-1);
   // It still comes into view early, rising every frame until it does.
   let seen=-1,last=-Infinity;
   for(let f=1;f<=frames&&seen<0;f++){const t=top(aspect,f/frames);expect(t,`${id} rises at frame ${f}`).toBeGreaterThan(last);last=t;if(t>-1)seen=f/frames;}
   expect(seen,`${id} ${aspect.toFixed(2)} first seen`).toBeGreaterThan(0);
   expect(seen,`${id} ${aspect.toFixed(2)} first seen`).toBeLessThan(.2);
  }
 },60000);
});

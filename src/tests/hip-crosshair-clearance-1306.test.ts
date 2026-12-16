import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';
import {ViewmodelRecoil} from '../engine/rendering/ViewmodelRecoil';

// 13.13 model audit M66 (guard, no defect): at the hip no gun or glove comes near the crosshair. Measured on a 720 px
// tall screen, the nearest visible vertex of each gun (gloves included) is 57-138 px from the crosshair at 4:3 and
// 77-184 px at 16:9 and 21:9 (the vertical field is fixed from 16:9 up), and an early shot kick brings it at most
// 15 px closer (the Sheriff, 52 px at 4:3). A head at 20 m is about 15 px tall, so the hip view never covers it.
function nearest(id:typeof ALL_GUNS[number],aspect:number,kick:boolean){
 const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m);
 const cam=new T.PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4),holder=new T.Group();holder.add(v.root);cam.add(holder);
 poseViewmodel(id,0,kick?.6:0,0,0,0,0,0,0,holder);
 if(kick){const r=new ViewmodelRecoil();r.shot(id,0,1);let o=r.update(1/240,{pitch:0,yaw:0},0);for(let i=0;i<6;i++)o=r.update(1/240,{pitch:0,yaw:0},0);
  holder.position.add(new T.Vector3(o.x,o.y,o.z));holder.rotation.x+=o.pitch;holder.rotation.y+=o.yaw;holder.rotation.z+=o.roll;}
 v.animate?.(0,0,0,0,0);cam.updateMatrixWorld(true);
 let best=Infinity;const w=new T.Vector3();
 v.root.traverseVisible(o=>{if(!(o instanceof T.Mesh))return;const p=o.geometry.attributes.position;
  for(let i=0;i<p.count;i++){const q=(o instanceof T.SkinnedMesh?o.getVertexPosition(i,w):w.fromBufferAttribute(p,i)).applyMatrix4(o.matrixWorld).project(cam);
   if(q.z>=-1&&q.z<=1)best=Math.min(best,Math.hypot(q.x*aspect*360,q.y*360));}});
 return best;
}
describe('M66 the hip view keeps clear of the crosshair',()=>{
 for(const id of ALL_GUNS)it(id,()=>{
  for(const kick of [false,true]){
   expect(nearest(id,4/3,kick),`${id} 4:3 ${kick?'shot':'rest'}`).toBeGreaterThan(45);
   expect(nearest(id,16/9,kick),`${id} 16:9 ${kick?'shot':'rest'}`).toBeGreaterThan(60);}
 },60000);
});

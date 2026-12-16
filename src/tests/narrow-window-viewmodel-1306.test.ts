import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,ALL_WEAPONS,isArsenal,KNIFE_SKIN_IDS} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createKnifeView} from '../engine/rendering/KnifeView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';

// 13.13 model audit M71: a window narrower than 4:3 (a square window beside another one, 5:4 monitors) kept the
// 72-degree horizontal view, so the view grew downward: 72 degrees tall at 1:1 against 53 at 4:3. The first frame of
// every draw then showed the gun (its top at NDC -0.78 at 1:1) and the reload showed what 4:3 keeps below the frame.
// Narrow windows now keep the 4:3 vertical view and trim the sides; both hands stay on screen.
const NARROW=[1,5/4];
const tall=(aspect:number)=>Math.tan(viewmodelVerticalFov(aspect)*Math.PI/360);
/** Highest point in front of the camera and inside the view's width, in NDC (-1 is the screen's bottom edge). */
function highest(root:T.Object3D,cam:T.PerspectiveCamera){
 let top=-Infinity;const w=new T.Vector3(),c=new T.Vector3();cam.updateMatrixWorld(true);
 root.traverseVisible(o=>{if(!(o instanceof T.Mesh))return;const g=o.geometry.attributes.position;
  for(let i=0;i<g.count;i++){o.getVertexPosition(i,w).applyMatrix4(o.matrixWorld);
   if(c.copy(w).applyMatrix4(cam.matrixWorldInverse).z>-.03)continue;w.project(cam);if(Math.abs(w.x)<=1)top=Math.max(top,w.y);}});
 return top;
}
const gun=(id:typeof ALL_GUNS[number])=>isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m);

describe('M71 the viewmodel in windows narrower than 4:3',()=>{
 it('keeps the 4:3 vertical view below 4:3 and is unchanged from 4:3 up',()=>{
  for(const a of NARROW)expect(viewmodelVerticalFov(a)).toBeCloseTo(viewmodelVerticalFov(4/3),9);
  expect(viewmodelVerticalFov(4/3)).toBeCloseTo(2*Math.atan(Math.tan(36*Math.PI/180)*3/4)*180/Math.PI,9);
  expect(viewmodelVerticalFov(16/9)).toBeCloseTo(2*Math.atan(Math.tan(36*Math.PI/180)*9/16)*180/Math.PI,9);
  expect(viewmodelVerticalFov(21/9)).toBeCloseTo(viewmodelVerticalFov(16/9),9);
  // Never taller than at 4:3, so nothing 4:3 hides below the frame can come into view.
  for(let a=.6;a<3;a+=.05)expect(tall(a)).toBeLessThanOrEqual(tall(4/3)+1e-12);
 });
 for(const id of ALL_GUNS)it(`${id}: the draw starts below the frame and both hands show at the hip`,()=>{
  const v=gun(id),holder=new T.Group();holder.add(v.root);
  for(const aspect of NARROW){
   const cam=new T.PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4);cam.add(holder);
   poseViewmodel(id,0,0,1,0,0,0,0,0,holder);holder.position.y+=.01;v.animate?.(0,0,0,0,0);
   expect(highest(v.root,cam),`${id} ${aspect} first draw frame`).toBeLessThan(-1);
   poseViewmodel(id,0,0,0,0,0,0,0,0,holder);v.animate?.(0,0,0,0,0);cam.updateMatrixWorld(true);
   const rigs:T.SkinnedMesh[]=[];v.root.traverse(o=>{if(o instanceof T.SkinnedMesh)rigs.push(o);});
   const on=(name:string,bone:number)=>{const r=rigs.find(x=>x.name.startsWith(name))!;
    const p=r.skeleton.bones[bone].getWorldPosition(new T.Vector3()).project(cam);return Math.abs(p.x)<1&&Math.abs(p.y)<1;};
   for(const [name,bone] of [['support',3],['support',12],['dominant',4],['dominant',2]] as const)
    expect(on(name,bone),`${id} ${aspect} ${name} bone ${bone}`).toBe(true);
  }
 },60000);
 it('the knife draw starts below the frame',()=>{
  const knife=createKnifeView(g=>g,m=>m),holder=new T.Group();holder.add(knife.root);
  expect(ALL_WEAPONS.knife.equipTime).toBeGreaterThan(0);
  for(const skin of KNIFE_SKIN_IDS)for(const aspect of NARROW){
   knife.setSkin(skin);const cam=new T.PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4);cam.add(holder);
   poseViewmodel('knife',0,0,1,0,0,0,0,0,holder);holder.position.y+=.01;knife.animate(0,0,null,1);
   expect(highest(knife.root,cam),`${skin} ${aspect}`).toBeLessThan(-1);
  }
 },60000);
});

import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {gunInsideFiringGlove} from './helpers/gloveContact';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';

/** 13.29: the twelve long guns are modelled part by part after real firearm types instead of stacked blocks. */
const LONG=['stinger','spectre','bucky','judge','bulldog','guardian','warden','marshal','outlaw','ares','odin','operator'] as const;
type Id=typeof LONG[number];
const build=(id:Id)=>id==='operator'?createWeaponView(id,g=>g,m=>m):createArsenalView(id,g=>g,m=>m);
function gun(view:ReturnType<typeof build>){
 const meshes:T.Mesh[]=[];view.root.updateMatrixWorld(true);
 view.root.traverseVisible(o=>{const m=o as T.Mesh;if(!m.isMesh||(m as T.SkinnedMesh).isSkinnedMesh||o===view.muzzle)return;
  for(const material of ([] as T.Material[]).concat(m.material))material.side=T.DoubleSide;meshes.push(m);});return meshes;
}
/** Share (%) of a 16:9 frame covered by the gun and hands at the hip before 13.29, rendered at 960x540. */
const COVER_BEFORE:Record<Id,number>={stinger:9.7,spectre:11.4,bucky:10.6,judge:12.4,bulldog:12.2,guardian:11.7,warden:12.6,marshal:10.5,outlaw:11.7,ares:12.4,odin:13.8,operator:11.9};
/** Same measure without a renderer: every triangle filled into a 320x180 mask. */
function coverage(id:Id,view:ReturnType<typeof build>){
 const W=320,H=180,mask=new Uint8Array(W*H),camera=new T.PerspectiveCamera(viewmodelVerticalFov(16/9),16/9,.03,10);
 poseViewmodel(id,0,0,0,0,0,0,0,0,view.root);view.animate?.(0,0,0,0,0);camera.add(view.root);camera.updateMatrixWorld(true);camera.updateProjectionMatrix();
 const p=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
 view.root.traverseVisible(o=>{const m=o as T.Mesh;if(!m.isMesh||o===view.muzzle)return;const ix=m.geometry.index,n=ix?ix.count:m.geometry.attributes.position.count;
  for(let t=0;t<n;t+=3){
   for(let k=0;k<3;k++){m.getVertexPosition(ix?ix.getX(t+k):t+k,p[k]).applyMatrix4(m.matrixWorld).project(camera);p[k].set((p[k].x+1)/2*W,(1-p[k].y)/2*H,0);}
   const [a,b,c]=p,area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);if(Math.abs(area)<1e-9)continue;
   for(let y=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)-.5));y<Math.min(H,Math.max(a.y,b.y,c.y)-.5);y++)
    for(let x=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5));x<Math.min(W,Math.max(a.x,b.x,c.x)-.5);x++){
     const u=((b.x-x-.5)*(c.y-y-.5)-(b.y-y-.5)*(c.x-x-.5))/area,v=((c.x-x-.5)*(a.y-y-.5)-(c.y-y-.5)*(a.x-x-.5))/area;
     if(u>=0&&v>=0&&u+v<=1)mask[y*W+x]=1;}
  }});
 let all=0,upper=0;mask.forEach((on,i)=>{all+=on;if(i<W*H/2)upper+=on;});return {all:all/mask.length*100,upper};
}
describe('13.29 long gun models',()=>{
 for(const id of LONG)it(`${id}: shaped parts that hide less of the view`,()=>{
  const view=build(id),meshes=gun(view),ray=new T.Raycaster();
  let triangles=0;for(const m of meshes)triangles+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;
  // 2500-6000 before.
  expect(triangles).toBeGreaterThan(9000);
  for(const y of [-.09,-.11]){
   // Half width of the pistol grip from front to back. The old one was a flat plate: 100 % of its width 3 mm from the edge.
   const grip=meshes.filter(m=>m.name==='grip'),half:number[]=[];expect(grip).toHaveLength(1);
   for(let z=.02;z<.18;z+=.001){ray.set(new T.Vector3(.3,y,z),new T.Vector3(-1,0,0));const hit=ray.intersectObjects(grip,false)[0];if(hit&&hit.point.x>0)half.push(hit.point.x);}
   const widest=Math.max(...half);expect(widest).toBeGreaterThan(.0145);
   expect(half[2]/widest,`${y} front`).toBeLessThan(.8);expect(half[half.length-3]/widest,`${y} back`).toBeLessThan(.8);
  }
  const cover=coverage(id,view);expect(cover.all).toBeGreaterThan(5);expect(cover.all).toBeLessThan(COVER_BEFORE[id]);expect(cover.upper).toBe(0);
  view.dispose?.();
 },30000);
 // The receiver's rear corner and the sling loop stood 4-7 mm inside the hand while these were being modelled.
 for(const id of ['bulldog','warden','ares'] as const)it(`${id}: the firing hand stays outside the gun`,()=>{
  expect(gunInsideFiringGlove(id,()=>true,.002).worst).toBeLessThan(.002);
 },120000);
});

import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import type {ArsenalId} from '../config/arsenal';

/** 13.25: the six sidearms are modelled after real firearms instead of stacked plates. */
const SIDEARMS=['classic','shorty','frenzy','ghost','bandit','sheriff'] as const;
function parts(id:typeof SIDEARMS[number]){
 const g=(x:T.BufferGeometry)=>x,m=(x:T.Material)=>x,view=id==='sheriff'?createWeaponView(id,g,m):createArsenalView(id as ArsenalId,g,m);
 view.root.updateMatrixWorld(true);const meshes:T.Mesh[]=[];
 view.root.traverse(o=>{const mesh=o as T.Mesh;if(!mesh.isMesh||(mesh as T.SkinnedMesh).isSkinnedMesh||/flash|muzzle-effect/.test(mesh.name))return;
  for(let p:T.Object3D|null=mesh;p;p=p.parent)if(!p.visible)return;
  for(const material of ([] as T.Material[]).concat(mesh.material))material.side=T.DoubleSide;meshes.push(mesh);});
 return {view,meshes};
}
describe('13.25 sidearm models',()=>{
 for(const id of SIDEARMS)it(`${id}: a rounded grip and fine parts`,()=>{
  const {view,meshes}=parts(id),ray=new T.Raycaster();
  let triangles=0;for(const m of meshes)triangles+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;
  // 970-1770 before (Sheriff 3380); 8900-15200 now.
  expect(triangles).toBeGreaterThan(7000);
  for(const y of [-.07,-.09]){
   // Half width of the grip from its front edge to its back edge, seen from the right.
   const half:number[]=[];
   for(let z=.03;z<.13;z+=.001){ray.set(new T.Vector3(.3,y,z),new T.Vector3(-1,0,0));const hit=ray.intersectObjects(meshes,false)[0];if(hit&&hit.point.x>0)half.push(hit.point.x);}
   const widest=Math.max(...half),front=half[3],back=half[half.length-4];
   // A real grip rounds off toward both straps. The old plates were flat: 96-100 % of the width 3 mm from the edge.
   expect(widest).toBeGreaterThan(.0155);
   expect(front/widest,`${y} front strap`).toBeLessThan(.75);expect(back/widest,`${y} back strap`).toBeLessThan(.75);
  }
  view.dispose?.();
 },30000);
});

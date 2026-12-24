import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {chunkRaycasts} from '../engine/rendering/chunkedRaycast';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {random} from '../aim/math';

/** 13.25: hands are fitted with rays that skip triangles out of reach. The hits must stay exactly the ones three.js finds. */
describe('13.25 chunked raycasts',()=>{
 it.each(['classic','bandit','sheriff','rifleA','odin'] as const)('%s: same hits as the plain cast, then restored',id=>{
  const g=(x:T.BufferGeometry)=>x,m=(x:T.Material)=>x,view=id==='sheriff'||id==='rifleA'?createWeaponView(id,g,m):createArsenalView(id,g,m),meshes:T.Mesh[]=[];
  view.root.updateMatrixWorld(true);
  view.root.traverse(o=>{const mesh=o as T.Mesh;if(!mesh.isMesh||o instanceof T.SkinnedMesh)return;
   expect(Object.hasOwn(mesh,'raycast'),'createArms restores the cast').toBe(false);meshes.push(mesh);for(const x of ([] as T.Material[]).concat(mesh.material))x.side=T.DoubleSide;});
  const rng=random(7),ray=new T.Raycaster(),rays=Array.from({length:500},(_,i)=>{const p=()=>new T.Vector3((rng()-.5)*.12,(rng()-.6)*.25,(rng()-.4)*.4),from=p();
   // Every fifth ray runs along an axis, from the middle plane, where parts end.
   if(i%5===0){from.setComponent(i%3,0);return {from,to:new T.Vector3().setComponent((i+1)%3,rng()<.5?-1:1),far:Infinity};}
   return {from,to:p().sub(from).normalize(),far:rng()<.5?.08:Infinity};});
  const all=()=>rays.map(r=>{ray.set(r.from,r.to);ray.far=r.far;
   return ray.intersectObjects(meshes,false).map(h=>[h.distance,h.object.uuid,h.faceIndex,h.face!.normal.x,h.face!.normal.y].join()).sort();});
  const plain=all(),restore=chunkRaycasts(meshes);
  expect(meshes.some(x=>Object.hasOwn(x,'raycast'))).toBe(true);
  expect(all()).toEqual(plain);restore();
  expect(plain.flat().length).toBeGreaterThan(300);
  for(const x of meshes){expect(Object.hasOwn(x,'raycast')).toBe(false);expect(x.geometry.drawRange).toMatchObject({start:0,count:Infinity});}
  view.dispose?.();
 },30000);
});

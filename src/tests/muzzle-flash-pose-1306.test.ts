import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseMuzzleFlash} from '../engine/rendering/muzzleFlash';
import {ARSENAL_IDS} from '../config/arsenal';

// 13.13 audit M74: the first-person flash is a cone along its local y, laid along the bore by rotation.x. The
// per-shot turn went to rotation.z, which three.js applies first, so from the first shot of a magazine the cone
// pointed left, back at the shooter, then right (live: Vandal, Bulldog and Classic, shots 1-4). The aim shrink
// also scaled the cone about its middle, which left its base up to 2 cm ahead of the muzzle at full aim.
const same=(g:T.BufferGeometry)=>g,mat=(m:T.Material)=>m;
const GUNS=['rifleA','rifleB','operator','sheriff',...ARSENAL_IDS];
function build(id:string){
 const v=(['rifleA','rifleB','operator','sheriff'].includes(id)?createWeaponView:createArsenalView)(id as never,same,mat);
 v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);return v;
}
/** Where the flash's base and tip sit in gun space. */
function ends(m:T.Mesh){
 m.updateMatrixWorld(true);const h=(m.geometry as T.ConeGeometry).parameters.height/2;
 return {base:new T.Vector3(0,-h,0).applyMatrix4(m.matrixWorld),tip:new T.Vector3(0,h,0).applyMatrix4(m.matrixWorld)};
}
/** The gun's front face on the flash axis: the first surface a ray from ahead meets. */
function frontFace(v:ReturnType<typeof build>){
 const meshes:T.Object3D[]=[];v.root.traverseVisible(o=>{if(o!==v.muzzle&&o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))meshes.push(o);});
 const at=v.muzzle.getWorldPosition(new T.Vector3());
 return new T.Raycaster(new T.Vector3(at.x,at.y,-3),new T.Vector3(0,0,1)).intersectObjects(meshes,false)[0].point.z;
}
describe('M74 muzzle flash pose',()=>{
 for(const id of GUNS)it(`${id}: the flash points down the bore from the muzzle on every shot and at every aim`,()=>{
  const v=build(id),rest=ends(v.muzzle),face=frontFace(v);
  // The model's own placement: the base on the muzzle face, or (rifleA, rifleB, Operator, Sheriff) up to 15 mm
  // inside the barrel, never ahead of it.
  expect(rest.base.z,id).toBeGreaterThanOrEqual(face-1e-4);expect(rest.base.z-face,id).toBeLessThan(.016);
  for(const ads of [0,.5,1])for(let shot=0;shot<=30;shot++){
   poseMuzzleFlash(v.muzzle,shot,ads);const {base,tip}=ends(v.muzzle),axis=tip.clone().sub(base).normalize();
   expect(axis.z,`${id} shot ${shot} ads ${ads}`).toBeLessThan(-1+1e-9);
   expect(Math.hypot(base.x-rest.base.x,base.y-rest.base.y,base.z-rest.base.z),`${id} base, shot ${shot} ads ${ads}`).toBeLessThan(1e-9);
   expect(v.muzzle.scale.x,id).toBeCloseTo(1-ads*.5,9);
  }
 });
 it('the flash still turns about the bore from shot to shot',()=>{
  const v=build('classic'),corner=(shot:number)=>{poseMuzzleFlash(v.muzzle,shot,0);v.muzzle.updateMatrixWorld(true);
   const p=v.muzzle.geometry.attributes.position;return new T.Vector3().fromBufferAttribute(p,p.count-2).applyMatrix4(v.muzzle.matrixWorld);};
  expect(corner(1).distanceTo(corner(2))).toBeGreaterThan(.005);
 });
 it('the renderer poses the flash through poseMuzzleFlash and never turns its axis',()=>{
  const src=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(src).toContain('poseMuzzleFlash(v.muzzle,w.magazineShot,this.adsBlend)');
  expect(src).not.toMatch(/muzzle\.rotation\.z|muzzle\.scale\.setScalar/);
 });
});

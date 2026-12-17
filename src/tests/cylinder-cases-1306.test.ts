import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {caseSize,CYLINDER_OUT,cylinderChambers,cylinderOpened,dropCase,ejectTiming,spentChambers} from '../engine/rendering/shellEjection';
import {RELOAD_MAGAZINE_DROP} from '../engine/rendering/viewmodel';

// 13.13 audit M78: the Sheriff's cylinder swings out at the middle of a reload, but no case left it: the six brass
// heads stayed in their chambers, so a reload after three shots looked like one after none. A case per round fired now
// slides out of its chamber backwards when the cylinder stands fully out.
const same=(g:T.BufferGeometry)=>g,mat=(m:T.Material)=>m;
function sheriff(reloadPose:number,shots=0){
 const v=createWeaponView('sheriff' as never,same,mat);v.animate!(0,0,reloadPose,0,0);
 // The renderer's per-frame cylinder pose (RangeRenderer): out to the left and turning.
 v.cylinder.position.x=-reloadPose*.09;v.cylinder.rotation.z=-shots*Math.PI/3+reloadPose*4;v.root.updateMatrixWorld(true);return v;
}
describe('M78 spent cases leave the Sheriff cylinder on reload',()=>{
 it('the cylinder carries one node at each chamber mouth on its rear face',()=>{
  const v=sheriff(0),chambers=cylinderChambers(v.root);expect(chambers).toHaveLength(6);
  for(const [i,c] of chambers.entries()){expect(c.parent).toBe(v.cylinder);expect(c.userData.chamber).toBe(i);
   expect(Math.hypot(c.position.x,c.position.y)).toBeCloseTo(.027,9);expect(c.position.z).toBeCloseTo(.051,9);}
  // The rear face: the brass heads end at z .051 in the cylinder's frame.
  const box=new T.Box3().setFromObject(v.cylinder);const rear=v.cylinder.worldToLocal(new T.Vector3(0,0,box.max.z)).z;
  expect(rear).toBeGreaterThan(.0505);expect(rear).toBeLessThan(.0515);
 });
 it('a case starts at its chamber and slides out backwards along the cylinder, wherever the cylinder stands',()=>{
  for(const pose of [0,.6,1]){const v=sheriff(pose,3),chambers=cylinderChambers(v.root);
   const axis=new T.Vector3(0,0,1).applyQuaternion(v.cylinder.getWorldQuaternion(new T.Quaternion()));
   for(const [i,c] of chambers.entries()){const p=new T.Vector3(),vel=new T.Vector3();dropCase(c,p,vel,i/5);
    expect(p.distanceTo(c.getWorldPosition(new T.Vector3()))).toBeLessThan(1e-12);
    expect(vel.dot(axis)/vel.length()).toBeGreaterThan(.95);expect(vel.length()).toBeGreaterThan(.4);expect(vel.length()).toBeLessThan(.9);}
  }
 });
 it('the cylinder stands out of the frame when the cases leave: the chambers clear the frame window to the left',()=>{
  for(const [pose,outside] of [[0,false],[1,true]] as const){const v=sheriff(pose);let frame:T.Object3D|undefined;
   v.root.traverse(o=>{if(o.name==='receiver'&&!frame)frame=o;});const left=new T.Box3().setFromObject(frame!).min.x;
   const xs=cylinderChambers(v.root).map(c=>c.getWorldPosition(new T.Vector3()).x);
   expect(xs.every(x=>x<left),String(pose)).toBe(outside);}
  expect(Math.sin(CYLINDER_OUT*Math.PI)).toBe(1);
 });
 it('one case per round fired, at most six, once per reload when the cylinder reaches fully out',()=>{
  expect([0,1,3,6,9].map(n=>spentChambers(n))).toEqual([0,1,3,6,6]);
  expect(cylinderOpened(.49,.51)).toBe(true);expect(cylinderOpened(.4,.5)).toBe(true);
  expect(cylinderOpened(.5,.6)).toBe(false);expect(cylinderOpened(0,.3)).toBe(false);expect(cylinderOpened(.9,0)).toBe(false);
  expect(ejectTiming('sheriff')).toBe('none');
  expect(caseSize('sheriff')[1]).toBeLessThan(caseSize('rifleA')[1]);expect(caseSize('sheriff')[1]).toBeGreaterThan(caseSize('classic')[1]);
  expect(RELOAD_MAGAZINE_DROP).toBeGreaterThan(0);
 });
 it('the renderer drops the spent cases from the chambers when the reload crosses the cylinder-out point',()=>{
  const src=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(src).toContain("if(id==='sheriff'&&this.reloadBefore.id===id&&cylinderOpened(this.reloadBefore.progress,reload)");
  expect(src).toContain('for(let i=0;i<spentChambers(w.magazineShot,chambers.length);i++)this.releaseCase(id,(position,velocity)=>dropCase(chambers[i]');
  expect(src).toContain('this.reloadBefore={id,progress:reload};');
 });
});

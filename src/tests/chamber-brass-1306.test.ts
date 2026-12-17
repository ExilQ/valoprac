import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {CHAMBER_BRASS,chamberBrass,chamberHoldsRound,CYLINDER_LOAD,CYLINDER_OUT,cylinderChambers,spentChambers} from '../engine/rendering/shellEjection';

// 13.13 audit M79: since M78 the spent cases slide out of the Sheriff's cylinder at the middle of a reload, but the
// six brass heads were batched into one static mesh, so the emptied chambers still showed brass beside the falling
// cases. Each head is now its own mesh, and a spent chamber stands empty from the case drop until the reload loads it.
const same=(g:T.BufferGeometry)=>g,mat=(m:T.Material)=>m;
const sheriff=()=>createWeaponView('sheriff' as never,same,mat);
describe('M79 the Sheriff chambers stand empty between the case drop and the load',()=>{
 it('each chamber has its own brass head at its mouth, and no other brass is drawn in the cylinder',()=>{
  const v=sheriff(),brass=v.chamberBrass!,chambers=cylinderChambers(v.root);
  expect(brass).toHaveLength(6);expect(chamberBrass(v.root)).toEqual(brass);
  for(const [i,b] of brass.entries()){expect(b.name).toBe(CHAMBER_BRASS);expect(b.parent).toBe(v.cylinder);expect(b.userData.chamber).toBe(i);
   expect(b.position.x).toBeCloseTo(chambers[i].position.x,9);expect(b.position.y).toBeCloseTo(chambers[i].position.y,9);
   expect(b.position.z).toBeCloseTo(.049,9);}
  const surface=(brass[0] as T.Mesh).material;
  const others=v.cylinder.children.filter(o=>o instanceof T.Mesh&&o.material===surface&&o.name!==CHAMBER_BRASS);
  expect(others).toHaveLength(0);
 });
 it('a spent chamber is empty after the cylinder stands out and full again from the load, while still swung out',()=>{
  expect(CYLINDER_LOAD).toBeGreaterThan(CYLINDER_OUT);expect(Math.sin(CYLINDER_LOAD*Math.PI)).toBeGreaterThan(.6);
  const spent=spentChambers(3);
  const row=(reload:number)=>[0,1,2,3,4,5].map(i=>chamberHoldsRound(i,spent,reload)?1:0).join('');
  expect(row(0)).toBe('111111');expect(row(.49)).toBe('111111');
  expect(row(.5)).toBe('000111');expect(row(.7)).toBe('000111');
  expect(row(.75)).toBe('111111');expect(row(.99)).toBe('111111');
  expect([0,.6].map(r=>chamberHoldsRound(0,0,r))).toEqual([true,true]);
  expect([...Array(6).keys()].every(i=>!chamberHoldsRound(i,spentChambers(6),.6))).toBe(true);
 });
 it('the renderer applies it every frame, and keeps the brass on low effects where no case falls',()=>{
  const source=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(source).toMatch(/v\.chamberBrass\.forEach\(\(brass,i\)=>\{brass\.visible=this\.settings\.effectsQuality==='low'\|\|chamberHoldsRound\(i,spent,reload\);\}\)/);
  expect(source).toMatch(/const spent=spentChambers\(w\.magazineShot,v\.chamberBrass\.length\)/);
 });
 it('the other first-person guns carry no chamber brass',()=>{
  for(const id of ['rifleA','rifleB','operator'])expect(createWeaponView(id as never,same,mat).chamberBrass??[]).toEqual([]);
 });
});

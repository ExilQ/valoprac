import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ALL_WEAPONS} from '../config/weapons';
import {cycleAction} from '../config/draw';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.13 audit M70 (guard): the edges of a mechanical cycle. A pump or bolt stroke that outlasts the next shot would
// snap back to rest on that shot, and the Sheriff's cylinder index resets by whole chambers when a reload ends.
// Neither shows today; this keeps it so. The probe page also drew the draw's start (below the frame since M67) by
// default, so a plain first-person render came out empty; it now defaults to the rest pose.
describe('mechanical cycles at their edges',()=>{
 it('ends every pump or bolt stroke before the next round can fire, at hip, aimed and alternate rates',()=>{
  const cycled:string[]=[];
  for(const [id,p] of Object.entries(ALL_WEAPONS) as [keyof typeof ALL_WEAPONS,typeof ALL_WEAPONS[keyof typeof ALL_WEAPONS]][]){
   let last=-1;for(let t=0;t<=2;t+=.001)if(cycleAction(id,t)>0)last=t;if(last<0)continue;cycled.push(id);
   const alt=(p as {alt?:{rate?:number}}).alt?.rate,rates=[p.fireRate,p.adsFireRate,...(alt?[alt]:[])].filter((r):r is number=>!!r);
   for(const rate of rates)expect(last,`${id} at ${rate}/s`).toBeLessThan(1/rate-.05);}
  expect(cycled.sort()).toEqual(['bucky','marshal']);
 });
 it('resets the Sheriff cylinder by whole chambers onto a six-fold cylinder',()=>{
  const v=createWeaponView('sheriff',g=>g,m=>m),points:T.Vector3[]=[];
  v.cylinder.updateMatrixWorld(true);const toCylinder=new T.Matrix4().copy(v.cylinder.matrixWorld).invert();
  v.cylinder.traverse(o=>{if(!(o instanceof T.Mesh))return;const p=o.geometry.attributes.position,m=new T.Matrix4().multiplyMatrices(toCylinder,o.matrixWorld);
   for(let i=0;i<p.count;i++)points.push(new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(m));});
  expect(points.length).toBeGreaterThan(500);
  const key=(q:T.Vector3)=>`${Math.round(q.x*2e4)},${Math.round(q.y*2e4)},${Math.round(q.z*2e4)}`,all=new Set(points.map(key));
  const turn=new T.Matrix4().makeRotationZ(Math.PI/3),near=(q:T.Vector3)=>{for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
   const k=`${Math.round(q.x*2e4)+dx},${Math.round(q.y*2e4)+dy},${Math.round(q.z*2e4)}`;if(all.has(k))return true;}return false;};
  const off=points.filter(q=>!near(q.clone().applyMatrix4(turn)));
  expect(off.length,'vertices with no partner one chamber round').toBe(0);
 });
 it('renders the rest pose by default on the probe page',()=>{
  const page=readFileSync('tools/model-probe/model.html','utf8');
  expect(page).toMatch(/equip=\+\(q\.get\('equip'\)\|\|0\)/);
 });
});

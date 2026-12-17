import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {ARSENAL_IDS} from '../config/arsenal';
import {cycleBack} from '../config/draw';
import {caseSize,ejectionPort,ejectTiming,launchCase,OPERATOR_BOLT_BACK,strokeOpened} from '../engine/rendering/shellEjection';
import type {WeaponId} from '../engine/types';

// 13.13 audit M75: every case left from one point fixed to the world camera (under the gun, the arm and the ammo
// panel, 180-370 px from the port in play), was drawn under the viewmodel, and came from every gun but the Sheriff
// on each shot, the break-action Shorty and Outlaw included. Each gun now carries its own port, the case leaves it
// when the action opens, and the case is sized to the round.
const same=(g:T.BufferGeometry)=>g,mat=(m:T.Material)=>m;
const GUNS=['rifleA','rifleB','operator','sheriff',...ARSENAL_IDS] as WeaponId[];
const build=(id:WeaponId)=>{const v=(['rifleA','rifleB','operator','sheriff'].includes(id)?createWeaponView:createArsenalView)(id as never,same,mat);
 v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);return v;};
const named=(root:T.Object3D,name:string)=>{let found:T.Object3D|undefined;root.traverse(o=>{if(o.name===name&&!found)found=o;});return found;};
describe('M75 spent cases',()=>{
 it('the timing follows each action: none for the revolver and break actions, the stroke for pump and bolt guns',()=>{
  expect(GUNS.filter(id=>ejectTiming(id)==='none').sort()).toEqual(['outlaw','sheriff','shorty']);
  expect(GUNS.filter(id=>ejectTiming(id)==='stroke').sort()).toEqual(['bucky','marshal','operator']);
 });
 for(const id of GUNS)it(`${id}: a port on the receiver's right side or the slide's top, only where a case leaves`,()=>{
  const v=build(id),port=ejectionPort(v.root);
  if(ejectTiming(id)==='none'){expect(port).toBeUndefined();return;}
  expect(port).toBeDefined();
  const at=port!.getWorldPosition(new T.Vector3()),box=new T.Box3().setFromObject(named(v.root,'receiver')!);
  expect(box.distanceToPoint(at),id).toBeLessThan(.0025);expect(at.x,id).toBeGreaterThan(0);
  const slide=['classic','frenzy','ghost','bandit'].includes(id);
  if(slide)expect(at.y,id).toBeCloseTo(box.max.y,4);else expect(at.x,id).toBeGreaterThan(box.max.x-.0025);
  // The case leaves right, up and back from the gun, wherever the hand holds it.
  v.root.rotation.set(.2,-.3,.1);v.root.updateMatrixWorld(true);
  const p=new T.Vector3(),vel=new T.Vector3();launchCase(port!,p,vel,.5);
  const local=vel.clone().applyQuaternion(v.root.getWorldQuaternion(new T.Quaternion()).invert());
  expect(local.x).toBeGreaterThan(1);expect(local.y).toBeGreaterThan(.8);expect(local.z).toBeGreaterThan(0);
  expect(p.distanceTo(port!.getWorldPosition(new T.Vector3()))).toBeLessThan(1e-9);
 });
 it('slide pistols: the port rides the slide',()=>{
  for(const id of ['classic','frenzy','ghost','bandit'] as WeaponId[]){const v=build(id),port=ejectionPort(v.root)!,rest=port.getWorldPosition(new T.Vector3()).z;
   v.animateAction!(1);v.root.updateMatrixWorld(true);expect(port.getWorldPosition(new T.Vector3()).z-rest,id).toBeCloseTo(.024,6);}
 });
 it('pump and bolt guns throw the case once, at the back of the stroke',()=>{
  for(const id of ['bucky','marshal'] as WeaponId[]){const back=cycleBack(id)!;let count=0,before={sinceShot:0,bolt:0};
   for(let t=0;t<1.2;t+=1/120){const now={sinceShot:t,bolt:0};if(strokeOpened(id,before,now)){count++;expect(Math.abs(t-back)).toBeLessThan(1/120+1e-9);}before=now;}
   expect(count,id).toBe(1);}
  let count=0,before={sinceShot:0,bolt:0};
  for(let b=0;b<=1;b+=.01){const now={sinceShot:0,bolt:b};if(strokeOpened('operator',before,now)){count++;expect(b).toBeGreaterThanOrEqual(OPERATOR_BOLT_BACK);}before=now;}
  expect(count).toBe(1);expect(strokeOpened('bulldog',{sinceShot:0,bolt:0},{sinceShot:1,bolt:1})).toBe(false);
 });
 it('cases are sized to the round',()=>{
  expect(caseSize('classic')[1]).toBeLessThan(caseSize('bulldog')[1]);expect(caseSize('bulldog')[1]).toBeLessThan(caseSize('operator')[1]);
  expect(caseSize('bucky')[0]).toBeGreaterThan(caseSize('operator')[0]);
 });
 it('the renderer throws cases from the ports (into the world scene since M76)',()=>{
  const src=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(src).not.toContain('0.16,-0.12,-0.2');expect(src).toContain("if(ejectTiming(shot.weapon)==='shot')this.ejectCase(");
  expect(src).toMatch(/this\.scene\.add\(mesh\);this\.shells\.push/);expect(src).toContain('strokeOpened(id,this.strokeBefore,stroke)');
 });
});

import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ARSENAL_IDS} from '../config/arsenal';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView,type WeaponVisual} from '../engine/rendering/WeaponView';
import {MUZZLE_FLASH_SECONDS,MuzzleHeat,muzzleGlow,muzzleSmoke,type MuzzleEffectState} from '../engine/rendering/MuzzleEffects';

// 13.11: every gun's flash is shaped by its real muzzle device, sits at the front of the muzzle,
// runs on the time since the shot (not frames), and sustained fire heats the barrel.
const ORIGINALS=['rifleA','rifleB','sheriff','operator'] as const;
const view=(id:string):WeaponVisual=>(ORIGINALS as readonly string[]).includes(id)?createWeaponView(id as typeof ORIGINALS[number],g=>g,m=>m)
 :createArsenalView(id as typeof ARSENAL_IDS[number],g=>g,m=>m);
const state=(over:Partial<MuzzleEffectState>):MuzzleEffectState=>({age:99,firstFrame:false,ads:0,time:10,heat:0,coldShot:false,seed:.3,enabled:true,...over});

describe('13.11 muzzle effects',()=>{
 it('each gun gets the flash of its real muzzle device',()=>{
  const device=(id:string)=>view(id).muzzleEffect!.spec.device;
  expect(device('rifleA')).toBe('slant');
  expect(device('rifleB')).toBe('suppressor');
  expect(device('sheriff')).toBe('revolver');
  expect(device('operator')).toBe('brake');
  expect(device('bucky')).toBe('choke');
  expect(device('ghost')).toBe('suppressor');
  expect(device('spectre')).toBe('suppressor');
  expect(device('bulldog')).toBe('hider');
  expect(view('sheriff').muzzleEffect!.spec.cylinderGap).toBeGreaterThan(.2);
 });
 it('the flash starts at the front of the muzzle on every gun',()=>{
  for(const id of [...ORIGINALS,...ARSENAL_IDS]){
   const v=view(id);v.root.updateMatrixWorld(true);
   const effect=v.muzzleEffect!;expect(effect,id).toBeDefined();expect(v.muzzle).toBe(effect.mesh);
   let front=Infinity;
   v.root.traverse(o=>{if(!(o instanceof T.Mesh)||o===v.muzzle||o instanceof T.SkinnedMesh)return;
    const box=new T.Box3().setFromObject(o);if(box.isEmpty())return;front=Math.min(front,box.min.z);});
   const at=v.muzzle.getWorldPosition(new T.Vector3());
   expect(Math.abs(at.z-front),`${id}: flash ${at.z.toFixed(3)}, muzzle ${front.toFixed(3)}`).toBeLessThan(.012);
  }
 },20000);// builds all 24 gun models (about 5 s on CI runners)
 it('shows the flash right after a shot and hides it once every phase has ended',()=>{
  const e=view('rifleA').muzzleEffect!;
  e.update(state({age:0}));expect(e.mesh.visible).toBe(true);
  e.update(state({age:MUZZLE_FLASH_SECONDS*.5}));expect(e.mesh.visible).toBe(true);
  e.update(state({age:MUZZLE_FLASH_SECONDS+.01}));expect(e.mesh.visible).toBe(false);
  // A slow frame that lands after the flash still shows it once, at its brightest phase.
  e.update(state({age:.12,firstFrame:true}));expect(e.mesh.visible).toBe(true);
  expect((e.mesh.material as T.ShaderMaterial).uniforms.uAge.value).toBeLessThan(.005);
  e.update(state({age:0,enabled:false}));expect(e.mesh.visible).toBe(false);
 });
 it('a cold suppressor flashes brighter on its first round',()=>{
  const e=view('rifleB').muzzleEffect!,u=(e.mesh.material as T.ShaderMaterial).uniforms;
  e.update(state({age:0,coldShot:true}));expect(u.uFirst.value).toBe(1);
  e.update(state({age:0,coldShot:false}));expect(u.uFirst.value).toBe(0);
 });
 it('barrel heat does not depend on the frame rate',()=>{
  const fire=(fps:number)=>{const heat=new MuzzleHeat();let last=-100,shots=0,h=0;
   for(let f=0;f<=fps*6;f++){const t=f/fps;
    // 600 rounds per minute for 3 s (30 rounds, reloads reset the magazine count), then rest.
    if(t<3&&t-last>=.1-1e-9){last=Math.round(t*10)/10;shots++;}
    h=heat.update('rifleA',t,last,shots%30,1).heat;}
   return h;};
  const slow=fire(30),fast=fire(240);
  expect(slow).toBeGreaterThan(20);
  expect(Math.abs(slow-fast)/fast).toBeLessThan(.02);
 });
 it('a magazine of rapid fire smokes, about 150 rounds makes a bare barrel glow, and it cools off',()=>{
  const heat=new MuzzleHeat();let t=0,shot=-100;heat.update('a',0,shot,0);
  for(let i=1;i<=30;i++){t+=.1;shot=t;heat.update('a',t,shot,i);}
  let h=heat.update('a',t,shot,30).heat;
  expect(muzzleSmoke(h)).toBeGreaterThan(.3);expect(muzzleGlow(h,'crown')).toBe(0);
  for(let m=0;m<6;m++)for(let i=1;i<=30;i++){t+=.1;shot=t;heat.update('a',t,shot,i===30?0:i);}
  h=heat.update('a',t,shot,0).heat;
  expect(muzzleGlow(h,'crown')).toBeGreaterThan(0);
  expect(muzzleGlow(h,'suppressor')).toBeGreaterThan(muzzleGlow(h,'crown'));
  h=heat.update('a',t+240,shot,0).heat;
  expect(muzzleSmoke(h)).toBe(0);expect(muzzleGlow(h,'suppressor')).toBe(0);
 });
 it('aiming down sights tones the effect down',()=>{
  const e=view('rifleA').muzzleEffect!;e.update(state({age:0,ads:1}));
  expect((e.mesh.material as T.ShaderMaterial).uniforms.uAds.value).toBe(1);
 });
});

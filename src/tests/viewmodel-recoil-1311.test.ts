import {describe,expect,it} from 'vitest';
import {RECOIL_SPRINGS,ViewmodelRecoil,recoilClass} from '../engine/rendering/ViewmodelRecoil';
import type {WeaponId} from '../engine/types';

// 13.11: each class of gun recoils the way real ones do: a rifle pushes back fast and flips
// little, a handgun's muzzle flips later and further, an automatic buzzes with its bolt carrier.
type Gun=Exclude<WeaponId,'knife'>;
const run=(weapon:Gun,fps:number,seconds:number,shots:number[]=[0])=>{
 const r=new ViewmodelRecoil(),dt=1/fps,out:{t:number;pitch:number;z:number;y:number}[]=[];let next=0;
 // Each frame advances to its time, then fires the shots due by then (frames land on shot times).
 for(let f=0;f*dt<=seconds;f++){const t=f*dt,o=r.update(f?dt:0,{pitch:0,yaw:0},0);out.push({t,pitch:o.pitch,z:o.z,y:o.y});
  while(next<shots.length&&shots[next]<=t+1e-9){r.shot(weapon,next,next);next++;}}
 return {out,settling:r.settling};
};
const peak=(trace:{t:number;pitch:number}[])=>trace.reduce((a,b)=>b.pitch>a.pitch?b:a);

describe('13.11 viewmodel recoil by class',()=>{
 it('classifies every gun',()=>{
  expect(recoilClass('rifleA')).toBe('rifle');expect(recoilClass('sheriff')).toBe('magnum');
  expect(recoilClass('classic')).toBe('pistol');expect(recoilClass('bucky')).toBe('shotgun');expect(recoilClass('odin')).toBe('heavy');
 });
 it('a handgun muzzle flips later and further than a rifle and a magnum later still',()=>{
  const rifle=peak(run('rifleA',240,.5).out),pistol=peak(run('classic',240,.5).out),magnum=peak(run('sheriff',240,.5).out);
  expect(pistol.t).toBeGreaterThan(rifle.t*1.25);expect(magnum.t).toBeGreaterThan(pistol.t);
  expect(pistol.pitch).toBeGreaterThan(rifle.pitch);expect(magnum.pitch).toBeLessThan(.35);
 });
 it('settles within half a second after a single shot',()=>{
  for(const g of ['rifleA','classic','sheriff','bucky','operator','odin'] as Gun[]){const {out}=run(g,240,.7);
   const late=out.filter(o=>o.t>.5);expect(Math.max(...late.map(o=>Math.abs(o.pitch))),g).toBeLessThan(.01);}
 });
 it('looks the same at 30 and 240 frames per second',()=>{
  const shots=[0,.1,.2,.3];
  const a=run('rifleA',30,.6,shots).out,b=run('rifleA',240,.6,shots).out;
  for(const x of a){const y=b.find(o=>Math.abs(o.t-x.t)<1e-6)!;expect(Math.abs(x.pitch-y.pitch)).toBeLessThan(.01);expect(Math.abs(x.z-y.z)).toBeLessThan(.002);}
 });
 it('an automatic rifle buzzes with its bolt carrier; a pistol does not',()=>{
  expect(RECOIL_SPRINGS.rifle.buzz).toBeGreaterThan(0);expect(RECOIL_SPRINGS.heavy.buzz).toBeGreaterThan(0);expect(RECOIL_SPRINGS.pistol.buzz).toBe(0);
  // The buzz is fast: in the 30 ms after a shot the rifle's height wobbles through more turns than a pistol's.
  const turns=(g:Gun)=>{const {out}=run(g,1000,.03);let n=0;for(let i=2;i<out.length;i++){const a=out[i-1].y-out[i-2].y,b=out[i].y-out[i-1].y;if(a*b<0)n++;}return n;};
  expect(turns('rifleA')).toBeGreaterThan(turns('classic'));
 });
});

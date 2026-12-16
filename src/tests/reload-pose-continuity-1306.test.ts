import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {ALL_WEAPONS} from '../config/weapons';
import {Weapon} from '../engine/weapons/Weapon';
import {reloadProgress} from '../engine/rendering/viewmodel';

// 13.13 audit M69: the viewmodel timed every reload against the profile's full reload time. Round-by-round reloads
// (Bucky, Marshal) and the Outlaw's one-round reload end sooner, so the pose stopped part-way and snapped back in one
// frame: up to 24 degrees of roll and a 172 mm magazine jump.
const NO_INPUT={fire:false,ads:false,reload:false} as never;
function reloadFrames(id:keyof typeof ALL_WEAPONS,missing:number){
 const p=ALL_WEAPONS[id],w=new Weapon(p,1);w.equipUntil=0;w.ammo=p.magazine-missing;w.infiniteReserve=true;w.requestReload(0);
 const poses:number[]=[];for(let f=1;f<=Math.ceil(p.reloadTime*60)+30;f++){const t=f/60;w.step(t,1/60,NO_INPUT,()=>{});
  poses.push(Math.sin(reloadProgress(w,t)*Math.PI));}
 return poses;
}
const guns=(Object.keys(ALL_WEAPONS) as (keyof typeof ALL_WEAPONS)[]).filter(id=>id!=='knife'&&ALL_WEAPONS[id].magazine>0);
describe('the reload pose over the reload the weapon runs',()=>{
 it('never jumps more than a smooth step in one 60 Hz frame, for every gun and every missing count',()=>{
  const bad:string[]=[];
  for(const id of guns)for(let missing=1;missing<=ALL_WEAPONS[id].magazine;missing++){const poses=reloadFrames(id,missing);
   let last=0;for(const [frame,pose] of poses.entries()){if(Math.abs(pose-last)>.12)bad.push(`${id} missing ${missing} frame ${frame}`);last=pose;}}
  expect(bad).toEqual([]);
 });
 it('runs the whole pose on the short reloads',()=>{
  for(const [id,missing] of [['bucky',1],['bucky',3],['marshal',2],['outlaw',1]] as const){const poses=reloadFrames(id,missing);
   expect(Math.max(...poses),`${id} ${missing}`).toBeGreaterThan(.99);expect(poses.at(-1)).toBe(0);}
 });
 it('is what the renderer uses',()=>{
  const source=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(source).toMatch(/reload=reloadProgress\(w,s\.time\)/);
  expect(source).not.toMatch(/reloadStarted\)\/w\.profile\.reloadTime/);
 });
});

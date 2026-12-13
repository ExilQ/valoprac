import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {RELOAD_FETCH_DROP,RELOAD_MAGAZINE_GONE,reloadFrame,reloadRounds,reloadStyle} from '../engine/rendering/reloadMotion';
import {ALL_WEAPONS} from '../config/weapons';
import type {WeaponId} from '../engine/types';

// 13.11: the reload was one sin(pi p) bump (the same magazine sank 18 cm and came
// back, the support hand never fetched a fresh one) and ran over reloadTime even
// when the real reload was shorter, so a shotgun topping up one shell snapped
// back to rest at 20 % of its animation. See docs/RELOAD_MOTION_13.11.md.
const GUNS=(Object.keys(ALL_WEAPONS) as WeaponId[]).filter(id=>id!=='knife');
const frame=(id:WeaponId,p:number,d=ALL_WEAPONS[id].reloadTime,n=5)=>reloadFrame(id,p*d,d,n);
const CHANNELS=['cant','support','magazine','cylinder','spin','x','y','z','pitch','roll'] as const;

describe('13.11 reload motion',()=>{
 it('starts and ends exactly at rest and is a pure function of time',()=>{
  for(const id of GUNS)for(const p of [0,1,1.2,-.1]){const f=frame(id,p);
   for(const k of CHANNELS)expect(f[k],`${id} ${k} @${p}`).toBe(0);expect(f.magazineShown).toBe(true);}
  for(const id of GUNS)expect(frame(id,.37)).toEqual(frame(id,.37));
 });
 it('moves smoothly: no channel steps far between 4 ms frames',()=>{
  for(const id of GUNS){const d=ALL_WEAPONS[id].reloadTime;
   let last=reloadFrame(id,0,d,5);
   for(let t=.004;t<=d+.004;t+=.004){const f=reloadFrame(id,t,d,5);
    for(const k of ['cant','support','cylinder','x','y','z','pitch','roll'] as const)expect(Math.abs(f[k]-last[k]),`${id} ${k} @${t.toFixed(3)}`).toBeLessThan(.06);
    last=f;}}
 });
 it('drops the empty magazine out of frame and brings a fresh one up with the hand',()=>{
  for(const id of GUNS){const style=reloadStyle(id);if(style==='round'||style==='revolver')continue;
   const d=ALL_WEAPONS[id].reloadTime,hidden:number[]=[];let seated=-1;
   for(let p=0;p<1;p+=.005){const f=reloadFrame(id,p*d,d);if(!f.magazineShown)hidden.push(p);
    // While the fresh magazine rides up, it stays with the fetching hand.
    if(f.magazineShown&&f.support>1&&p>.4)expect(f.magazine,`${id} @${p.toFixed(3)}`).toBeCloseTo(RELOAD_FETCH_DROP*(f.support-1),6);
    if(seated<0&&p>.4&&f.magazine<1e-6&&f.support<=1)seated=p;}
   expect(hidden.length,`${id} empty magazine leaves the frame`).toBeGreaterThan(0);
   expect(Math.min(...hidden)).toBeLessThan(.35);
   expect(seated,`${id} seated`).toBeGreaterThan(.5);expect(seated).toBeLessThan(.75);
   // The hand is below the frame while the empty one falls away.
   expect(Math.max(...hidden.map(p=>reloadFrame(id,p*d,d).support))).toBeGreaterThan(1.9);
  }
 });
 it('falls under gravity, not at a constant rate',()=>{
  const d=2.5,at=(p:number)=>reloadFrame('rifleA',p*d,d).magazine,a=at(.16),b=at(.18),c=at(.2);
  expect(c-b).toBeGreaterThan((b-a)*1.4);expect(RELOAD_MAGAZINE_GONE).toBeGreaterThan(.3);
 });
 it('revolver swings the cylinder out, tips up to eject, down to load, closes with a spin',()=>{
  const d=ALL_WEAPONS.sheriff.reloadTime,at=(p:number)=>reloadFrame('sheriff',p*d,d);
  expect(at(.25).cylinder).toBe(1);expect(at(.25).pitch).toBeGreaterThan(.3);
  expect(at(.6).pitch).toBeLessThan(-.1);expect(at(.95).cylinder).toBe(0);expect(at(.99).spin).toBeCloseTo(2*Math.PI,5);
 });
 it('one-round-at-a-time reloads make one hand trip per round',()=>{
  for(const id of ['bucky','marshal'] as const)for(const n of [1,3,5]){const d=n*ALL_WEAPONS[id].reloadPerRound!;
   expect(reloadRounds(d,ALL_WEAPONS[id].reloadPerRound)).toBe(n);
   let trips=0,up=false;for(let t=0;t<d;t+=.004){const s=reloadFrame(id,t,d,n).support;if(!up&&s>1.5){trips++;up=true;}if(s<1.2)up=false;}
   expect(trips,`${id} ${n}`).toBe(n);}
 });
 it('the renderer runs the reload over its real length',()=>{
  const source=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(source).toContain('length=w.reloadingUntil===null?0:w.reloadingUntil-w.reloadStarted');
  expect(source).toContain('reloadFrame(s.weaponId,s.time-w.reloadStarted,length,reloadRounds(length,w.profile.reloadPerRound))');
  expect(source).not.toMatch(/Math\.sin\(reload\*Math\.PI\)/);
 });
});

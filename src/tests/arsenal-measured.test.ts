import {describe,it,expect} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type GunId,type InputState} from '../engine/types';
import {ALL_GUNS,ALL_WEAPONS} from '../config/weapons';

/** 13.01 re-verification: every firearm is measured in the running
 * simulation (not read back from config) against the official VALORANT Wiki
 * (wiki.playvalorant.com/en-us, read 2026-12-06, patch 13.11). Damage in the
 * wiki infobox is rounded to whole numbers; the trainer keeps the decimals. */
const WIKI:Record<GunId,{rate:number;mag:number;reload:number;equip:number;run:number;damage:[number,number,number,number][]}>={
 classic:{rate:6.75,mag:12,reload:1.75,equip:.75,run:5.73,damage:[[30,78,26,22],[50,66,22,18]]},
 shorty:{rate:3,mag:2,reload:1.75,equip:.75,run:5.4,damage:[[7,22,11,9],[15,12,6,5],[50,6,3,2]]},
 frenzy:{rate:10,mag:15,reload:1.5,equip:1,run:5.73,damage:[[20,78,26,22],[50,63,21,17]]},
 ghost:{rate:6.75,mag:13,reload:1.5,equip:.75,run:5.73,damage:[[30,105,30,25],[50,87,25,21]]},
 sheriff:{rate:4,mag:6,reload:2.25,equip:1,run:5.4,damage:[[30,159,55,46],[50,145,50,42]]},
 bandit:{rate:5.1,mag:8,reload:1.5,equip:.75,run:5.4,damage:[[10,152,39,33],[30,128,39,33],[50,112,34,28]]},
 stinger:{rate:16,mag:20,reload:2.25,equip:.75,run:5.73,damage:[[15,67,27,22],[50,57,23,19]]},
 spectre:{rate:13.33,mag:30,reload:2.25,equip:.75,run:5.73,damage:[[15,78,26,22],[30,66,22,18],[50,60,20,17]]},
 bucky:{rate:1.1,mag:5,reload:2.5,equip:1,run:5.06,damage:[[8,34,17,14],[12,26,13,11],[50,18,9,7]]},
 judge:{rate:3.5,mag:5,reload:2.2,equip:1,run:5.06,damage:[[10,34,17,14],[15,20,10,8],[50,14,7,5]]},
 bulldog:{rate:10,mag:24,reload:2.5,equip:1,run:5.4,damage:[[50,115,35,29]]},
 guardian:{rate:5.25,mag:12,reload:2.5,equip:1,run:5.4,damage:[[50,195,65,49]]},
 rifleB:{rate:11,mag:30,reload:2.5,equip:1,run:5.4,damage:[[20,156,39,33],[50,140,35,29]]},
 rifleA:{rate:9.75,mag:25,reload:2.5,equip:1,run:5.4,damage:[[50,160,40,34]]},
 warden:{rate:7,mag:18,reload:2.5,equip:1,run:5.4,damage:[[50,200,50,42]]},
 marshal:{rate:1.5,mag:5,reload:2.5,equip:1.25,run:5.4,damage:[[50,202,101,85]]},
 outlaw:{rate:2.75,mag:2,reload:3.8,equip:1.25,run:5.4,damage:[[50,238,140,119]]},
 operator:{rate:.6,mag:5,reload:3.7,equip:1.5,run:5.13,damage:[[50,255,150,120]]},
 ares:{rate:13,mag:50,reload:3.25,equip:1.25,run:5.13,damage:[[30,75,30,25],[50,70,28,23]]},
 odin:{rate:12,mag:100,reload:5,equip:1.25,run:5.13,damage:[[30,95,38,32],[50,77,31,26]]},
};
const DT=1/120;
const sim=(infinite:boolean)=>{const s=new Simulation('free','knife',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'range' as never,behavior:'stationary',infiniteMagazine:infinite});
  s.running=true;return s;};
const press=(n:number):InputState=>({...emptyInput(),fire:true,firePresses:1,jumpPresses:n<0?1:0});

describe('13.01 re-verification: measured weapon behaviour matches the wiki',()=>{
 it('damage tables match the wiki (whole numbers as the wiki rounds them)',()=>{
  for(const id of ALL_GUNS){
   const p=ALL_WEAPONS[id],w=WIKI[id];expect(p.damage.length,id).toBe(w.damage.length);
   p.damage.forEach((d,i)=>{const [to,h,b,l]=w.damage[i];if(Number.isFinite(d.maxDistance))expect(d.maxDistance,id).toBe(to);for(const [mine,wiki] of [[d.head,h],[d.body,b],[d.leg,
     l]])expect(Math.abs(mine-wiki),`${id} band ${i}`).toBeLessThan(1);});
  }
 });
 it('equip time, fire interval, magazine and reload measured from the simulation',()=>{
  for(const id of ALL_GUNS){
   const w=WIKI[id],s=sim(false);s.switchWeapon(id);const start=s.time;
   const shots:number[]=[];s.onShot=e=>{if(e.weapon===id)shots.push(e.timestamp);};
   // Hold and tap the trigger every tick until the magazine runs dry.
   for(let n=0;n<Math.round((w.equip+w.mag/w.rate+2)*120)&&s.weapon.ammo>0;n++)s.step(DT,press(n));
   expect(shots.length,id).toBe(w.mag);
   // First round leaves when the equip time ends (within one tick).
   expect(Math.abs(shots[0]-start-w.equip),id).toBeLessThan(DT*1.01);
   // Steady fire interval (the Odin starts at 12/s and spins up).
   const gaps=shots.slice(1).map((t,i)=>t-shots[i]);
   if(id==='odin')expect(Math.abs(gaps[0]-1/12),id).toBeLessThan(DT);
   else{const mean=gaps.reduce((a,b)=>a+b,0)/Math.max(1,gaps.length);if(gaps.length)expect(Math.abs(mean-1/w.rate),id).toBeLessThan(DT);}
   // Reload from empty: the full reload time (Bucky/Marshal per round, Outlaw both rounds).
   const before=s.time;s.step(DT,{...emptyInput(),reload:true});
   const until=s.weapon.reloadingUntil;expect(until,id).not.toBeNull();
   expect(Math.abs(until!-before-w.reload),id).toBeLessThan(DT*1.01);
  }
 });
 it('run speed with each weapon drawn',()=>{
  for(const id of ALL_GUNS){
   const s=sim(true);s.switchWeapon(id);
   for(let n=0;n<240;n++)s.step(DT,{...emptyInput(),forward:1});
   expect(Math.abs(s.movement.speed-WIKI[id].run),id).toBeLessThan(.02);
  }
 });
});

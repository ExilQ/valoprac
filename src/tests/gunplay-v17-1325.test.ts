import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ALL_GUNS,GUNPLAY_WEAPONS} from '../config/weapons';
import {emptyInput,type GunId,type InputState,type Mode,type Settings} from '../engine/types';
import {GAMEPLAY_SIMULATION_RULES,type SimulationRulesId} from '../engine/simulation/rules';

// 13.25 (gunplay-v17). Live checks on 13.24 found: the Marshal stayed scoped after a shot and loaded its rounds in one go,
// a right click while the Bucky was still pumping was lost, timed modes ignored body damage, and the sprays climbed less
// than half as far as the real guns.
const DT=1/120,DEG=180/Math.PI;
function sim(weapon:GunId,mode:Mode='free',settings:Partial<Settings>={},rules?:SimulationRulesId){
 const s=new Simulation(mode,weapon,{...structuredClone(DEFAULT_SETTINGS),...settings},{},rules);s.running=true;run(s,2);return s;}
function run(s:Simulation,seconds:number,input:Partial<InputState>={}){for(let i=0;i<Math.round(seconds/DT);i++)s.step(DT,{...emptyInput(),...input});}
const click=(s:Simulation,input:Partial<InputState>={})=>s.step(DT,{...emptyInput(),fire:true,firePresses:1,...input});
/** Highest bullet climb (deg) of a held spray nobody controls. */
function climb(weapon:GunId,rules?:SimulationRulesId){
 const s=sim(weapon,'free',{},rules);let top=0;
 for(let i=0;i<360&&s.weapon.ammo>0;i++){s.step(DT,{...emptyInput(),fire:true,firePresses:i?0:1});top=Math.max(top,s.weapon.recoil.pitch);}
 return top;}

describe('gunplay-v17 recoil',()=>{
 it('climbs as far as players have measured on a full spray',()=>{
  for(const [id,target] of [['rifleA',9],['rifleB',7.5],['spectre',6],['stinger',7],['ares',8],['odin',9]] as const){
   const now=climb(id);expect(now,id).toBeGreaterThan(target*.8);expect(now,id).toBeLessThan(target*1.2);}
 });
 it('kicks harder early in every spray, and the Frenzy is near its top by the sixth bullet',()=>{
  const at=(id:GunId,shot:number,rules?:SimulationRulesId)=>{const s=sim(id,'free',{},rules);for(let i=0;s.shots.length<shot;i++)s.step(DT,{...emptyInput(),fire:true,
    firePresses:i?0:1});return s.weapon.recoil.pitch;};
  for(const id of ['rifleA','rifleB','frenzy','stinger','spectre','ares','odin'] as const)expect(at(id,5),id).toBeGreaterThan(at(id,5,GAMEPLAY_SIMULATION_RULES)*1.5);
  expect(at('frenzy',6)).toBeGreaterThan(GUNPLAY_WEAPONS.frenzy.gunplay!.top!*.9);
 });
 it('gives every gun its own curve',()=>{
  const curves=ALL_GUNS.map(id=>JSON.stringify(GUNPLAY_WEAPONS[id].recoil));expect(new Set(curves).size).toBe(ALL_GUNS.length);
 });
 it('sways to a side but never past its limit',()=>{
  for(const id of ['rifleA','rifleB','odin'] as const)for(let k=0;k<4;k++){
   const s=sim(id,'free',{seed:100+k});let side=0;
   for(let i=0;i<500&&s.weapon.ammo>0;i++){s.step(DT,{...emptyInput(),fire:true,firePresses:i?0:1});side=Math.max(side,Math.abs((s.weapon.recoil as unknown as {sway:number}).sway));}
   expect(side,id).toBeGreaterThan(.4);expect(side,id).toBeLessThanOrEqual(GUNPLAY_WEAPONS[id].gunplay!.width+1e-6);}
 });
 it('shows part of the recoil on the crosshair from the hip and all of it when aiming',()=>{
  const hip=sim('rifleA');expect(hip.recoilFollow).toBeCloseTo(.5,6);
  const aimed=sim('rifleA');run(aimed,.6,{ads:true});expect(aimed.recoilFollow).toBeCloseTo(1,3);
 });
});

describe('gunplay-v17 aiming',()=>{
 it('aims while strafing and running',()=>{
  for(const id of ['bulldog','warden','marshal','rifleA','stinger'] as const){const s=sim(id);run(s,.4,{strafe:1});run(s,.5,{strafe:1,ads:true});
   expect(s.movement.speed,id).toBeGreaterThan(2);expect(s.adsAmount,id).toBeGreaterThan(.95);}
 });
 it('fires a three-round burst from an aimed Bulldog on one press',()=>{
  const s=sim('bulldog');run(s,.5,{ads:true});const before=s.weapon.ammo;click(s,{ads:true});run(s,.6,{ads:true});expect(before-s.weapon.ammo).toBe(3);
 });
 it('drops the Marshal scope after a scoped shot until aim is pressed again',()=>{
  const s=sim('marshal');run(s,.6,{ads:true});expect(s.adsAmount).toBeGreaterThan(.95);
  click(s,{ads:true});run(s,1.5,{ads:true});expect(s.ads).toBe(false);expect(s.adsAmount).toBeLessThan(.05);
  run(s,.1);run(s,.6,{ads:true});expect(s.ads).toBe(true);
  const old=sim('marshal','free',{},GAMEPLAY_SIMULATION_RULES);run(old,.6,{ads:true});click(old,{ads:true});run(old,1.5,{ads:true});expect(old.ads).toBe(true);
 });
 it('ends the toggled aim after the tick, because the simulation restores its input after the gun has stepped',()=>{
  // Clearing the request inside onShot is undone by the end of the tick; the next right-click then turned aiming off.
  const s=sim('marshal'),input=emptyInput();input.ads=true;for(let i=0;i<80;i++)s.step(DT,input);expect(s.ads).toBe(true);
  s.onShot=()=>{input.ads=false;};input.fire=true;input.firePresses=1;s.step(DT,input);expect(input.ads).toBe(true);
  const source=readFileSync('src/engine/Runtime.ts','utf8');
  expect(source).toMatch(/s\.step\(dt,this\.input\.consumeMovementTick\(dt,s\.time\)\);\s*if\(this\.aimEnds\)\{this\.aimEnds=false;this\.input\.releaseAim\(\);\}/);
  expect(source.match(/this\.aimEnds=true/g)).toHaveLength(2);
 });
});

describe('gunplay-v17 shotguns and single loading',()=>{
 it('traces every pellet of every shotgun',()=>{
  for(const [id,n] of [['shorty',GUNPLAY_WEAPONS.shorty.pellets],['bucky',GUNPLAY_WEAPONS.bucky.pellets],['judge',GUNPLAY_WEAPONS.judge.pellets]] as const){
   const s=sim(id);click(s);const paths=s.pelletsOf(s.shots.at(-1)!);expect(n).toBeGreaterThan(5);expect(paths.length,id).toBe(n);
   expect(new Set(paths.map(p=>`${p.to.x.toFixed(4)},${p.to.y.toFixed(4)}`)).size,id).toBeGreaterThan(5);}
 });
 it('fires the Bucky alternate shot, also when it is asked for just before the gun is ready',()=>{
  const s=sim('bucky');s.step(DT,{...emptyInput(),scopePresses:1});expect(s.shots).toHaveLength(1);
  const slug=s.pelletsOf(s.shots[0]);expect(slug.filter(p=>p.burst)).toHaveLength(1);expect(slug.length).toBeGreaterThan(4);
  const cycle=s.weapon.nextShot-s.time;run(s,cycle-.2);s.step(DT,{...emptyInput(),scopePresses:1});expect(s.shots).toHaveLength(1);
  run(s,.4);expect(s.shots).toHaveLength(2);
  // Held from right after a shot it waits for the pump; the shot comes once.
  s.step(DT,{...emptyInput(),scopePresses:1,scopeHeld:true});run(s,1.3,{scopeHeld:true});expect(s.shots).toHaveLength(3);run(s,1.2,{scopeHeld:true});expect(s.shots).toHaveLength(3);
 });
 it('loads the Marshal and the Bucky one round at a time, and a shot ends the reload',()=>{
  for(const id of ['marshal','bucky'] as const){const s=sim(id),per=GUNPLAY_WEAPONS[id].reloadPerRound!,full=s.weapon.ammo;
   for(let i=0;i<4;i++){click(s);run(s,1.6);}expect(s.weapon.ammo,id).toBe(full-4);
   s.step(DT,{...emptyInput(),reload:true});run(s,per*1.05);expect(s.weapon.ammo,id).toBe(full-3);run(s,per);expect(s.weapon.ammo,id).toBe(full-2);
   expect(s.weapon.reloadingUntil,id).not.toBeNull();const shots=s.shots.length;click(s);run(s,.1);
   expect(s.weapon.reloadingUntil,id).toBeNull();expect(s.shots.length,id).toBe(shots+1);expect(s.weapon.ammo,id).toBe(full-3);}
 });
});

describe('gunplay-v17 kills',()=>{
 it('counts body damage in every timed mode but headshot precision',()=>{
  const downs=(mode:Mode,rules?:SimulationRulesId)=>{
   const s=sim('rifleA',mode,{eliminationRule:'damage'},rules);let hits=0;
   for(let i=0;i<6000&&hits<8;i++){
    const t=s.targets.find(t=>t.active);if(!t){s.step(DT,emptyInput());continue;}
    const p=t.headPosition(new Vector3()).sub(s.movement.position);p.y-=s.movement.eyeHeight+.45;
    const gain=s.settings.sensitivity*s.settings.degreesPerCount;s.look(-(Math.atan2(-p.x,-p.z)-s.viewYaw)*DEG/gain,-(Math.atan2(p.y,Math.hypot(p.x,p.z))-s.viewPitch)*DEG/gain);
    const n=s.shots.length;s.step(DT,{...emptyInput(),fire:true,firePresses:1});
    if(s.shots.length>n&&['torso','arm'].includes(s.shots.at(-1)!.hit))hits++;
    if(s.kills.length)return s.shots.at(-1)!.hit==='head'?Infinity:hits;
    for(let k=0;k<30;k++)s.step(DT,emptyInput());}
   return Infinity;};
  expect(downs('braking')).toBeLessThanOrEqual(5);expect(downs('precision')).toBe(Infinity);
  expect(downs('braking',GAMEPLAY_SIMULATION_RULES)).toBe(Infinity);
 },30000);
});

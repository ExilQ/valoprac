import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type PracticeMap,type WeaponId} from '../engine/types';
import {SeededRandom} from '../engine/simulation/random';
import {standingSpace} from '../engine/tactical/levels';
import {MAP_COURSES} from '../config/mapCourses';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';

/** Whole-game matrix: 3 movement profiles x 5 weapons x every map under seeded
 * random input (move, crouch, walk, jump, look, fire, ADS, reload).
 * See docs/VERIFICATION_FULL_12.45.md. */
const DT=1/120;
const MAPS:PracticeMap[]=['range','tactical','long','garage','site','mid','tower','multi','complex','bunny','wallbang',...MAP_COURSES.map(c=>c.id as PracticeMap)];
const WEAPONS:WeaponId[]=['rifleA','rifleB','sheriff','operator','knife'];
const PROFILES=[['valorant','cs2'],['counterStrike','cs2'],['counterStrike','sourceClassic']] as const;
const RUN:Record<WeaponId,number>={rifleA:5.4,rifleB:5.4,sheriff:5.4,operator:5.13,knife:6.75} as never;
const CONTACT_CAP={cs2:5.94,sourceClassic:20};

function session(map:PracticeMap,weapon:WeaponId,physics:string,preset:string,seed:number,ticks:number,extra:object={},record=false){
 const s=new Simulation('free',weapon,{...structuredClone(DEFAULT_SETTINGS),practiceMap:map,movementPhysics:physics as never,csMovementPreset:preset as never,combatMode:'gunfight',exposureEnabled:false,seed,...extra});
 s.running=true;const recorder=record?new ReplayRecorder(s):null,rng=new SeededRandom(seed);
 const issues:string[]=[];const shotTimes:number[]=[];let peak=0;
 let held={forward:0,strafe:0,walk:false,crouch:false,fire:false,ads:false,reload:false};
 for(let n=0;n<ticks;n++){
  if(n%14===0)held={forward:Math.floor(rng.next()*3)-1,strafe:Math.floor(rng.next()*3)-1,walk:rng.next()<.2,crouch:rng.next()<.2,fire:rng.next()<.35,ads:rng.next()<.2,reload:rng.next()<.03};
  if(n%25===0)s.look((rng.next()-.5)*700,(rng.next()-.5)*80);
  const jump=rng.next()<.03,before=s.shots.length;
  s.step(DT,{...emptyInput(),...held,jump,jumpHeld:jump,jumpPresses:jump?1:0});
  if(s.shots.length>before)shotTimes.push(s.time);
  const p=s.movement.position,v=s.movement.velocity,w=s.weapon;
  if(![p.x,p.y,p.z,v.x,v.y,v.z,s.yaw,s.pitch].every(Number.isFinite)){issues.push(`t${n} non-finite player`);break;}
  peak=Math.max(peak,Math.hypot(v.x,v.z));
  if(w.ammo<0||w.reserve<0||w.ammo>w.profile.magazine)issues.push(`t${n} ammo ${w.ammo}/${w.reserve}`);
  if(p.y<-.05)issues.push(`t${n} below the floor`);
  if(n%6===0&&!standingSpace(s.obstacles,p,s.movement.profile.radius*.9,1))issues.push(`t${n} inside geometry`);
  // A dead target keeps its overkill (a 160 headshot leaves -10 of 150) until it respawns; a live one must have health left.
  for(const t of s.targets)if(!Number.isFinite(t.health)||t.active&&t.health<=0||!t.position.toArray().every(Number.isFinite))issues.push(`t${n} bot state`);
 }
 const hash=[s.movement.position.x,s.movement.position.y,s.movement.position.z,s.yaw,s.pitch,...s.targets.flatMap(t=>[t.position.x,t.position.z,t.health])].map(x=>x.toFixed(9)).join();
 return{issues,peak,shotTimes,hash,weapon:s.weapon.profile,record:recorder?.finish()??null};
}

function wallPush(physics:string,rules?:string){
 // Starts 1e-7 m inside a 0.4 m wall (x -5.4..-5.0 on 'mid'), jumps and keeps pushing into it.
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'mid' as never,movementPhysics:physics as never,combatMode:'learning',exposureEnabled:false},{},(rules??CURRENT_SIMULATION_RULES) as never);s.running=true;
 const m=s.movement;m.position.set(-4.72-1e-7,0,4.8);m.previous.copy(m.position);let deepest=0;
 for(let n=0;n<240;n++){const jump=n%60===0;s.step(DT,{...emptyInput(),jump,jumpHeld:jump,jumpPresses:jump?1:0});m.velocity.x=Math.min(m.velocity.x,-3);deepest=Math.max(deepest,-(m.position.x-m.profile.radius)-5);}
 return deepest;
}

describe('12.45 contact-v13: no tunnelling through a touched wall',()=>{
 it('keeps an airborne body that already touches a wall from sliding into it',()=>{
  for(const physics of ['valorant','counterStrike'])expect(wallPush(physics),physics).toBeLessThan(1e-6);
 });
 it('keeps the earlier behaviour for braking-v12 replays',()=>{
  expect(wallPush('valorant','braking-v12')).toBeGreaterThan(1);
 });
});

describe('12.45 whole-game verification matrix',()=>{
 it('keeps state finite, outside walls, above the floor, within speed caps and fire rates (360 sessions)',()=>{
  const failures:string[]=[];
  for(const [physics,preset] of PROFILES)for(const weapon of WEAPONS)for(const map of MAPS){
   const r=session(map,weapon,physics,preset,map.length*97+weapon.length,600),key=`${physics}/${preset}/${weapon}/${map}`;
   failures.push(...r.issues.slice(0,2).map(x=>`${key} ${x}`));
   const cap=physics==='valorant'?RUN[weapon]*1.10:CONTACT_CAP[preset];
   if(r.peak>cap+1e-6)failures.push(`${key} speed ${r.peak.toFixed(3)} > ${cap}`);
   // Shots land on 120 Hz ticks: a gap may be up to one tick short, never more.
   const fastest=1/Math.max(r.weapon.fireRate,r.weapon.adsFireRate??0);
   for(let i=1;i<r.shotTimes.length;i++)if(r.shotTimes[i]-r.shotTimes[i-1]<fastest-DT-1e-9)failures.push(`${key} shot gap ${(r.shotTimes[i]-r.shotTimes[i-1]).toFixed(4)}`);
  }
  expect(failures).toEqual([]);
 },300000);
 it('holds the exact average fire rate over a full-auto spray',()=>{
  for(const weapon of ['rifleA','rifleB'] as WeaponId[]){
   const s=new Simulation('free',weapon,{...structuredClone(DEFAULT_SETTINGS),practiceMap:'range' as never});s.running=true;const times:number[]=[];
   for(let n=0;n<600&&times.length<20;n++){const before=s.shots.length;s.step(DT,{...emptyInput(),fire:true});if(s.shots.length>before)times.push(s.time);}
   const rate=(times.length-1)/(times[times.length-1]-times[0]);
   expect(times.length).toBe(20);expect(Math.abs(rate-s.weapon.profile.fireRate)/s.weapon.profile.fireRate).toBeLessThan(.01);
  }
 });
 it('is deterministic and replays exactly with bots and every kind of bot movement',async()=>{
  const failures:string[]=[];
  for(const map of ['complex','site','split','mid'] as PracticeMap[])for(const botMovement of ['off','random','canezerra','something']){
   const a=session(map,'rifleA','valorant','cs2',5,900,{botMovement},true),b=session(map,'rifleA','valorant','cs2',5,900,{botMovement});
   if(a.hash!==b.hash)failures.push(`${map}/${botMovement} differs between runs`);
   if(!(await new ReplayPlayer(a.record!).verify()).passed)failures.push(`${map}/${botMovement} replay mismatch`);
  }
  expect(failures).toEqual([]);
 },300000);
});

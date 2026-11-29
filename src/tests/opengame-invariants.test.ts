import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type PracticeMap} from '../engine/types';
import {SeededRandom} from '../engine/simulation/random';
import {standingSpace} from '../engine/tactical/levels';
import {MAP_COURSES} from '../config/mapCourses';
import {BOT_MOVEMENT_STYLE_IDS} from '../engine/tactical/botMovementStyles';

/** Self-tests modelled on the OpenGame verification gates (finite state,
 * no actor inside solid geometry, state transitions under random input).
 * See docs/VERIFICATION_OPENGAME.md. */
const DT=1/120;
const MAPS:PracticeMap[]=['range','tactical','long','garage','site','mid','tower','multi','complex','bunny','wallbang',...MAP_COURSES.map(c=>c.id as PracticeMap)];

function fuzz(practiceMap:PracticeMap,seed:number,ticks:number,botMovement:string='off'){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),practiceMap,combatMode:'gunfight',exposureEnabled:false,botMovement:botMovement as never,seed,infiniteReserve:true});
 s.running=true;const rng=new SeededRandom(seed);const issues:string[]=[];
 let held={forward:0,strafe:0,walk:false,crouch:false,fire:false};
 const startedInside=(s.defenders?s.targets.filter(t=>t.active&&!standingSpace(s.obstacles,t.position,.25*t.scale,1.2*t.scale)).length:0);
 for(let n=0;n<ticks;n++){
  if(n%15===0)held={forward:Math.floor(rng.next()*3)-1,strafe:Math.floor(rng.next()*3)-1,walk:rng.next()<.2,crouch:rng.next()<.2,fire:rng.next()<.3};
  if(n%30===0)s.look((rng.next()-.5)*600,(rng.next()-.5)*60);
  const jump=rng.next()<.02;
  s.step(DT,{...emptyInput(),...held,jump,jumpHeld:jump,jumpPresses:jump?1:0});
  const p=s.movement.position,v=s.movement.velocity;
  if(![p.x,p.y,p.z,v.x,v.y,v.z,s.yaw??0,s.viewPitch].every(Number.isFinite)){issues.push(`t${n}: non-finite player state`);break;}
  if(n%10===0){
   // The player capsule must never end a tick overlapping a solid (no tunnelling).
   if(!standingSpace(s.obstacles,p,s.movement.profile.radius*.9,1))issues.push(`t${n}: player inside geometry at ${p.toArray().map(x=>x.toFixed(2))}`);
   for(const t of s.targets){
    if(!t.position.toArray().every(Number.isFinite)||!t.velocity.toArray().every(Number.isFinite))issues.push(`t${n}: non-finite bot`);
   }
  }
 }
 // Bots that spawned clear must stay clear; a bot that ends inside a wall means it walked through one.
 const endedInside=s.defenders?s.targets.filter(t=>t.active&&!standingSpace(s.obstacles,t.position,.25*t.scale,1.2*t.scale)).length:0;
 if(endedInside>startedInside)issues.push(`bots inside geometry: ${startedInside} -> ${endedInside}`);
 return issues;
}

describe('OpenGame-style self-tests',()=>{
 it('keeps the player finite and outside solid geometry on every map under random input',()=>{
  const failures:string[]=[];
  for(const map of MAPS)for(const seed of [11,29])failures.push(...fuzz(map,seed,720).map(x=>`${map}/${seed} ${x}`));
  expect(failures).toEqual([]);
 },240000);
 it('keeps every bot movement style finite and outside walls during fights',()=>{
  const failures:string[]=[];
  for(const style of [...BOT_MOVEMENT_STYLE_IDS,'random'])for(const map of ['site','mid','complex'] as PracticeMap[])failures.push(...fuzz(map,7,960,style).map(x=>`${style}/${map} ${x}`));
  expect(failures).toEqual([]);
 },240000);
});

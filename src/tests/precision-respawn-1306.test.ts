import {describe,expect,it} from 'vitest';
import {Simulation,PRECISION_RESPAWN} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {FIELD_CHARACTER_GEOMETRY,FRESH_SPOTS_FIELD_GEOMETRY,PUSH_FIELD_GEOMETRY,usesFreshPrecisionSpots,type CharacterGeometryVersion} from '../engine/targets/characterProfile';
import {emptyInput} from '../engine/types';
import {visibleBetween} from '../engine/tactical/levels';
import {ENVIRONMENT} from '../engine/collision/environment';

// 13.11 content (C29). The headshot-precision mode promises targets at random spots, but each of its five targets
// came back within 0.7 m of its own fixed spot: a median 1.1 degrees (at most 4.5) from where it fell, so a run
// drilled the same five spots. From field-agent-10 a fallen target returns anywhere in the lane, at least 8 degrees
// from where it fell and clear of the other targets; field-agent-9 replays keep the fixed spots.
const yaw=(p:{x:number;z:number})=>Math.atan2(p.x,5-p.z)*180/Math.PI;
function respawns(version:CharacterGeometryVersion,seed:number){
 const s=new Simulation('precision','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{},CURRENT_SIMULATION_RULES,version);s.running=true;
 const jumps:number[]=[],yaws:number[]=[];let separation=Infinity,gap=Infinity;
 for(let k=0;k<100;k++){const t=s.targets[(k*3)%5],fell=yaw(t.position);t.eliminate(s.time);
  for(let j=0;j<100&&!t.active;j++)s.step(1/120,emptyInput());
  if(!t.active||!s.running)break;
  jumps.push(Math.abs(yaw(t.position)-fell));yaws.push(yaw(t.position));
  for(const o of s.targets)if(o!==t&&o.active){separation=Math.min(separation,Math.abs(yaw(o.position)-yaw(t.position)));
   gap=Math.min(gap,Math.hypot(o.position.x-t.position.x,o.position.z-t.position.z));}
  expect(t.position.x).toBeGreaterThanOrEqual(PRECISION_RESPAWN.minimumX);expect(t.position.x).toBeLessThanOrEqual(PRECISION_RESPAWN.maximumX);
  expect(t.position.z).toBeGreaterThanOrEqual(PRECISION_RESPAWN.farZ-1.8);expect(t.position.z).toBeLessThanOrEqual(PRECISION_RESPAWN.nearZ);
  // Never inside or behind the range's cover: clear of every box, head in view from the eye.
  for(const o of ENVIRONMENT)expect(Math.hypot(Math.max(o.box.min.x-t.position.x,0,t.position.x-o.box.max.x),
   Math.max(o.box.min.z-t.position.z,0,t.position.z-o.box.max.z))).toBeGreaterThan(.5);
  expect(visibleBetween(ENVIRONMENT,{x:0,y:s.movement.eyeHeight,z:5},{x:t.position.x,y:PRECISION_RESPAWN.headHeight,z:t.position.z},CURRENT_SIMULATION_RULES)).toBe(true);}
 jumps.sort((a,b)=>a-b);
 return {count:jumps.length,median:jumps[jumps.length>>1],least:jumps[0],spread:Math.max(...yaws)-Math.min(...yaws),separation,gap};
}

describe('C29: a fallen precision target comes back at a fresh spot',()=>{
 it('is the current version; field-agent-9 replays keep the fixed spots',()=>{
  expect(FRESH_SPOTS_FIELD_GEOMETRY).toBe('field-agent-10');expect(FIELD_CHARACTER_GEOMETRY).toBe('field-agent-11');
  expect(usesFreshPrecisionSpots(FRESH_SPOTS_FIELD_GEOMETRY)&&usesFreshPrecisionSpots(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesFreshPrecisionSpots(PUSH_FIELD_GEOMETRY)).toBe(false);
 });
 for(const seed of [1947,7,90210])it(`seed ${seed}: each respawn needs a flick and no target hides another`,()=>{
  const now=respawns(FIELD_CHARACTER_GEOMETRY,seed),old=respawns(PUSH_FIELD_GEOMETRY,seed);
  expect(now.count).toBeGreaterThan(90);
  expect(old.median).toBeLessThan(2);
  expect(now.least).toBeGreaterThanOrEqual(PRECISION_RESPAWN.minimumJumpDegrees);
  expect(now.median).toBeGreaterThan(12);
  expect(now.spread).toBeGreaterThan(36);
  // A crowded lane may leave the best of the draws a little inside the limits (3 degrees, 2.5 m), never on top.
  expect(now.separation).toBeGreaterThan(2.2);expect(now.gap).toBeGreaterThan(1.8);
 });
});

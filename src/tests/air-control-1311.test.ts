import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {VALORANT_AIR_CONTROL,VALORANT_BUNNY_HOP,VALORANT_PHYSICS} from '../config/movement';
import {Movement} from '../engine/movement/Movement';
import {steerUnrealAir,wishMovement} from '../engine/movement/MovementSolvers';
import {replayCompatibility,replayRulesFor} from '../engine/replay/integrity';
import {FIXED_DT as dt} from '../engine/simulation/FixedClock';
import {ARSENAL_SIMULATION_RULES,AIR_CONTROL_SIMULATION_RULES,CURRENT_SIMULATION_RULES,usesAirControlRules,type SimulationRulesId} from '../engine/simulation/rules';
import {emptyInput,type InputState} from '../engine/types';

// air-control-v15: VALORANT air control follows Unreal's falling movement. Before, a
// mid-air input turned the motion at most 3.6 rad/s and an opposite input pushed at
// half strength, so a running jump could not be stopped or reversed before landing.

interface Flight {path:{t:number;x:number;z:number;vx:number;vz:number}[];landed:boolean}
/** Run 0.3 s forward (-z), jump, then hold `air` until landing. */
function flight(rules:SimulationRulesId,air:Partial<InputState>,yaw=0):Flight{
 const m=new Movement(undefined,[]);m.setSimulationRules(rules);
 let tick=0;const step=(input:Partial<InputState>)=>m.step({...emptyInput(),...input},yaw,dt,++tick*dt);
 for(let i=0;i<36;i++)step({forward:1});
 step({forward:1,jump:true,jumpPresses:1});
 const path:Flight['path']=[];
 for(let n=0;n<120&&!m.grounded;n++){step(air);path.push({t:(n+1)*dt,x:m.position.x,z:m.position.z,vx:m.velocity.x,vz:m.velocity.z});}
 return{path,landed:m.grounded};
}
const heading=(p:{vx:number;vz:number})=>Math.atan2(p.vx,-p.vz)*180/Math.PI;

describe('air-control-v15: VALORANT air control',()=>{
 it('stays replayable and older replays keep the earlier air steering',()=>{
  expect(CURRENT_SIMULATION_RULES).toBe('footwork-v20');expect(AIR_CONTROL_SIMULATION_RULES).toBe('air-control-v15');
  expect(usesAirControlRules(AIR_CONTROL_SIMULATION_RULES)).toBe(true);expect(usesAirControlRules(CURRENT_SIMULATION_RULES)).toBe(false);
  expect(usesAirControlRules(ARSENAL_SIMULATION_RULES)).toBe(false);
  const old=replayCompatibility(ARSENAL_SIMULATION_RULES);
  expect(old.simulationVersion).toBe('valoprac-replay-simulation-14');
  expect(replayRulesFor(old as never)).toBe(ARSENAL_SIMULATION_RULES);
  expect(replayCompatibility(AIR_CONTROL_SIMULATION_RULES).simulationVersion).toBe('valoprac-replay-simulation-15');
  expect(replayRulesFor(replayCompatibility(AIR_CONTROL_SIMULATION_RULES) as never)).toBe(AIR_CONTROL_SIMULATION_RULES);
  expect(replayCompatibility().simulationVersion).toBe('valoprac-replay-simulation-19');
  expect(replayCompatibility().calibrationFingerprint).not.toBe(old.calibrationFingerprint);
 });

 it('an opposite key stops a running jump and carries it back before landing (jump peek)',()=>{
  const before=flight(ARSENAL_SIMULATION_RULES,{forward:-1}),after=flight(AIR_CONTROL_SIMULATION_RULES,{forward:-1});
  expect(before.landed&&after.landed).toBe(true);
  const stop=(f:Flight)=>f.path.find(p=>p.vz>=0)?.t??Infinity;
  // Old: half-strength braking cannot even stop 5.4 m/s within the 0.68 s flight.
  expect(stop(before)).toBe(Infinity);
  // New: the motion stops within 0.15 s and is moving back at landing.
  expect(stop(after)).toBeLessThan(.15);
  const land=after.path.at(-1)!,furthest=Math.min(...after.path.map(p=>p.z));
  expect(land.vz).toBeGreaterThan(3);
  expect(land.z-furthest).toBeGreaterThan(1);
  console.info(JSON.stringify({benchmark:'air-control-reverse',stopSeconds:stop(after),landingBackSpeed:land.vz,backTravel:land.z-furthest}));
 });

 it('a side key turns the motion without losing speed',()=>{
  const before=flight(ARSENAL_SIMULATION_RULES,{strafe:1}),after=flight(AIR_CONTROL_SIMULATION_RULES,{strafe:1});
  const run=VALORANT_PHYSICS.maxSpeed,minSpeed=Math.min(...after.path.map(p=>Math.hypot(p.vx,p.vz)));
  expect(heading(after.path.at(-1)!)).toBeGreaterThan(85);
  expect(minSpeed).toBeGreaterThan(.9*run);
  // Half of the turn happens in the first ~0.1 s, as Unreal's falling friction gives.
  const half=(f:Flight)=>f.path.find(p=>heading(p)>=45)?.t??Infinity;
  expect(half(after)).toBeLessThan(.12);
  expect(half(after)).toBeLessThan(half(before)-.05);
  console.info(JSON.stringify({benchmark:'air-control-turn',landingHeading:heading(after.path.at(-1)!),halfTurnSeconds:half(after),previousHalfTurnSeconds:half(before),minSpeed}));
 });

 it('keeps momentum unchanged with no key held',()=>{
  const f=flight(AIR_CONTROL_SIMULATION_RULES,{});
  for(const p of f.path){expect(p.vx).toBe(0);expect(p.vz).toBe(f.path[0].vz);}
 });

 it('never exceeds the takeoff and bunny-hop caps under arbitrary air input',()=>{
  const m=new Movement(undefined,[]);let tick=0,seed=7,peak=0;
  const rand=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};
  for(let n=0;n<3000;n++){
   const input={...emptyInput(),forward:Math.round(rand()*2-1),strafe:Math.round(rand()*2-1),jump:n%70===0,jumpPresses:n%70===0?1:0};
   m.step(input,rand()*6.28,dt,++tick*dt);peak=Math.max(peak,m.speed);
  }
  expect(peak).toBeLessThanOrEqual(VALORANT_PHYSICS.maxSpeed*VALORANT_BUNNY_HOP.runningSpeedCap+1e-9);
 });

 it('gives the same air turn at 120 Hz and 240 Hz (exponential, not per-tick)',()=>{
  const run=(hz:number)=>{const v=new Vector3(0,0,-5.4),out=new Vector3(),w=wishMovement(0,1,0,5.4,1);
   for(let i=0;i<hz*.3;i++)steerUnrealAir(v,w,VALORANT_PHYSICS,1/hz,out,null);return v;};
  const a=run(120),b=run(240);
  expect(Math.hypot(a.x-b.x,a.z-b.z)).toBeLessThan(.06);
  expect(VALORANT_AIR_CONTROL.lateralFriction).toBe(8);
 });

 it('is deterministic',()=>{
  const a=flight(AIR_CONTROL_SIMULATION_RULES,{forward:1,strafe:-1},.4),b=flight(AIR_CONTROL_SIMULATION_RULES,{forward:1,strafe:-1},.4);
  expect(a.path).toEqual(b.path);
 });
});

import {describe,expect,it} from 'vitest';
import {createScenario,scenarioRoute,SCENARIO_ROUTES} from '../training/scenarios/templates';
import {compileScenario} from '../training/scenarios/compile';
import {validateScenario} from '../training/scenarios/validation';
import {COMPLEX_LEVEL,PEEK_ZONES} from '../engine/tactical/complex';
import {visibleBetween} from '../engine/tactical/levels';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import type {Vec3} from '../engine/types';

// 13.13 (C42): tactical routes used three of the research lab's eight bays (B, F, G). Bay D's 1.35 m pier hides a
// crouched player to its end but not a standing one, and bay H's floor and raised defenders cover the same ground.
// Both get a route; H is the first route that starts under the crossfire rule. Routes face into their bay.
// C43: bay E's 1.95 m box shades a lane from its operator; standing there hides the player, a jump's apex (eye 2.8 m,
// VALORANT jump 1.16 m) shows the operator over the box. The jump-scout route walks the lane and swings out last.
function firstSeen(route:Vec3[],bots:Vec3[],eye:number){
 let n=0;
 for(let i=0;i<route.length-1;i++){const a=route[i],b=route[i+1],k=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.1));
  for(let j=0;j<k;j++){const t=j/k,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t+eye,z:a.z+(b.z-a.z)*t};n++;
   if(bots.some(q=>visibleBetween(COMPLEX_LEVEL.obstacles,p,{x:q.x,y:q.y+1.68,z:q.z})))return n;}}
 return Infinity;
}
describe('C42 research-lab bay routes',()=>{
 it('bay D: standing is seen from the doorway, crouched only at the end of the low pier',()=>{
  const route=scenarioRoute('crouch-cover'),bots=route.primaryBots.map(b=>b.position);
  expect(route.primaryBots.map(b=>b.id)).toEqual(['D-1']);
  const standing=firstSeen(route.route,bots,1.64),crouched=firstSeen(route.route,bots,1.12);
  expect(standing).toBeLessThan(20);expect(crouched).toBeGreaterThan(150);expect(crouched).toBeLessThan(Infinity);
  const plan=compileScenario(validateScenario(createScenario('crouch-cover')));
  expect(plan.geometry.spawnThreats).toEqual([]);expect(plan.geometry.revealed).toEqual(['D-1']);
 });
 it('bay H: floor and raised defenders under the crossfire rule',()=>{
  const definition=validateScenario(createScenario('crossfire-bay')),plan=compileScenario(definition);
  expect(definition.rules.exposurePolicy).toBe('crossfire');
  expect(definition.bots.map(b=>b.position.y).sort()).toEqual([0,1.2]);
  expect(plan.geometry.spawnThreats).toEqual([]);expect(plan.geometry.maxSimultaneousThreats).toBe(2);
  expect(plan.geometry.revealed).toHaveLength(2);
  const sequential=createScenario('crossfire-bay');sequential.rules.exposurePolicy='sequential';
  expect(()=>validateScenario(sequential)).toThrow(/동시에/);
 });
 it('research routes face into their bay and the earlier routes keep their rules',()=>{
  // C49: the rear flank starts in the rear corridor and has its own test (rear-flank-route-1306).
  for(const route of SCENARIO_ROUTES.filter(r=>r.template==='complex'&&!r.watch)){
   const zone=PEEK_ZONES.find(z=>z.route.length&&z.entry.x===route.spawn.x&&z.entry.z===route.spawn.z)!;
   const forward={x:-Math.sin(route.yaw),z:-Math.cos(route.yaw)};
   expect(forward.z*Math.sign(zone.center.z-zone.entry.z),route.id).toBeGreaterThan(.99);
  }
  for(const id of ['long-lane','sequential','sniper-jamb','ramp-approach','tiered-rooms'] as const)expect(createScenario(id).rules.exposurePolicy).toBe('sequential');
  expect(scenarioRoute('sniper-jamb').yaw).toBe(0);expect(scenarioRoute('ramp-approach').yaw).toBe(Math.PI);
 });
 it('both new routes start a session with their own defenders',()=>{
  for(const id of ['crouch-cover','crossfire-bay','jump-scout'] as const){const definition=createScenario(id);
   const sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:definition});
   expect(sim.targets.filter(t=>t.enabled&&t.active).length,id).toBe(definition.bots.length);}
 },30000);
 it('bay E: the lane behind the box hides a standing player and shows the operator at a jump\'s top',()=>{
  const route=scenarioRoute('jump-scout'),bots=route.primaryBots.map(b=>b.position);
  expect(route.primaryBots.map(b=>b.id)).toEqual(['E-1']);
  const lane=route.route.slice(0,-1),end=lane.at(-1)!,head={x:bots[0].x,y:1.68,z:bots[0].z};
  expect(firstSeen(lane,bots,1.64)).toBe(Infinity);
  expect(visibleBetween(COMPLEX_LEVEL.obstacles,{x:end.x,y:1.64,z:end.z},head)).toBe(false);
  expect(visibleBetween(COMPLEX_LEVEL.obstacles,{x:end.x,y:1.64+6.902**2/(2*20.45),z:end.z},head)).toBe(true);
  const plan=compileScenario(validateScenario(createScenario('jump-scout')));
  expect(plan.geometry.spawnThreats).toEqual([]);expect(plan.geometry.revealed).toEqual(['E-1']);
  expect(plan.geometry.newlyExposed[0].index).toBeGreaterThan(plan.geometry.routeSamples*.9);
 });
});

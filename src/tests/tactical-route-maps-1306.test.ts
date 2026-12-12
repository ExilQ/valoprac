import {describe,expect,it} from 'vitest';
import {LEVEL_IDS} from '../engine/tactical/levels';
import {createScenario,SCENARIO_ROUTES} from '../training/scenarios/templates';
import {compileScenario} from '../training/scenarios/compile';
import {validateScenario} from '../training/scenarios/validation';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {defenderAngleCount} from '../ui/GameplayDiagnostics';

// 13.06 (C9): tactical routes covered four of the six focused maps. The vertical crossing (mid)
// and the split-level site (multi) each get a route that clears a floor-level defender and then
// a raised one, so the player re-sets head height between two separate rooms. The in-game angle
// summary counted every angle of the map (3) on a route with one or two defenders.
describe('Tactical routes on every focused map',()=>{
 it('every focused tactical map has at least one route',()=>{
  const covered=new Set(SCENARIO_ROUTES.map(route=>route.template));
  expect(LEVEL_IDS.filter(id=>!covered.has(id))).toEqual([]);
 });
 for(const [id,map,height] of [['split-level','mid',2.4],['tiered-rooms','multi',1.2]] as const)it(`${id}: floor-level defender first, then the ${height} m one`,()=>{
  const definition=validateScenario(createScenario(id)),plan=compileScenario(definition);
  expect(definition.template).toBe(map);
  expect(definition.bots.map(bot=>bot.position.y)).toEqual([0,height]);
  const geometry=plan.geometry;
  expect(geometry.spawnThreats).toEqual([]);
  expect(geometry.maxSimultaneousThreats).toBe(1);
  expect(geometry.revealed).toEqual(definition.bots.map(bot=>bot.id));
  const first=geometry.newlyExposed.find(step=>step.bots.includes(definition.bots[0].id))!;
  const second=geometry.newlyExposed.find(step=>step.bots.includes(definition.bots[1].id))!;
  expect(first.index).toBeLessThan(second.index);
  expect(plan.route.at(-1)!.y).toBeCloseTo(height,6);
 });
 it('the angle summary counts a route\'s own defenders',()=>{
  for(const route of SCENARIO_ROUTES){
   const definition=createScenario(route.id),sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:definition});
   expect(defenderAngleCount(sim),route.id).toBe(definition.bots.length);
  }
  const free=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'mid'});
  expect(defenderAngleCount(free)).toBe(3);
 },60000);
});

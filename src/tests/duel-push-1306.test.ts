import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {visibleBetween} from '../engine/tactical/levels';
import {ARSENAL_SIMULATION_RULES,CURRENT_SIMULATION_RULES,STANCE_SIMULATION_RULES} from '../engine/simulation/rules';
import type {SimulationRulesId} from '../engine/simulation/rules';
import {simulationChecksum} from '../engine/replay/integrity';
import {CLEARING_FIELD_GEOMETRY,FIELD_CHARACTER_GEOMETRY,FIELD_GEOMETRY_VERSIONS,usesClearingPeek,usesClearingPush,
 type CharacterGeometryVersion} from '../engine/targets/characterProfile';

// 13.10 (field-agent-10 since the merge with the crouch stance, field-agent-9). A silent player who stood 1.6-2 m right of the spawn line was behind
// their own starting wall: no point of the bot's peek, however wide, could see them, and both
// arenas ran 120 s without a round. A bot whose third fruitless peek in a row found no one now
// moves its hold one cell forward after each further fruitless peek (up to 15.4 m), walking the
// open lane where the peek ended and stepping back behind cover at the new depth.
type Run={rounds:number;gap:number;checksum:string};
function duel(map:string,skill:string,geometry:CharacterGeometryVersion,offset:number,seconds:number,
 // Older bodies with the bots of their time: footwork-v20 moves its own way.
 rules:SimulationRulesId=geometry===FIELD_CHARACTER_GEOMETRY?CURRENT_SIMULATION_RULES:STANCE_SIMULATION_RULES):Run{
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map,botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true,defenderSkill:skill});
 const sim=new Simulation('free','rifleA',settings,{},rules,geometry);sim.running=true;
 const spawn=sim.level!.spawn,head=new Vector3();let seenAt=-1;
 // The player stands `offset` m beside the spawn line, reacts 0.3 s after the bot's head appears and fires.
 for(let i=0;i<120*seconds;i++){const m=sim.movement,input=emptyInput(),dx=spawn.x+offset-m.position.x,t=sim.targets[0];
  if(Math.abs(dx)>.1)input.strafe=dx>0?1:-1;
  if(t?.active){t.headPosition(head);const eye=new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z),seen=visibleBetween(sim.obstacles,eye,head);
   if(!seen)seenAt=-1;else if(seenAt<0)seenAt=sim.time;
   if(seen&&sim.time-seenAt>=.3){const d=head.clone().sub(eye);sim.yaw=Math.atan2(-d.x,-d.z);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));
    if(Math.abs(dx)<.3&&i%10===0)input.fire=true;}}
  sim.step(1/120,input);}
 const rounds=sim.snapshot().duel!.rounds;let last=0,gap=0;
 for(const r of rounds){gap=Math.max(gap,r.end-last);last=r.end;}
 return{rounds:rounds.length,gap:Math.max(gap,sim.time-last),checksum:simulationChecksum(sim)};
}
describe('duel bots push forward when no peek can find a silent player (field-agent-10)',()=>{
 it('is the current version; field-agent-8 replays keep the hold where it started',()=>{
  expect(FIELD_CHARACTER_GEOMETRY).toBe('field-agent-10');expect(FIELD_GEOMETRY_VERSIONS).toContain(CLEARING_FIELD_GEOMETRY);
  expect(usesClearingPush(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesClearingPush(CLEARING_FIELD_GEOMETRY)).toBe(false);
  expect(usesClearingPeek(FIELD_CHARACTER_GEOMETRY)).toBe(true);
 });
 it('a player behind their own wall is reached',()=>{
  for(const [map,skill] of [['duel','expert'],['duel-close','beginner']] as const){
   const old=duel(map,skill,CLEARING_FIELD_GEOMETRY,2,90),now=duel(map,skill,FIELD_CHARACTER_GEOMETRY,2,90);
   expect(old.rounds,map).toBe(0);expect(now.rounds,map).toBeGreaterThanOrEqual(1);expect(now.gap,map).toBeLessThan(65);
  }
 },120000);
 it('a player found by the wider peek meets the bot at least as often',()=>{
  for(const [map,skill] of [['duel','expert'],['duel-close','beginner']] as const){
   const old=duel(map,skill,CLEARING_FIELD_GEOMETRY,1.2,90),now=duel(map,skill,FIELD_CHARACTER_GEOMETRY,1.2,90);
   expect(now.rounds,map).toBeGreaterThanOrEqual(old.rounds);
  }
 },120000);
 it('a player on the held angle sees the same rounds',()=>{
  const old=duel('duel','expert',CLEARING_FIELD_GEOMETRY,-2,40),now=duel('duel','expert',FIELD_CHARACTER_GEOMETRY,-2,40,STANCE_SIMULATION_RULES);
  expect(now.rounds).toBe(old.rounds);expect(now.rounds).toBeGreaterThanOrEqual(8);
 },60000);
 it('field-agent-8 duel state and checksum are unchanged',()=>{
  // Pinned under arsenal-v14 (the checksum records the rules label; air-control-v15 changes only air movement).
  expect(duel('duel','expert',CLEARING_FIELD_GEOMETRY,1.2,45,ARSENAL_SIMULATION_RULES).checksum).toBe(PINNED_FIELD_AGENT_8);
 },60000);
});
// Taken on the code before field-agent-9 (45 s in the original arena, 1.2 m right of the spawn line).
const PINNED_FIELD_AGENT_8='b2a1e0385af043fe';

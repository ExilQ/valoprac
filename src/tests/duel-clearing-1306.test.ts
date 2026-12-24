import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {visibleBetween} from '../engine/tactical/levels';
import {ARSENAL_SIMULATION_RULES,STANCE_SIMULATION_RULES} from '../engine/simulation/rules';
import {simulationChecksum} from '../engine/replay/integrity';
import {CLEARING_FIELD_GEOMETRY,FIELD_CHARACTER_GEOMETRY,FIELD_GEOMETRY_VERSIONS,LINE_HOLD_FIELD_GEOMETRY,usesClearingPeek,usesLineHold,
 type CharacterGeometryVersion} from '../engine/targets/characterProfile';

// 13.09 (field-agent-8). A duel bot only ever peeked its own held angle. A player who stood a
// little to one side of the spawn line was never found: after the first two rounds the bot
// peeked the same empty angle for the rest of the run (76-85 s without a round in 90 s). Each
// full peek that finds no one now reaches 0.8 m further (up to 4 m more), and a bot that finds
// the player on that far line fights round it instead of round its old angle.
type Run={rounds:number;gap:number};
function duel(map:string,skill:string,geometry:CharacterGeometryVersion,offset:number,seconds=90):Run{
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map,botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true,defenderSkill:skill});
 // The last rules before footwork-v20, whose bots move their own way.
 const sim=new Simulation('free','rifleA',settings,{},STANCE_SIMULATION_RULES,geometry);sim.running=true;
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
 return{rounds:rounds.length,gap:Math.max(gap,sim.time-last)};
}
const CASES=[['duel','expert'],['duel-close','beginner']] as const;
describe('duel bots clear the side a silent player stands on (field-agent-8)',()=>{
 it('is versioned; field-agent-7 replays keep the single-angle peek',()=>{
  expect(CLEARING_FIELD_GEOMETRY).toBe('field-agent-8');expect(FIELD_GEOMETRY_VERSIONS).toContain(LINE_HOLD_FIELD_GEOMETRY);
  expect(usesClearingPeek(CLEARING_FIELD_GEOMETRY)&&usesClearingPeek(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesClearingPeek(LINE_HOLD_FIELD_GEOMETRY)).toBe(false);
  expect(usesLineHold(CLEARING_FIELD_GEOMETRY)&&usesLineHold(FIELD_CHARACTER_GEOMETRY)).toBe(true);
 });
 it('a player off the held angle is found again and again',()=>{
  for(const [map,skill] of CASES)for(const offset of [0,.6]){
   const old=duel(map,skill,LINE_HOLD_FIELD_GEOMETRY,offset),now=duel(map,skill,CLEARING_FIELD_GEOMETRY,offset),k=`${map} ${skill} ${offset}`;
   expect(old.rounds,k).toBeLessThanOrEqual(2);expect(old.gap,k).toBeGreaterThan(70);
   expect(now.rounds,k).toBeGreaterThanOrEqual(4);expect(now.gap,k).toBeLessThan(60);
  }
 },120000);
 it('a player on the held angle meets the bot as often as before',()=>{
  for(const [map,skill] of CASES){
   const old=duel(map,skill,LINE_HOLD_FIELD_GEOMETRY,-1.6),now=duel(map,skill,CLEARING_FIELD_GEOMETRY,-1.6);
   expect(now.rounds,`${map} ${skill}`).toBeGreaterThanOrEqual(old.rounds-2);expect(now.gap,`${map} ${skill}`).toBeLessThan(20);
  }
 },120000);
 it('field-agent-7 duel state and checksum are unchanged',()=>{
  const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel',botMovement:'closeRush',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
  // Pinned under arsenal-v14: the checksum records the rules label (air-control-v15 changes only air movement).
  const sim=new Simulation('free','rifleA',settings,{},ARSENAL_SIMULATION_RULES,LINE_HOLD_FIELD_GEOMETRY);sim.running=true;
  for(let i=0;i<120*15;i++)sim.step(1/120,emptyInput());
  expect(simulationChecksum(sim)).toBe(PINNED_FIELD_AGENT_7);
 });
});
// Taken on the code before field-agent-8 (15 s in the original arena, close-rush style).
const PINNED_FIELD_AGENT_7='7931cb03bf2bccd1';

import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {visibleBetween} from '../engine/tactical/levels';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {FIELD_CHARACTER_GEOMETRY,FRESH_SPOTS_FIELD_GEOMETRY,type CharacterGeometryVersion} from '../engine/targets/characterProfile';
import {CLEAR_PUSH_FROM,type BotMovementController} from '../engine/tactical/botMovementStyles';

// 13.13 (C40). A silent player 2 m right of the spawn, behind their own wall, waited ~48 s for each round in the
// 18 m duel arena: every new life widened its peeks from scratch (~24 s) before pushing, and in the second life the
// push walk ran into the same wall at 5.9 m on every cycle, so a 90 s duel had one round. From field-agent-11 a bot
// that pushed last round starts at full peek width, and a push walk that hits a wall hides where it stopped.
function duel(map:string,offset:number,seconds:number,version:CharacterGeometryVersion){
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map,botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true,defenderSkill:'expert'});
 const sim=new Simulation('free','rifleA',settings,{},CURRENT_SIMULATION_RULES,version);sim.running=true;
 const spawn=sim.level!.spawn,head=new Vector3(),widths:number[]=[];let seenAt=-1,life:unknown=null;
 for(let i=0;i<120*seconds;i++){const m=sim.movement,input=emptyInput(),dx=spawn.x+offset-m.position.x,t=sim.targets[0];
  if(Math.abs(dx)>.1)input.strafe=dx>0?1:-1;
  if(t?.active){t.headPosition(head);const eye=new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z),seen=visibleBetween(sim.obstacles,eye,head);
   if(!seen)seenAt=-1;else if(seenAt<0)seenAt=sim.time;
   if(seen&&sim.time-seenAt>=.3){const d=head.clone().sub(eye);sim.yaw=Math.atan2(-d.x,-d.z);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));
    if(Math.abs(dx)<.3&&i%10===0)input.fire=true;}}
  sim.step(1/120,input);
  // The peek width each life's movement controller starts with.
  const memory=sim.defenders!.memories[0],style=memory?.style as BotMovementController|null|undefined;
  if(memory!==life&&style){life=memory;widths.push(style.clearing);}}
 return{ends:sim.snapshot().duel!.rounds.map(r=>r.end),widths};
}
describe('a duel bot remembers that it had to push',()=>{
 it('the 18 m arena: the next round starts at full peek width and comes about 24 s later',()=>{
  const {ends,widths}=duel('duel',2,80,FIELD_CHARACTER_GEOMETRY);
  expect(ends.length,ends.join()).toBeGreaterThanOrEqual(2);
  expect(ends[0]).toBeLessThan(46);
  expect(ends[1]-ends[0]).toBeLessThan(30);
  expect(widths.slice(0,2)).toEqual([0,CLEAR_PUSH_FROM]);
 },60000);
 it('the close arena gets more rounds',()=>{expect(duel('duel-close',2,90,FIELD_CHARACTER_GEOMETRY).ends.length).toBeGreaterThanOrEqual(5);},60000);
 it('field-agent-10 replays keep the old pace',()=>{
  const {ends,widths}=duel('duel',2,80,FRESH_SPOTS_FIELD_GEOMETRY);
  expect(ends.length).toBe(1);expect(ends[0]).toBeGreaterThan(48);expect(widths.slice(0,2)).toEqual([0,0]);
 },60000);
});

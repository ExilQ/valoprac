import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {visibleBetween} from '../engine/tactical/levels';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {FIELD_CHARACTER_GEOMETRY} from '../engine/targets/characterProfile';
import {PUSH_WAIT,UNAWARE_WAIT} from '../engine/tactical/botMovementStyles';

// 13.10 (C28). A pushing field-agent-9 bot still hid UNAWARE_WAIT (x2.5) between peeks at each new
// cell, so a silent player behind their own wall waited 60 s (18 m arena) or 42 s (close arena) for
// the first round. While pushing, the hide now uses PUSH_WAIT: 48-49 s and 34-35 s.
function duel(map:string,skill:string,offset:number,seconds:number){
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map,botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true,defenderSkill:skill});
 const sim=new Simulation('free','rifleA',settings,{},CURRENT_SIMULATION_RULES,FIELD_CHARACTER_GEOMETRY);sim.running=true;
 const spawn=sim.level!.spawn,head=new Vector3();let seenAt=-1;
 for(let i=0;i<120*seconds;i++){const m=sim.movement,input=emptyInput(),dx=spawn.x+offset-m.position.x,t=sim.targets[0];
  if(Math.abs(dx)>.1)input.strafe=dx>0?1:-1;
  if(t?.active){t.headPosition(head);const eye=new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z),seen=visibleBetween(sim.obstacles,eye,head);
   if(!seen)seenAt=-1;else if(seenAt<0)seenAt=sim.time;
   if(seen&&sim.time-seenAt>=.3){const d=head.clone().sub(eye);sim.yaw=Math.atan2(-d.x,-d.z);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));
    if(Math.abs(dx)<.3&&i%10===0)input.fire=true;}}
  sim.step(1/120,input);}
 const rounds=sim.snapshot().duel!.rounds;return{rounds:rounds.length,first:rounds.length?rounds[0].end:Infinity};
}
describe('a pushing duel bot does not idle behind each new cell',()=>{
 it('the push hide is shorter than the unaware hide',()=>{expect(PUSH_WAIT).toBeLessThan(UNAWARE_WAIT/2);});
 it('reaches a player behind their own wall sooner',()=>{
  const wide=duel('duel','expert',2,70),close=duel('duel-close','beginner',2,50);
  expect(wide.rounds).toBeGreaterThanOrEqual(1);expect(wide.first).toBeLessThan(55);
  expect(close.rounds).toBeGreaterThanOrEqual(1);expect(close.first).toBeLessThan(39);
 },120000);
});

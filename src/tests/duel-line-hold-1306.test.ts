import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {visibleBetween} from '../engine/tactical/levels';
import {ARSENAL_SIMULATION_RULES,CURRENT_SIMULATION_RULES,STANCE_SIMULATION_RULES} from '../engine/simulation/rules';
import {simulationChecksum} from '../engine/replay/integrity';
import {BOT_MOVEMENT_STYLES,BotMovementController} from '../engine/tactical/botMovementStyles';
import {SeededRandom} from '../engine/simulation/random';
import {FIELD_CHARACTER_GEOMETRY,FIELD_GEOMETRY_VERSIONS,LINE_HOLD_FIELD_GEOMETRY,WEAPON_HOLD_FIELD_GEOMETRY,usesLineHold,usesWeaponHold,
 type CharacterGeometryVersion} from '../engine/targets/characterProfile';

// 13.09 (field-agent-7). A duel bot that saw the player crossed the sight line again and again at
// 1.7-3.9 m/s without stopping on it; against a player holding a narrow angle no round ended in
// a minute (close room at every skill, the original arena at expert). It now brakes to a stop on
// the line where it last saw the player (once per sighting) and holds long enough to fire.
type Run={rounds:number;wins:number;contacts:number};
function duel(map:string,skill:string,geometry:CharacterGeometryVersion,seconds=45,offset=-1.6):Run{
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map,botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true,defenderSkill:skill});
 // Older bodies with the bots of their time: footwork-v20 moves its own way.
 const rules=geometry===FIELD_CHARACTER_GEOMETRY?CURRENT_SIMULATION_RULES:STANCE_SIMULATION_RULES,sim=new Simulation('free','rifleA',settings,{},rules,geometry);sim.running=true;
 const spawn=sim.level!.spawn,head=new Vector3();let seenAt=-1;
 // The player holds an angle off to one side: it reacts 0.3 s after the bot's head appears and fires.
 for(let i=0;i<120*seconds;i++){const m=sim.movement,input=emptyInput(),dx=spawn.x+offset-m.position.x,t=sim.targets[0];
  if(Math.abs(dx)>.1)input.strafe=dx>0?1:-1;
  if(t?.active){t.headPosition(head);const eye=new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z),seen=visibleBetween(sim.obstacles,eye,head);
   if(!seen)seenAt=-1;else if(seenAt<0)seenAt=sim.time;
   if(seen&&sim.time-seenAt>=.3){const d=head.clone().sub(eye);sim.yaw=Math.atan2(-d.x,-d.z);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));
    if(Math.abs(dx)<.3&&i%10===0)input.fire=true;}}
  sim.step(1/120,input);}
 const r=sim.snapshot().duel!;return{rounds:r.rounds.length,wins:r.rounds.filter(x=>x.result==='win').length,contacts:r.contacts.length};
}
describe('duel bots stop on the line where they saw the player (field-agent-7)',()=>{
 it('field-agent-7 and later hold the line; earlier bodies keep their behaviour',()=>{
  expect(LINE_HOLD_FIELD_GEOMETRY).toBe('field-agent-7');expect(FIELD_GEOMETRY_VERSIONS).toContain(WEAPON_HOLD_FIELD_GEOMETRY);
  expect(usesLineHold(LINE_HOLD_FIELD_GEOMETRY)&&usesLineHold(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesLineHold(WEAPON_HOLD_FIELD_GEOMETRY)).toBe(false);
  expect(usesWeaponHold(FIELD_CHARACTER_GEOMETRY)&&usesWeaponHold(WEAPON_HOLD_FIELD_GEOMETRY)).toBe(true);
 });
 it('rounds resolve against a narrow held angle in both arenas at every skill',()=>{
  for(const map of ['duel','duel-close'])for(const skill of ['beginner','expert']){
   const r=duel(map,skill,FIELD_CHARACTER_GEOMETRY);
   expect(r.rounds,`${map} ${skill}`).toBeGreaterThanOrEqual(8);
   // Both sides win rounds at expert: the bot fights instead of only crossing.
   if(skill==='expert')expect(r.rounds-r.wins,`${map} ${skill} bot wins`).toBeGreaterThan(0);
  }
 },120000);
 it('field-agent-6 replays keep the old crossing (no round in the close room)',()=>{
  const r=duel('duel-close','expert',WEAPON_HOLD_FIELD_GEOMETRY);
  expect(r.contacts).toBeGreaterThan(10);expect(r.rounds).toBe(0);
 },60000);
 it('field-agent-6 duel state and checksum are unchanged',()=>{
  const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-close',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
  // Pinned under arsenal-v14: the checksum records the rules label (air-control-v15 changes only air movement).
  const sim=new Simulation('free','rifleA',settings,{},ARSENAL_SIMULATION_RULES,WEAPON_HOLD_FIELD_GEOMETRY);sim.running=true;
  for(let i=0;i<120*12;i++){const input=emptyInput();input.strafe=i%240<120?-1:1;sim.step(1/120,input);}
  expect(simulationChecksum(sim)).toBe(PINNED_FIELD_AGENT_6);
 });
 it('a full peek reaches past the held angle from cover two metres away',()=>{
  // Cover two metres to one side; the held angle is the anchor (lateral 0), facing +z.
  const reach=(lineHold:boolean)=>{
   const c=new BotMovementController(BOT_MOVEMENT_STYLES.jiggleCrouch,lineHold),rng=new SeededRandom(7);
   const v=(x=0,y=0,z=0)=>({x,y,z,set(a:number,b:number,d:number){this.x=a;this.y=b;this.z=d;}});
   const body={position:v(),velocity:v(),crouch:0,anchor:{x:0,y:0,z:0}};let outward=-Infinity;
   const world={ground:()=>0,standing:()=>true,clear:(a:{x:number})=>Math.abs(a.x)<1.99};
   for(let i=0;i<120*20;i++){c.step(body,{time:i/120,dt:1/120,runSpeed:5.4,rng,face:{x:0,y:0,z:1},known:null,seen:false,wantsShot:false},world);
    outward=Math.max(outward,-c.coverSide*-body.position.x);}
   return outward;};
  expect(reach(false)).toBeLessThan(0);expect(reach(true)).toBeGreaterThan(.25);
 });
});
// Taken on the code before field-agent-7 (12 s of strafing in the close room, random styles).
const PINNED_FIELD_AGENT_6='2435a3e087d6fef4';

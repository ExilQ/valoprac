import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {COMBAT_REFERENCE,tagBody,tagPace,tagSlow} from '../config/combat';
import {emptyInput,type GunId,type InputState,type Settings} from '../engine/types';
import {CURRENT_SIMULATION_RULES,GAMEPLAY_SIMULATION_RULES,GUNPLAY_SIMULATION_RULES,type SimulationRulesId} from '../engine/simulation/rules';
import {replayCompatibility,simulationChecksum} from '../engine/replay/integrity';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';

// 13.27 (combat-v18). Before it a hit never slowed anyone, standing and moving shots filled their cones the same way,
// and the Classic's alternate fire used the primary fire's movement penalties.
const DT=1/120;
const range=(weapon:GunId,rules?:SimulationRulesId)=>{const s=new Simulation('free',weapon,{...structuredClone(DEFAULT_SETTINGS),analysisWall:true},{},rules);s.running=true;run(s,2);return s;};
function run(s:Simulation,seconds:number,input:Partial<InputState>={}){for(let i=0;i<Math.round(seconds/DT);i++)s.step(DT,{...emptyInput(),...input});}
/** A fight with a moving bot, aimed at its body. */
function fight(map:string,weapon:GunId,rules?:SimulationRulesId,seconds=20,record=false,extra:Partial<Settings>={}){
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map,seed:77,botMovement:'random',targetCount:map==='range'?4:1,behavior:'long',eliminationRule:'damage',
  exposureEnabled:true,...extra});
 const s=new Simulation('free',weapon,settings,{},rules);s.running=true;const head=new Vector3(),recorder=record?new ReplayRecorder(s):null;let tagged=0,botTagged=0;
 for(let i=0;i<120*seconds;i++){const m=s.movement,t=s.targets[0];
  if(!record&&t.active){t.headPosition(head);const x=head.x-m.position.x,y=head.y-.4-m.position.y-m.eyeHeight,z=head.z-m.position.z;s.yaw=Math.atan2(-x,-z);s.pitch=Math.atan2(y,Math.hypot(x,z));}
  s.step(DT,{...emptyInput(),strafe:Math.floor(i/90)%3===0?1:-1,walk:i%700>500,fire:i%60<20,firePresses:i%60===0?1:0});
  if(s.playerTag)tagged++;if(s.targets.some(b=>b.tag))botTagged++;}
 return {s,tagged,botTagged,recorder};}

describe('combat-v18 slow of a hit',()=>{
 it('takes 72.5 % of the speed at once and gives it back on a smooth curve in half a second',()=>{
  const tag=tagBody(undefined,10,tagSlow(false,30));
  expect(tagPace(undefined,10)).toBe(1);expect(tagPace(tag,10)).toBeCloseTo(.275,9);expect(tagPace(tag,10.25)).toBeCloseTo(.6375,9);expect(tagPace(tag,10.5)).toBe(1);expect(tagPace(tag,99)).toBe(1);
  let last=0;for(let t=10;t<=10.5;t+=.01){const pace=tagPace(tag,t);expect(pace).toBeGreaterThanOrEqual(last);last=pace;}
 });
 it('slows by 30 % for shotguns past 10 m, and a weak hit never shortens a strong one',()=>{
  expect(tagSlow(true,9)).toBe(.725);expect(tagSlow(true,11)).toBe(.3);expect(tagSlow(false,40)).toBe(.725);
  const strong=tagBody(undefined,0,.725);expect(tagBody(strong,.05,.3)).toBe(strong);expect(tagBody(strong,.4,.3)).toEqual({at:.4,slow:.3});expect(tagBody(strong,.1,.725).at).toBe(.1);
 });
 it('slows a running player into walking accuracy, then lets the run come back',()=>{
  const s=range('rifleA');run(s,1,{forward:1});const full=s.movement.speed;expect(full).toBeGreaterThan(5.3);
  s.playerTag=tagBody(undefined,s.time,.725);let least=full,at=0;const start=s.time;
  for(let i=0;i<90;i++){run(s,DT,{forward:1});if(s.movement.speed<least){least=s.movement.speed;at=s.time-start;}}
  // Never at rest: between the 27.5 % deadzone and the 61 % where running accuracy starts (Riot, 9.10 notes).
  expect(least/full).toBeGreaterThan(.275);expect(least/full).toBeLessThan(.61);expect(at).toBeLessThan(.2);expect(s.movement.speed/full).toBeGreaterThan(.99);
 });
 it('is caused by real hits, on the player and on the bots, under the new rules only',()=>{
  const now=fight('duel-close','rifleB');expect(now.tagged).toBeGreaterThan(0);expect(now.botTagged).toBeGreaterThan(0);
  const before=fight('duel-close','rifleB',GUNPLAY_SIMULATION_RULES);expect(before.tagged+before.botTagged).toBe(0);
 },60000);
 it('leaves players and bots alone with Counter-Strike movement',()=>{
  const {s,botTagged}=fight('duel-close','rifleB',undefined,20,false,{movementPhysics:'counterStrike'});
  expect(s.shots.some(x=>(x.damage??0)>0)).toBe(true);expect(botTagged).toBe(0);expect(s.movement.speedModifier).toBe(1);
 },60000);
 it('slows a strafing range target that was hit',()=>{
  const speeds=(hit:boolean)=>{const s=range('rifleA');s.configure({analysisWall:false,behavior:'long',targetCount:1});const t=s.targets[0];
   for(let i=0;i<600&&Math.abs(t.velocity.x)<5;i++)run(s,DT);if(hit)t.tag=tagBody(undefined,s.time,.725);let least=9;
   for(let i=0;i<20;i++){run(s,DT);least=Math.min(least,Math.abs(t.velocity.x));}return least;};
  expect(speeds(true)).toBeLessThan(speeds(false)*.7);
 });
});
describe('combat-v18 spread',()=>{
 /** Share of shots inside half the cone's radius: a quarter when they fill the cone evenly. */
 const inner=(weapon:GunId,moving:boolean,rules?:SimulationRulesId)=>{const s=range(weapon,rules),w=s.weapon,ref={first:.25,max:1,crouch:.85,penalties:{crouch:.8,walk:3,run:6,air:10}};
  const m={speed:moving?5.4:0,crouch:0,grounded:true,accuracyLimit:5.4*.275} as unknown as Parameters<typeof w.calculateReferenceSpread>[0];let near=0;
  for(let i=0;i<20000;i++){const p=w.calculateReferenceSpread(m,false,false,ref,false);expect(p.total).toBeCloseTo(moving?6.25:.25,9);if(Math.hypot(p.x,p.y)<p.total/2)near++;}
  return near/20000;};
 it('scatters moving shots evenly and gathers standing shots at the centre',()=>{
  expect(inner('rifleA',true)).toBeCloseTo(.25,1);expect(inner('rifleA',false)).toBeCloseTo(.5,1);
  expect(inner('rifleA',false,GUNPLAY_SIMULATION_RULES)).toBeCloseTo(.25,1);
  // Pellets keep their even pattern.
  expect(inner('judge',false)).toBeCloseTo(.25,1);
 });
 it('uses the published penalties of the Classic alternate fire',()=>{
  const movement=(rules?:SimulationRulesId)=>{const s=range('classic',rules);run(s,1,{forward:1});run(s,DT,{forward:1,scopePresses:1,scopeHeld:true});return s.shots.at(-1)!.spread.movement;};
  expect(movement()).toBe(COMBAT_REFERENCE.classicAlt.run);expect(movement(GUNPLAY_SIMULATION_RULES)).toBe(2.3);
 });
});
describe('combat-v18 replays',()=>{
 it('leaves the earlier rules exactly as they were',()=>{
  // Recorded on 13.26, before combat-v18 existed.
  const sum=(map:string,weapon:GunId,rules:SimulationRulesId)=>simulationChecksum(fight(map,weapon,rules).s);
  expect(sum('range','rifleA',GUNPLAY_SIMULATION_RULES)).toBe('825ba4c0298f9fa2');expect(sum('range','classic',GUNPLAY_SIMULATION_RULES)).toBe('c3535f67f2caf805');
  expect(sum('duel-close','bucky',GUNPLAY_SIMULATION_RULES)).toBe('9c9fb121679d2f9b');expect(sum('duel-close','rifleB',GUNPLAY_SIMULATION_RULES)).toBe('23a464e3be2b66e9');
  expect(sum('duel-close','rifleB',GAMEPLAY_SIMULATION_RULES)).toBe('28543983805e9e19');expect(replayCompatibility(GUNPLAY_SIMULATION_RULES).calibrationFingerprint).toBe('017d2de3f6bc31e7');
 },60000);
 it('replays a fight with hits exactly',async()=>{
  const {recorder,tagged}=fight('duel-close','rifleB',undefined,20,true),record=recorder!.finish()!;expect(tagged).toBeGreaterThan(0);
  expect(record.header.simulationRules).toBe(CURRENT_SIMULATION_RULES);expect((await new ReplayPlayer(record).verify()).passed).toBe(true);
 },60000);
});

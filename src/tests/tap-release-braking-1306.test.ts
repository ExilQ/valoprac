import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {FIELD_CHARACTER_GEOMETRY,PUSH_FIELD_GEOMETRY,usesTapReleaseBraking,type CharacterGeometryVersion} from '../engine/targets/characterProfile';

// C30: a counter-strafe tap released before the speed falls under the accuracy threshold
// (taps up to ~85 ms) started a new 'neutral' braking episode, so the tap drills said
// "press the opposite key" and timed the stop from the tap's release. From field-agent-10
// the tap's release continues the episode; field-agent-9 replays keep the old reading.
const DT=1/120,DEG=180/Math.PI;
function aimAtHead(s:Simulation){
 const t=s.targets.find(o=>o.active)!,d=t.headPosition(new Vector3()).sub(s.movement.position).sub(new Vector3(0,s.movement.eyeHeight,0));
 const yaw=Math.atan2(-d.x,-d.z),pitch=Math.atan2(d.y,Math.hypot(d.x,d.z)),gain=s.settings.sensitivity*s.settings.degreesPerCount;
 s.look(-(yaw-s.viewYaw)*DEG/gain,-(pitch-s.viewPitch)*DEG/gain);
}
/** Strafe for one second, tap the opposite key for `ticks`, let go, then fire at a head once accurate. */
function tapBrake(version:CharacterGeometryVersion,drill:'tapAD'|'tapDA',ticks:number,gap=0){
 const s=new Simulation('braking','rifleA',{...structuredClone(DEFAULT_SETTINGS),drill,behavior:'stationary',infiniteMagazine:true},{},CURRENT_SIMULATION_RULES,version);
 s.running=true;for(let n=0;n<60;n++)s.step(DT,emptyInput());
 const run=drill==='tapAD'?-1:1;for(let n=0;n<120;n++)s.step(DT,{...emptyInput(),strafe:run});
 const released=s.time+DT;for(let n=0;n<gap;n++)s.step(DT,emptyInput());
 for(let n=0;n<ticks;n++)s.step(DT,{...emptyInput(),strafe:-run});
 for(let n=0;n<120&&!s.movement.accurate;n++)s.step(DT,emptyInput());
 aimAtHead(s);const before=s.shots.length;
 for(let n=0;n<8&&s.shots.length===before;n++)s.step(DT,{...emptyInput(),fire:true,firePresses:1});
 for(let n=0;n<30;n++)s.step(DT,emptyInput());
 return {shot:s.shots.at(-1)!,released,tap:s.tap};
}

describe('C30: releasing a counter-strafe tap continues the brake',()=>{
 it('is the current version; field-agent-9 replays keep the old episodes',()=>{
  expect(usesTapReleaseBraking(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesTapReleaseBraking(PUSH_FIELD_GEOMETRY)).toBe(false);
 });
 it('scores short taps in both tap drills as opposite-key brakes timed from the first release',()=>{
  for(const drill of ['tapAD','tapDA'] as const)for(const gap of [0,2])for(const ticks of [2,4,6,8,10,12,16]){
   const {shot,released,tap}=tapBrake(FIELD_CHARACTER_GEOMETRY,drill,ticks,gap),label=`${drill} gap ${gap} tap ${ticks}`;
   expect(shot.brakingKind,label).toBe('opposite');
   expect(shot.releaseTime!,label).toBeCloseTo(released,6);
   expect(shot.brakingDuration!,label).toBeGreaterThan(.08);expect(shot.brakingDuration!,label).toBeLessThan(.11);
   expect(shot.hit,label).toBe('head');expect(tap.stats.successes,label).toBe(1);expect(tap.stats.wrongDirection,label).toBe(0);
  }
 });
 it('field-agent-9 still reads a tap released early as a new neutral brake',()=>{
  for(const ticks of [2,6,8]){const {shot,released,tap}=tapBrake(PUSH_FIELD_GEOMETRY,'tapAD',ticks);
   expect(shot.brakingKind).toBe('neutral');expect(shot.releaseTime!).toBeGreaterThan(released+(ticks-.5)*DT);expect(tap.stats.successes).toBe(0);}
 });
 it('letting go of a held reverse key after the stop still starts a new episode',()=>{
  const s=new Simulation('braking','rifleA',{...structuredClone(DEFAULT_SETTINGS),drill:'release',behavior:'stationary'},{},CURRENT_SIMULATION_RULES,FIELD_CHARACTER_GEOMETRY);
  s.running=true;for(let n=0;n<120;n++)s.step(DT,{...emptyInput(),strafe:-1});
  for(let n=0;n<120;n++)s.step(DT,{...emptyInput(),strafe:1});
  expect(s.movement.velocity.x).toBeGreaterThan(1);const t=s.time+DT;s.step(DT,emptyInput());
  expect(s.braking.releaseTime).toBeCloseTo(t,6);expect(s.braking.kind).toBe('neutral');
 });
});

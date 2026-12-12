import {describe,it,expect} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_WARMUP_OPTIONS,EXERCISE_PROTOCOL,validateExerciseOptions,type ExerciseOptions} from '../training/exercises/types';

// 13.06 content: the one-minute exposure task. A still target shows at a new spot in the lane
// for exposureSeconds and hides unless it is eliminated; the score is eliminations.
const DT=1/120,DEG=180/Math.PI;
const run=(exercise:ExerciseOptions)=>new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise});
function aimAtHead(s:Simulation){
 const t=s.targets[0],head=t.headPosition(new Vector3()),d=head.sub(s.movement.position).sub(new Vector3(0,s.movement.eyeHeight,0));
 const yaw=Math.atan2(-d.x,-d.z),pitch=Math.atan2(d.y,Math.hypot(d.x,d.z)),gain=s.settings.sensitivity*s.settings.degreesPerCount;
 s.look(-(yaw-s.viewYaw)*DEG/gain,-(pitch-s.viewPitch)*DEG/gain);
}

describe('exposure task',()=>{
 it('validates its one option and keeps the other tasks strict',()=>{
  expect(validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS})).toEqual(DEFAULT_EXPOSURE_OPTIONS);
  expect(validateExerciseOptions({schema:1,kind:'exposure',durationSeconds:60,exposureSeconds:1.2}).kind).toBe('exposure');
  for(const exposureSeconds of [.3,1.7,Number.NaN,'1'])expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,exposureSeconds:1})).toThrow();
 });
 it('shows one still target at a time, moves it, and hides it after the window',()=>{
  const s=run({...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:.7}),e=EXERCISE_PROTOCOL.exposure;s.running=true;
  const shown:{x:number;z:number;at:number;hidden:number|null}[]=[];let wasActive=false,maxActive=0;
  for(let tick=0;tick<7200;tick++){s.step(DT,emptyInput());const t=s.targets[0];maxActive=Math.max(maxActive,s.targets.filter(x=>x.enabled&&x.active).length);
   if(t.active&&!wasActive)shown.push({x:t.position.x,z:t.position.z,at:s.time,hidden:null});
   if(!t.active&&wasActive)shown[shown.length-1].hidden=s.time;
   if(t.active)expect(t.velocity.length()).toBe(0);
   wasActive=t.active;}
  const report=s.exercise!.snapshot();
  expect(maxActive).toBe(1);expect(report.completed).toBe(true);expect(report.score).toBe(0);
  expect(shown.length).toBeGreaterThan(30);expect(report.exposure!.appearances).toBe(shown.length);
  expect(report.exposure!.escaped).toBeGreaterThanOrEqual(shown.length-1);
  for(const [i,a] of shown.entries()){
   expect(a.x).toBeGreaterThanOrEqual(e.minimumX-1e-9);expect(a.x).toBeLessThanOrEqual(e.maximumX+1e-9);
   expect(a.z).toBeGreaterThanOrEqual(e.farZ);expect(a.z).toBeLessThanOrEqual(e.nearZ);
   // The 60 s end hides the last target early.
   if(a.hidden!==null&&a.hidden<60-1e-9)expect(Math.abs(a.hidden-a.at-.7)).toBeLessThan(DT*1.5);
   if(i>0)expect(Math.abs(a.x-shown[i-1].x)).toBeGreaterThanOrEqual(e.minimumJumpMeters-1e-9);
  }
 });
 it('scores real headshots inside the window, records kill times and replays',async()=>{
  const s=run(DEFAULT_EXPOSURE_OPTIONS),r=new ReplayRecorder(s);s.running=true;let shownAt=-1,generation=-1;
  for(let tick=0;tick<7200;tick++){
   const t=s.targets[0];if(t.active&&t.generation!==generation){generation=t.generation;shownAt=s.time;}
   // Scripted test input: react after 0.3 s, then one aimed shot per appearance.
   const shoot=t.active&&shownAt>=0&&s.time-shownAt>=.3;if(shoot){aimAtHead(s);shownAt=-1;}
   s.step(DT,{...emptyInput(),fire:shoot,firePresses:shoot?1:0});
  }
  const report=s.exercise!.snapshot(),x=report.exposure!;
  expect(report.score).toBe(s.stats.eliminations);expect(report.score).toBeGreaterThan(25);
  expect(x.killSeconds).toHaveLength(report.score);
  expect(x.meanKillSeconds!).toBeGreaterThan(.29);expect(x.meanKillSeconds!).toBeLessThan(.4);
  expect(x.fastestKillSeconds!).toBeGreaterThan(.29);expect(x.headshots).toBe(report.score);
  const verified=await new ReplayPlayer(r.finish()!).verify();expect(verified.passed).toBe(true);expect(verified.score).toBe(report.score);
 },30000);
 it('adds no state to the warm-up checksum',()=>{
  const s=run(DEFAULT_WARMUP_OPTIONS);s.running=true;for(let n=0;n<240;n++)s.step(DT,emptyInput());
  expect(Object.keys(s.exercise!.integrityState())).not.toContain('exposure');
 });
});

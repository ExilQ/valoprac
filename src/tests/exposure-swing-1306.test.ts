import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {MOVEMENT} from '../config/movement';
import {standingSpace} from '../engine/tactical/levels';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_WARMUP_OPTIONS,EXPOSURE_DISTANCES,EXPOSURE_SWING,validateExerciseOptions,type ExerciseOptions} from '../training/exercises/types';
import {exerciseOptions,type ExerciseChoices} from '../ui/ExerciseTraining';

// 13.13 content (C58): every exposure target stood still while it showed, so the task never trained a shot on a
// player swinging out into view. A swinging target shows already running toward the lane's middle at 3.8 m/s and
// turns back once it is 3.1 m from where it showed. A still run is stored without the key and plays as before.
const DT=1/120,DEG=180/Math.PI;
const swing={...DEFAULT_EXPOSURE_OPTIONS,motion:'swing'} as ExerciseOptions;
const run=(exercise:ExerciseOptions)=>new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise});
function aimAt(s:Simulation,head:Vector3){
 const d=head.clone().sub(s.movement.position).sub(new Vector3(0,s.movement.eyeHeight,0));
 const yaw=Math.atan2(-d.x,-d.z),pitch=Math.atan2(d.y,Math.hypot(d.x,d.z)),gain=s.settings.sensitivity*s.settings.degreesPerCount;
 s.look(-(yaw-s.viewYaw)*DEG/gain,-(pitch-s.viewPitch)*DEG/gain);
}
type Shown={x:number;z:number;path:{t:number;x:number;z:number;vx:number;clear:boolean}[]};
function shown(exercise:ExerciseOptions){
 const s=run(exercise);s.running=true;const out:Shown[]=[];let generation=-1;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0];if(!t.active)continue;
  if(t.generation!==generation){generation=t.generation;out.push({x:t.anchor.x,z:t.anchor.z,path:[]});}
  out.at(-1)!.path.push({t:s.time,x:t.position.x,z:t.position.z,vx:t.velocity.x,clear:standingSpace(s.obstacles,t.position,.4*t.scale)});}
 return out;
}
/** Scripted test input: 0.3 s after a target shows, one shot at its head, either where it showed or where it is. */
function shoot(exercise:ExerciseOptions,track:boolean){
 const s=run(exercise),r=new ReplayRecorder(s);s.running=true;let shownAt=-1,generation=-1;const first=new Vector3();
 for(let k=0;k<7200;k++){const t=s.targets[0];
  if(t.active&&t.generation!==generation){generation=t.generation;shownAt=s.time;t.headPosition(first);}
  const fire=t.active&&shownAt>=0&&s.time-shownAt>=.3;if(fire){aimAt(s,track?t.headPosition(new Vector3()):first);shownAt=-1;}
  s.step(DT,{...emptyInput(),fire,firePresses:fire?1:0});}
 return{report:s.exercise!.snapshot(),replay:r.finish()!};
}
describe('13.13 exposure task swinging targets (C58)',()=>{
 it('validates the motion only on the range lanes and keeps still runs without a key',()=>{
  expect(validateExerciseOptions(swing)).toEqual(swing);
  expect(validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,motion:'still'})).toEqual(DEFAULT_EXPOSURE_OPTIONS);
  expect(validateExerciseOptions({...swing,distance:'close',size:'small'})).toEqual({...swing,distance:'close',size:'small'});
  for(const motion of ['run',1,null,''])expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,motion})).toThrow();
  expect(()=>validateExerciseOptions({...swing,spread:'wide'})).toThrow();
  expect(()=>validateExerciseOptions({...swing,map:'long'})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'swing'})).toThrow();
  const choices:ExerciseChoices={window:.8,turn:100,exposure:.9,distance:'standard',size:'standard',cue:'front',spread:'lane',pace:'standard',motion:'straight'};
  expect(exerciseOptions('exposure',{...choices,exposureMotion:'swing'})).toEqual(swing);
  expect(exerciseOptions('exposure',choices)).toEqual(DEFAULT_EXPOSURE_OPTIONS);
  expect(exerciseOptions('exposure',{...choices,exposureMotion:'swing',spread:'wide'})).not.toHaveProperty('motion');
 });
 it('runs each target toward the middle at speed from its first tick, turns back after 3.1 m and stays in the lane',()=>{
  for(const distance of ['close','standard','long'] as const){
   const list=shown({...swing,...(distance==='standard'?{}:{distance})} as ExerciseOptions),band=EXPOSURE_DISTANCES[distance];
   const speed=MOVEMENT.maxSpeed*EXPOSURE_SWING.speedMultiplier;expect(list.length).toBeGreaterThan(30);
   for(const a of list){const inward=a.x>0?-1:1,p=a.path;
    expect(p[0].vx*inward).toBeCloseTo(speed,6);
    // Within the 0.9 s window it covers 3.1-3.4 m toward the middle, then steps back.
    const furthest=Math.max(...p.map(q=>(q.x-a.x)*inward));
    if(p.length>=100){expect(furthest).toBeGreaterThan(3.05);expect(furthest).toBeLessThan(3.4);}
    // It never runs into one of the range's two cover crates (which would stop it dead).
    for(const q of p){expect(Math.abs(q.x)).toBeLessThanOrEqual(band.maximumX+1e-9);expect(q.z).toBeCloseTo(a.z,9);expect(q.clear).toBe(true);}}}
 },60000);
 it('shows swinging targets at the still run\'s spots, so the still run is unchanged',()=>{
  const still=shown(DEFAULT_EXPOSURE_OPTIONS),moving=shown(swing);
  // Same spots, except that a swing whose run would cross a cover crate shows just in front of it (or behind the low one).
  expect(moving.map(a=>a.x)).toEqual(still.map(a=>a.x));
  const moved=moving.filter((a,i)=>a.z!==still[i].z);expect(moved.length).toBeLessThan(still.length*.15);
  for(const a of moved)expect([-10.55,-13.45,-14.65].some(z=>Math.abs(a.z-z)<1e-9)).toBe(true);
  for(const a of still)for(const q of a.path)expect(q.vx).toBe(0);
  expect(shown({...DEFAULT_EXPOSURE_OPTIONS,motion:'still'} as unknown as ExerciseOptions)).toEqual(still);
 },60000);
 it('needs the shot to follow the swing: a shot where it showed misses, a tracked one kills',async()=>{
  const stillSnap=shoot(DEFAULT_EXPOSURE_OPTIONS,false).report,snap=shoot(swing,false).report,tracked=shoot(swing,true);
  expect(stillSnap.score).toBeGreaterThan(25);
  expect(snap.score).toBe(0);
  expect(tracked.report.score).toBeGreaterThan(25);expect(tracked.report.exposure!.headshots).toBe(tracked.report.score);
  const verified=await new ReplayPlayer(tracked.replay).verify();expect(verified.passed).toBe(true);expect(verified.score).toBe(tracked.report.score);
 },60000);
});

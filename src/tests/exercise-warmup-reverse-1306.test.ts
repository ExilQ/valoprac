import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS,WARMUP_REVERSE,validateExerciseOptions,type WarmupOptions} from '../training/exercises/types';
import {exerciseBestKey} from '../training/exercises/personalBest';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {MOTION_LABELS,exerciseOptions,type ExerciseChoices} from '../ui/ExerciseTraining';

// 13.09 content: a warm-up crossing ran one way across the lane (straight, or with one stop since 13.07), so the
// task never trained the shot at a target that counter-strafes. A reversing crossing now turns once within 1 m of
// the lane's middle, runs back 0.6-1 m past the turn point, turns again and runs on across, at any pace.
// Straight and stopping runs draw nothing extra, so earlier runs, personal bests and replays are unchanged.
const DT=1/120;
type Crossing={time:number;reversals:number;turns:number[];entry:number;exit:number};
function crossings(exercise:WarmupOptions,seed=7){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise});s.running=true;
 const out:Crossing[]=[];let c:Crossing|null=null,start=0,dir=0;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0],v=t.velocity.x;
  if(t.active){if(!c){c={time:0,reversals:0,turns:[],entry:t.position.x,exit:0};start=s.time;dir=0;}
   if(Math.abs(v)>.3){if(dir&&Math.sign(v)!==dir){c.reversals++;c.turns.push(t.position.x);}dir=Math.sign(v);}
   c.exit=t.position.x;}
  else if(c){c.time=s.time-start;out.push(c);c=null;}}
 // The minute's end cuts the last crossing short.
 return out.slice(0,-1);
}
describe('13.09 warm-up reversing crossing',()=>{
 it('validates the motion and keeps the other motions as stored',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'reverse'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'reverse'});
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'stop'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'stop'});
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'straight'})).toEqual(DEFAULT_WARMUP_OPTIONS);
  for(const motion of ['back','turn',2])expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion})).toThrow();
 });
 for(const pace of ['slow','standard','fast'] as const)it(`${pace}: every crossing turns back once near the middle and runs on across`,()=>{
  const runs=crossings({...DEFAULT_WARMUP_OPTIONS,...(pace==='standard'?{}:{pace}),motion:'reverse'});
  expect(runs.length).toBeGreaterThan(10);
  for(const c of runs){
   // Two velocity sign changes: the turn back and the turn to run on.
   expect(c.reversals).toBe(2);
   const [turn,back]=c.turns;
   // Braking carries each turn a little past its point (up to 0.4 m at the run speed).
   expect(Math.abs(turn)).toBeLessThan(WARMUP_REVERSE.span+.45);
   const travel=Math.abs(back-turn);
   expect(travel).toBeGreaterThan(WARMUP_REVERSE.minimumMeters-.05);
   expect(travel).toBeLessThan(WARMUP_REVERSE.maximumMeters+.9);
   // The run ends on the far side from where it started.
   expect(Math.sign(c.exit)).toBe(-Math.sign(c.entry));}
 });
 it('leaves straight crossings unchanged and gives the reversal its own personal best',()=>{
  const straight=crossings(DEFAULT_WARMUP_OPTIONS,3);
  expect(straight.every(c=>c.reversals===0)).toBe(true);
  const key=(exercise:WarmupOptions)=>exerciseBestKey({weapon:'rifleA',settings:DEFAULT_SETTINGS,sessionOptions:{exercise}});
  expect(key({...DEFAULT_WARMUP_OPTIONS,motion:'reverse'})).not.toBe(key(DEFAULT_WARMUP_OPTIONS));
  expect(key({...DEFAULT_WARMUP_OPTIONS,motion:'reverse'})).not.toBe(key({...DEFAULT_WARMUP_OPTIONS,motion:'stop'}));
 });
 it('replays a reversing minute with a firing player and verifies it',async()=>{
  const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:{...DEFAULT_WARMUP_OPTIONS,motion:'reverse'}});
  const recorder=new ReplayRecorder(s);s.running=true;
  for(let k=0;k<7200;k++)s.step(DT,{...emptyInput(),fire:k%30<2});
  expect((await new ReplayPlayer(recorder.finish()!).verify()).passed).toBe(true);
 });
 it('the setup passes every listed motion on to the run (it dropped all but the stop)',()=>{
  const base:ExerciseChoices={window:0,turn:0,exposure:0,distance:'standard',size:'standard',cue:'front',spread:'lane',pace:'standard',
   motion:'straight'};
  expect(Object.keys(MOTION_LABELS)).toEqual(['straight','stop','reverse','chain','feint','mixed','shuffle']);
  for(const motion of Object.keys(MOTION_LABELS) as ExerciseChoices['motion'][]){
   const options=exerciseOptions('warmup',{...base,motion});
   expect(options).toEqual(validateExerciseOptions(options));
   expect((options as WarmupOptions).motion??'straight').toBe(motion);}
 });
});

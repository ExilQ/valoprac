import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS,WARMUP_STOP,validateExerciseOptions,type WarmupOptions} from '../training/exercises/types';
import {exerciseBestKey} from '../training/exercises/personalBest';

// 13.07 content: every warm-up crossing ran straight across without slowing, so the task never trained the
// shot at a target that stops (a strafe that halts to shoot). A stopping crossing now brakes once within
// 1.2 m of the lane's middle, holds 0.35-0.6 s and runs on, at any pace. Straight runs are stored without
// a key and draw nothing extra, so earlier runs, personal bests and replays are unchanged.
const DT=1/120;
type Crossing={time:number;still:number;stopX:number|null;reversals:number};
function crossings(exercise:WarmupOptions,seed=7){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise});s.running=true;
 const out:Crossing[]=[];let c:Crossing|null=null,start=0,dir=0;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0],v=t.velocity.x;
  if(t.active){if(!c){c={time:0,still:0,stopX:null,reversals:0};start=s.time;dir=0;}
   if(Math.abs(v)<.05){c.still+=DT;c.stopX??=t.position.x;}
   if(Math.abs(v)>.3){if(dir&&Math.sign(v)!==dir)c.reversals++;dir=Math.sign(v);}}
  else if(c){c.time=s.time-start;out.push(c);c=null;}}
 // The minute's end cuts the last crossing short.
 return out.slice(0,-1);
}
describe('13.07 warm-up stopping crossing',()=>{
 it('validates the motion and stores a straight crossing without a key',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'stop'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'stop'});
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'straight'})).toEqual(DEFAULT_WARMUP_OPTIONS);
  for(const motion of ['halt',1,null,''])expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion})).toThrow();
 });
 for(const pace of ['slow','standard','fast'] as const)it(`${pace}: every crossing stops once near the middle and runs on`,()=>{
  const runs=crossings({...DEFAULT_WARMUP_OPTIONS,...(pace==='standard'?{}:{pace}),motion:'stop'});
  expect(runs.length).toBeGreaterThan(15);
  for(const c of runs){
   expect(c.still).toBeGreaterThan(.15);expect(c.still).toBeLessThan(WARMUP_STOP.maximumSeconds+.05);
   // Braking from the stop point carries it a little past (up to 0.4 m at the run speed).
   expect(Math.abs(c.stopX!)).toBeLessThan(WARMUP_STOP.span+.45);
   expect(c.reversals).toBe(0);}
 });
 it('leaves straight crossings unchanged and gives the stop its own personal best',()=>{
  const straight=crossings(DEFAULT_WARMUP_OPTIONS,3);
  expect(straight.every(c=>c.still===0)).toBe(true);
  expect(crossings({...DEFAULT_WARMUP_OPTIONS,motion:'straight'} as unknown as WarmupOptions,3)).toEqual(straight);
  const key=(exercise:WarmupOptions)=>exerciseBestKey({weapon:'rifleA',settings:DEFAULT_SETTINGS,sessionOptions:{exercise}});
  expect(key({...DEFAULT_WARMUP_OPTIONS,motion:'stop'})).not.toBe(key(DEFAULT_WARMUP_OPTIONS));
 });
});

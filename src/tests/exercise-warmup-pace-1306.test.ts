import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {MOVEMENT} from '../config/movement';
import {emptyInput} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS,WARMUP_PACES,validateExerciseOptions,type WarmupOptions} from '../training/exercises/types';
import {exerciseBestKey} from '../training/exercises/personalBest';

// 13.07 content: every warm-up crossing ran at 0.7 of the run speed (3.8 m/s top speed, 1.57 s a crossing,
// 29 crossings a minute), so the warm-up never trained a full-speed strafe or a slow, readable one. It now
// has a slow (2.4 m/s), standard and fast (5.4 m/s, the run speed) pace. The standard pace is stored
// without a key, so earlier runs keep their options, personal bests and replay checks.
const DT=1/120;
/** A passive 60 s run: top crossing speed, mean crossing time and the number of crossings. */
function crossings(exercise:WarmupOptions,seed=7){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise});s.running=true;
 let top=0,start=-1;const times:number[]=[];
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0];
  if(t.active){if(start<0)start=s.time;top=Math.max(top,Math.abs(t.velocity.x));}else if(start>=0){times.push(s.time-start);start=-1;}}
 return {top,mean:times.reduce((a,b)=>a+b,0)/times.length,count:s.snapshot().exercise!.warmup!.appearances};
}
describe('13.07 warm-up target pace',()=>{
 it('validates the pace and stores the standard pace without a key',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,pace:'fast'})).toEqual({...DEFAULT_WARMUP_OPTIONS,pace:'fast'});
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,pace:'standard'})).toEqual(DEFAULT_WARMUP_OPTIONS);
  for(const pace of ['run',1,null,''])expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,pace})).toThrow();
  expect(()=>validateExerciseOptions({schema:1,kind:'exposure',durationSeconds:60,exposureSeconds:.9,pace:'fast'})).toThrow();
 });
 it('crosses at the chosen share of the run speed',()=>{
  const slow=crossings({...DEFAULT_WARMUP_OPTIONS,pace:'slow'}),standard=crossings(DEFAULT_WARMUP_OPTIONS),fast=crossings({...DEFAULT_WARMUP_OPTIONS,pace:'fast'});
  expect(standard.top).toBeCloseTo(MOVEMENT.maxSpeed*WARMUP_PACES.standard,3);
  expect(slow.top).toBeCloseTo(MOVEMENT.maxSpeed*.45,3);
  expect(fast.top).toBeCloseTo(MOVEMENT.maxSpeed,3);
  // A crossing takes longer at the slow pace and less at the fast one, so the minute holds fewer or more targets.
  expect(slow.mean).toBeGreaterThan(standard.mean*1.3);expect(fast.mean).toBeLessThan(standard.mean*.85);
  expect(slow.count).toBeLessThan(standard.count);expect(fast.count).toBeGreaterThan(standard.count);
 });
 it('keeps the standard run identical and gives each pace its own personal best',()=>{
  const a=crossings(DEFAULT_WARMUP_OPTIONS,3),b=crossings({...DEFAULT_WARMUP_OPTIONS,pace:'standard'} as unknown as WarmupOptions,3);
  expect(b).toEqual(a);
  const key=(exercise:WarmupOptions)=>exerciseBestKey({weapon:'rifleA',settings:DEFAULT_SETTINGS,sessionOptions:{exercise}});
  expect(key({...DEFAULT_WARMUP_OPTIONS,pace:'fast'})).not.toBe(key(DEFAULT_WARMUP_OPTIONS));
 });
});

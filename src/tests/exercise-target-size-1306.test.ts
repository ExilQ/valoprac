import {describe,expect,it} from 'vitest';
import {Ray,Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_FLASH_OPTIONS,DEFAULT_WARMUP_OPTIONS,EXERCISE_TARGET_SIZES,validateExerciseOptions,
 type ExerciseOptions,type ExerciseTargetSize} from '../training/exercises/types';

// 13.06 content: the one-minute warm-up and exposure tasks always used the standard target size. Both now
// offer small (0.7×), standard and large (1.4×) targets; body and hitboxes scale together. The standard size
// is stored without a key, so earlier runs keep their options, personal bests and replay checks.
const DT=1/120;
const run=(exercise:ExerciseOptions)=>new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise});
/** Scales of the active target over a passive 60 s run, and the target's height found by casting rays
 * down at its centre line (top of the head above the floor). */
function sizes(exercise:ExerciseOptions){
 const s=run(exercise);s.running=true;const scales=new Set<number>();let height=0;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0];if(!t.active)continue;scales.add(t.scale);
  if(height===0){t.root.updateMatrixWorld(true);
   for(let y=3;y>0;y-=.005){const hit=t.intersect(new Ray(new Vector3(t.position.x,y,t.position.z+2),new Vector3(0,0,-1)),new Vector3());
    if(hit){height=y-t.position.y;break;}}}}
 return {scales:[...scales],height};
}
describe('13.06 one-minute task target size',()=>{
 it('validates the size and stores the standard size without a key',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,size:'small'})).toEqual({...DEFAULT_WARMUP_OPTIONS,size:'small'});
  expect(validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,size:'large',distance:'long'})).toEqual({...DEFAULT_EXPOSURE_OPTIONS,size:'large',distance:'long'});
  expect(validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,size:'standard'})).toEqual(DEFAULT_EXPOSURE_OPTIONS);
  for(const size of ['tiny',1,null,''])expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,size})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_FLASH_OPTIONS,size:'small'})).toThrow();
 });
 for(const base of [DEFAULT_WARMUP_OPTIONS,DEFAULT_EXPOSURE_OPTIONS] as ExerciseOptions[])
  it(`${base.kind}: targets show at the chosen size, hitboxes included`,()=>{
   const out:Record<string,ReturnType<typeof sizes>>={};
   for(const size of ['small','standard','large'] as ExerciseTargetSize[]){
    out[size]=sizes(size==='standard'?base:{...base,size} as ExerciseOptions);
    expect(out[size].scales).toEqual([EXERCISE_TARGET_SIZES[size]]);
   }
   expect(out.small.height/out.standard.height).toBeCloseTo(.7,1);
   expect(out.large.height/out.standard.height).toBeCloseTo(1.4,1);
  },60000);
 it('keeps the standard size identical to runs without the key',()=>{
  const a=run(DEFAULT_EXPOSURE_OPTIONS),b=run({...DEFAULT_EXPOSURE_OPTIONS,size:'standard'} as ExerciseOptions);a.running=b.running=true;
  for(let k=0;k<3600;k++){a.step(DT,emptyInput());b.step(DT,emptyInput());}
  expect(b.targets[0].position.toArray()).toEqual(a.targets[0].position.toArray());
  expect(b.snapshot().sessionOptions).toEqual(a.snapshot().sessionOptions);
 },60000);
});

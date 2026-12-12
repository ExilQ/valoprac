import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS,EXERCISE_PROTOCOL,WARMUP_DISTANCES,validateExerciseOptions,type ExerciseOptions,type ExposureDistance} from '../training/exercises/types';

// 13.06 content: the one-minute warm-up always crossed its target 20 m away. It now has a close (10 m),
// standard (20 m) and long (30 m) crossing lane. The crossing keeps its width and speed in metres, so the
// near lane sweeps a wider, faster angle. The standard lane is stored without a key, so earlier runs keep
// their options, personal bests and replay checks.
const DT=1/120;
const run=(exercise:ExerciseOptions)=>new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise});
/** A passive 60 s run: the active target's lane z, its range and the widest bearing (degrees) it reached. */
function crossing(exercise:ExerciseOptions){
 const s=run(exercise);s.running=true;const z=new Set<number>();let range=0,n=0,bearing=0;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0];if(!t.active)continue;
  const dx=t.position.x-s.movement.position.x,dz=t.position.z-s.movement.position.z;
  z.add(+t.position.z.toFixed(6));range+=Math.hypot(dx,dz);n++;bearing=Math.max(bearing,Math.abs(Math.atan2(dx,-dz))*180/Math.PI);}
 return {z:[...z],range:range/n,bearing,report:s.snapshot().exercise!};
}
describe('13.06 warm-up crossing distance',()=>{
 it('validates the lane and stores the standard lane without a key',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,distance:'long'})).toEqual({...DEFAULT_WARMUP_OPTIONS,distance:'long'});
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,distance:'standard'})).toEqual(DEFAULT_WARMUP_OPTIONS);
  for(const distance of ['far',2,null,''])expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,distance})).toThrow();
 });
 it('crosses the target in the chosen lane',()=>{
  const out:Record<string,ReturnType<typeof crossing>>={};
  for(const band of ['close','standard','long'] as ExposureDistance[]){
   const c=out[band]=crossing(band==='standard'?DEFAULT_WARMUP_OPTIONS:{...DEFAULT_WARMUP_OPTIONS,distance:band});
   expect(c.z).toEqual([WARMUP_DISTANCES[band]]);
   // Unshot targets cross and escape: the same number of appearances in every lane.
   expect(c.report.score).toBe(0);
  }
  expect(out.close.range).toBeLessThan(11);expect(out.standard.range).toBeGreaterThan(19);expect(out.long.range).toBeGreaterThan(29);
  // Same width in metres: the near lane's target reaches about twice the bearing of the standard lane's.
  expect(out.close.bearing).toBeGreaterThan(out.standard.bearing*1.8);expect(out.long.bearing).toBeLessThan(out.standard.bearing*.75);
  expect(out.standard.bearing).toBeGreaterThan(Math.atan2(EXERCISE_PROTOCOL.warmup.startX,20)*180/Math.PI-.5);
 },60000);
 it('keeps the standard lane identical to runs without the key',()=>{
  const a=run(DEFAULT_WARMUP_OPTIONS),b=run({...DEFAULT_WARMUP_OPTIONS,distance:'standard'} as ExerciseOptions);a.running=b.running=true;
  for(let k=0;k<3600;k++){a.step(DT,emptyInput());b.step(DT,emptyInput());}
  expect(b.targets[0].position.toArray()).toEqual(a.targets[0].position.toArray());
  expect(b.snapshot().sessionOptions).toEqual(a.snapshot().sessionOptions);
 },60000);
});

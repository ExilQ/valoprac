import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type SessionData} from '../engine/types';
import {DEFAULT_EXPOSURE_OPTIONS,EXPOSURE_DISTANCES,validateExerciseOptions,type ExerciseOptions,type ExposureDistance} from '../training/exercises/types';
import {exerciseTrend} from '../training/exercises/trend';

// 13.06 content: the one-minute exposure task showed every target 17–28 m away. It now has three
// distance bands (close 8–15 m, standard 17–28 m, long 26–32 m). The standard band is stored without
// a key so earlier runs keep their options, scores and replay checks, and the score trend compares
// only runs with the same settings as the newest one.
const DT=1/120;
const run=(exercise:ExerciseOptions)=>new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise});
function shown(exercise:ExerciseOptions){
 const s=run(exercise);s.running=true;const out:{x:number;z:number;range:number}[]=[];let was=false;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0];
  if(t.active&&!was)out.push({x:t.position.x,z:t.position.z,range:Math.hypot(t.position.x-s.movement.position.x,t.position.z-s.movement.position.z)});was=t.active;}
 return out;
}
describe('13.06 exposure task distance bands',()=>{
 it('validates the band and stores the standard band without a key',()=>{
  expect(validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,distance:'close'})).toEqual({...DEFAULT_EXPOSURE_OPTIONS,distance:'close'});
  expect(validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,distance:'standard'})).toEqual(DEFAULT_EXPOSURE_OPTIONS);
  for(const distance of ['far',1,null,''])expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,distance})).toThrow();
 });
 it('shows targets inside the chosen band',()=>{
  const means:Record<string,number>={};
  for(const band of ['close','standard','long'] as ExposureDistance[]){const b=EXPOSURE_DISTANCES[band];
   const list=shown(band==='standard'?DEFAULT_EXPOSURE_OPTIONS:{...DEFAULT_EXPOSURE_OPTIONS,distance:band});
   expect(list.length).toBeGreaterThan(30);
   for(const p of list){expect(p.z).toBeGreaterThanOrEqual(b.farZ-1e-9);expect(p.z).toBeLessThanOrEqual(b.nearZ+1e-9);expect(Math.abs(p.x)).toBeLessThanOrEqual(b.maximumX+1e-9);}
   means[band]=list.reduce((a,p)=>a+p.range,0)/list.length;}
  expect(means.close).toBeLessThan(16);expect(means.standard).toBeGreaterThan(18);expect(means.long).toBeGreaterThan(28);
 },60000);
 it('keeps the standard band identical to runs without the key',()=>{
  expect(shown({...DEFAULT_EXPOSURE_OPTIONS,distance:'standard'} as ExerciseOptions)).toEqual(shown(DEFAULT_EXPOSURE_OPTIONS));
 },60000);
 it('trends only runs with the newest run\'s settings',()=>{
  const session=(id:number,options:ExerciseOptions,score:number):SessionData=>{const s=run(options).snapshot();
   return {...s,id:`s${id}`,createdAt:1_700_000_000_000+id*60_000,exercise:{...s.exercise!,completed:true,elapsedSeconds:60,score}};};
  const close={...DEFAULT_EXPOSURE_OPTIONS,distance:'close' as const};
  const history=[session(5,close,30),session(4,DEFAULT_EXPOSURE_OPTIONS,18),session(3,close,26),session(2,{...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:.6},9)];
  expect(exerciseTrend(history,'exposure').map(p=>p.score)).toEqual([26,30]);
  expect(exerciseTrend(history.slice(1),'exposure').map(p=>p.score)).toEqual([18]);
 });
});

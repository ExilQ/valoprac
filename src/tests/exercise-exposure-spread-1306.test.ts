import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_EXPOSURE_OPTIONS,EXPOSURE_WIDE,validateExerciseOptions,type ExerciseOptions} from '../training/exercises/types';

// 13.07 content: every exposure target stood within about 23 degrees of the start view (median 8-11,
// mean jump 12-19 degrees in all three distance bands), so the task never asked for a large flick. The
// wide spread shows targets up to 60 degrees either side, 7-10 m away, each at least 30 degrees from the
// last, facing the player. The lane is stored without a key, so earlier runs and replays are unchanged.
const DT=1/120,DEG=180/Math.PI;
const wide={...DEFAULT_EXPOSURE_OPTIONS,spread:'wide'} as ExerciseOptions;
function shown(exercise:ExerciseOptions){
 const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise});s.running=true;
 const out:{bearing:number;range:number;facing:number}[]=[];let was=false;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0],p=s.movement.position;
  if(t.active&&!was){const dx=t.position.x-p.x,dz=t.position.z-p.z;
   // Body yaw against the bearing back to the player (0 when the target faces the player).
   const toPlayer=Math.atan2(-dx,-dz),facing=Math.abs(Math.atan2(Math.sin(t.bodyYaw-toPlayer),Math.cos(t.bodyYaw-toPlayer)))*DEG;
   out.push({bearing:Math.atan2(dx,-dz)*DEG,range:Math.hypot(dx,dz),facing});}
  was=t.active;}
 return out;
}
describe('13.07 exposure task wide spread',()=>{
 it('validates the spread and keeps the lane without a key',()=>{
  expect(validateExerciseOptions(wide)).toEqual(wide);
  expect(validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,spread:'lane'})).toEqual(DEFAULT_EXPOSURE_OPTIONS);
  expect(validateExerciseOptions({...wide,size:'large'})).toEqual({...wide,size:'large'});
  for(const spread of ['narrow',1,null,''])expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,spread})).toThrow();
  // The wide arc has its own distance.
  expect(()=>validateExerciseOptions({...wide,distance:'long'})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,kind:'warmup',spread:'wide'})).toThrow();
 });
 it('lane targets stay near the start view',()=>{
  const lane=shown(DEFAULT_EXPOSURE_OPTIONS);
  expect(Math.max(...lane.map(p=>Math.abs(p.bearing)))).toBeLessThan(25);
 },60000);
 it('spreads wide targets across the arc, each a flick from the last, facing the player',()=>{
  const list=shown(wide);
  expect(list.length).toBeGreaterThan(30);
  for(const p of list){
   expect(Math.abs(p.bearing)).toBeLessThanOrEqual(EXPOSURE_WIDE.maximumDegrees+1e-6);
   expect(p.range).toBeGreaterThanOrEqual(EXPOSURE_WIDE.nearMeters-1e-6);expect(p.range).toBeLessThanOrEqual(EXPOSURE_WIDE.farMeters+1e-6);
   expect(p.facing).toBeLessThan(1);}
  for(let i=1;i<list.length;i++)expect(Math.abs(list[i].bearing-list[i-1].bearing)).toBeGreaterThanOrEqual(EXPOSURE_WIDE.minimumJumpDegrees-1e-6);
  const abs=list.map(p=>Math.abs(p.bearing)).sort((a,b)=>a-b);
  expect(abs[abs.length>>1]).toBeGreaterThan(25);
  expect(list.filter(p=>p.bearing<-30).length).toBeGreaterThan(5);expect(list.filter(p=>p.bearing>30).length).toBeGreaterThan(5);
 },60000);
 it('replays the same arc from the same seed and keeps lane runs identical',()=>{
  expect(shown(wide)).toEqual(shown(wide));
  expect(shown({...DEFAULT_EXPOSURE_OPTIONS,spread:'lane'} as unknown as ExerciseOptions)).toEqual(shown(DEFAULT_EXPOSURE_OPTIONS));
 },60000);
});

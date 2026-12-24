import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS,WARMUP_CHAIN,validateExerciseOptions,type WarmupOptions} from '../training/exercises/types';
import {exerciseBestKey} from '../training/exercises/personalBest';
import {simulationChecksum} from '../engine/replay/integrity';
import {ARSENAL_SIMULATION_RULES} from '../engine/simulation/rules';
import {CLEARING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {MOTION_LABELS,exerciseOptions} from '../ui/ExerciseTraining';

// 13.10 content: a chained crossing always stopped first and turned back second, so once a target stopped the
// player knew the turn was next. A feint crossing runs the other way round: it turns back on the near half, turns
// again where the step back ends, then stops once on the far half. Its draws happen only for feint runs, so the
// other motions (mixed included) replay with the same checksums as before.
const DT=1/120;
type Crossing={events:string;turnX:number[];stopX:number[];start:number};
/** Each crossing as its sequence of velocity turns (T) and standing pauses (P, under 0.05 m/s for 0.12 s or more). */
function crossings(exercise:WarmupOptions,seed:number){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise});s.running=true;
 const out:Crossing[]=[];let c:Crossing|null=null,dir=0,still=-1,stillX=0,moved=false;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0],v=t.velocity.x;
  if(t.active){if(!c){c={events:'',turnX:[],stopX:[],start:Math.sign(t.position.x)};dir=0;still=-1;moved=false;}
   if(Math.abs(v)>.3){if(dir&&Math.sign(v)!==dir){c.events+='T';c.turnX.push(t.position.x);}dir=Math.sign(v);moved=true;}
   if(moved&&Math.abs(v)<.05){if(still<0){still=s.time;stillX=t.position.x;}}else if(still>=0){if(s.time-still>=.12){c.events+='P';c.stopX.push(stillX);}still=-1;}}
  else if(c){out.push(c);c=null;}}
 return out;
}
const run=(exercise:WarmupOptions)=>{const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise},ARSENAL_SIMULATION_RULES,CLEARING_FIELD_GEOMETRY);
 s.running=true;for(let k=0;k<7200;k++)s.step(DT,{...emptyInput(),fire:k%30<2});return simulationChecksum(s);};
describe('13.10 warm-up feint crossings',()=>{
 it('validates the motion and lists it in the setup',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'feint'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'feint'});
  expect(MOTION_LABELS.feint).toBeTruthy();expect(() =>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'twist' as never})).toThrow();
  expect(exerciseOptions('warmup',{window:0,turn:0,exposure:0,distance:'standard',size:'standard',cue:'front',spread:'lane',
   pace:'standard',motion:'feint'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'feint'});
 });
 it('every crossing turns back on the near half first and stops on the far half after it',()=>{
  let n=0;
  for(const seed of [1,2,3,4,5,6])for(const pace of ['slow','standard','fast'] as const){
   const all=crossings({...DEFAULT_WARMUP_OPTIONS,...(pace==='standard'?{}:{pace}),motion:'feint'},seed);
   for(const c of all.slice(0,-1)){n++;const k=`${seed} ${pace} ${c.events}`;
    expect(c.events,k).toBe('TTP');
    // The target starts on the `start` side: it turns on that half (the velocity flips a braking distance past the
    // turn point) and stands still on the other half, well after the turn.
    expect(c.turnX[0]*c.start,k).toBeGreaterThan(-.2);
    expect(c.stopX[0]*c.start,k).toBeLessThan(-(WARMUP_CHAIN.minimumOffset-.05));
    expect((c.turnX[0]-c.stopX[0])*c.start,k).toBeGreaterThan(.4);}}
  expect(n).toBeGreaterThan(80);
  // A chain keeps its own order: stop, turn back, settle, run on. (Up to 13.33 a target left a stop faster than this
  // test's two speed limits apart, so the same crossing read PTTP.)
  for(const c of crossings({...DEFAULT_WARMUP_OPTIONS,motion:'chain'},1).slice(0,-1))expect(c.events).toBe('PTPT');
 },60000);
 it('the other motions keep their checksums and the feint has its own personal best',()=>{
  // Taken on the code before the feint (60 s, firing every quarter second, field-agent-8 body).
  expect(run({...DEFAULT_WARMUP_OPTIONS,motion:'chain'})).toBe('c86e60b00b5ea78a');
  expect(run({...DEFAULT_WARMUP_OPTIONS,motion:'mixed'})).toBe(PINNED_MIXED);
  const key=(exercise:WarmupOptions)=>exerciseBestKey({weapon:'rifleA',settings:DEFAULT_SETTINGS,sessionOptions:{exercise}});
  for(const motion of ['chain','mixed'] as const)expect(key({...DEFAULT_WARMUP_OPTIONS,motion:'feint'})).not.toBe(key({...DEFAULT_WARMUP_OPTIONS,motion}));
 },60000);
 it('replays a feint minute with a firing player and verifies it',async()=>{
  const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:{...DEFAULT_WARMUP_OPTIONS,motion:'feint'}});
  const recorder=new ReplayRecorder(s);s.running=true;
  for(let k=0;k<7200;k++)s.step(DT,{...emptyInput(),fire:k%30<2});
  expect((await new ReplayPlayer(recorder.finish()!).verify()).passed).toBe(true);
 });
});
const PINNED_MIXED='40587959c5d90403';

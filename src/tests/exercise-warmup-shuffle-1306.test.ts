import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS,WARMUP_SHUFFLE,validateExerciseOptions,type WarmupOptions} from '../training/exercises/types';
import {exerciseBestKey} from '../training/exercises/personalBest';
import {simulationChecksum} from '../engine/replay/integrity';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {CLEARING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {MOTION_LABELS,exerciseOptions} from '../ui/ExerciseTraining';

// 13.13 (C45): a mixed warm-up never drew the feint, so over 478 mixed crossings (8 seeds, three paces) no target that
// turned back stopped after it, and every stop came before any turn: a turn told the player the target would run on.
// A shuffled run draws each crossing from all five motions; the mixed run keeps its draw and checksum.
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
const run=(exercise:WarmupOptions)=>{const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise},CURRENT_SIMULATION_RULES,CLEARING_FIELD_GEOMETRY);
 s.running=true;for(let k=0;k<7200;k++)s.step(DT,{...emptyInput(),fire:k%30<2});return simulationChecksum(s);};
const KINDS:Record<string,string>={'':'straight',P:'stop',TT:'reverse',PTTP:'chain',TTP:'feint'};
describe('13.13 shuffled warm-up crossings',()=>{
 it('validates the motion and lists it in the setup',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'shuffle'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'shuffle'});
  expect(MOTION_LABELS.shuffle).toBeTruthy();
  expect(exerciseOptions('warmup',{window:0,turn:0,exposure:0,distance:'standard',size:'standard',cue:'front',spread:'lane',
   pace:'standard',motion:'shuffle'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'shuffle'});
  expect([...WARMUP_SHUFFLE]).toEqual(['straight','stop','reverse','chain','feint']);
 });
 it('draws all five motions, the feint included, where a mixed run never turns before it stops',()=>{
  const counts:Record<string,number>={},mixed:Record<string,number>={};let n=0,odd=0;
  for(const seed of [1,2,3,4,5,6])for(const pace of ['slow','standard','fast'] as const){
   const pick={...DEFAULT_WARMUP_OPTIONS,...(pace==='standard'?{}:{pace})};
   for(const c of crossings({...pick,motion:'shuffle'},seed).slice(0,-1)){n++;const kind=KINDS[c.events];if(kind)counts[kind]=(counts[kind]??0)+1;else odd++;}
   for(const c of crossings({...pick,motion:'mixed'},seed).slice(0,-1))mixed[c.events]=(mixed[c.events]??0)+1;}
  expect(n).toBeGreaterThan(300);expect(odd).toBeLessThan(n*.01);
  for(const kind of WARMUP_SHUFFLE){expect(counts[kind]/n,kind).toBeGreaterThan(.12);expect(counts[kind]/n,kind).toBeLessThan(.35);}
  expect(mixed.TTP??0).toBe(0);
 },120000);
 it('keeps the mixed checksum and has its own personal best',()=>{
  expect(run({...DEFAULT_WARMUP_OPTIONS,motion:'mixed'})).toBe('40587959c5d90403');
  const key=(exercise:WarmupOptions)=>exerciseBestKey({weapon:'rifleA',settings:DEFAULT_SETTINGS,sessionOptions:{exercise}});
  for(const motion of ['mixed','feint'] as const)expect(key({...DEFAULT_WARMUP_OPTIONS,motion:'shuffle'})).not.toBe(key({...DEFAULT_WARMUP_OPTIONS,motion}));
 },60000);
 it('replays a shuffled minute with a firing player and verifies it',async()=>{
  const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:{...DEFAULT_WARMUP_OPTIONS,motion:'shuffle'}});
  const recorder=new ReplayRecorder(s);s.running=true;
  for(let k=0;k<7200;k++)s.step(DT,{...emptyInput(),fire:k%30<2});
  expect((await new ReplayPlayer(recorder.finish()!).verify()).passed).toBe(true);
 },60000);
});

import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS,validateExerciseOptions,type WarmupOptions} from '../training/exercises/types';
import {exerciseBestKey} from '../training/exercises/personalBest';
import {simulationChecksum} from '../engine/replay/integrity';
import {ARSENAL_SIMULATION_RULES} from '../engine/simulation/rules';
import {CROUCH_STANCE_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {MOTION_LABELS,exerciseOptions} from '../ui/ExerciseTraining';

// 13.09 content: a warm-up run used one motion for the whole minute, so after the first crossing the player knew
// what every target would do. A mixed run draws each crossing's motion (straight, stop, turn back or chain) with
// equal chances. The draw happens only for mixed runs, and a crossing now starts with no pending stop or turn, which
// only a mixed run can meet; the other motions replay with the same checksums as before.
const DT=1/120;
type Kind='straight'|'stop'|'reverse'|'chain'|'?';
/** Each crossing classified by its velocity turns and its standing pauses (under 0.05 m/s for 0.12 s or more). */
function kinds(exercise:WarmupOptions,seed:number,fire=false){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise});s.running=true;
 const out:Kind[]=[];let on=false,dir=0,turns=0,pauses=0,still=-1,moved=false;
 const kind=():Kind=>turns===0&&pauses===0?'straight':turns===0&&pauses===1?'stop':turns===2&&pauses===0?'reverse':turns===2&&pauses===2?'chain':'?';
 for(let k=0;k<7200;k++){s.step(DT,{...emptyInput(),fire:fire&&k%30<2});const t=s.targets[0],v=t.velocity.x;
  if(t.active){if(!on){on=true;dir=0;turns=0;pauses=0;still=-1;moved=false;}
   if(Math.abs(v)>.3){if(dir&&Math.sign(v)!==dir)turns++;dir=Math.sign(v);moved=true;}
   if(moved&&Math.abs(v)<.05){if(still<0)still=s.time;}else if(still>=0){if(s.time-still>=.12)pauses++;still=-1;}}
  else if(on){on=false;out.push(kind());}}
 return{kinds:out,simulation:s};
}
// Pinned under arsenal-v14 on the field-agent-9 body: the checksum records the rules label and the body version
// (air-control-v15 changes only air movement; exercises do not use the field-agent-10 duel push).
const run=(exercise:WarmupOptions)=>{const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise},ARSENAL_SIMULATION_RULES,
 CROUCH_STANCE_FIELD_GEOMETRY);s.running=true;
 for(let k=0;k<7200;k++)s.step(DT,{...emptyInput(),fire:k%30<2});return simulationChecksum(s);};
describe('13.09 warm-up mixed crossings',()=>{
 it('validates the motion and lists it in the setup',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'mixed'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'mixed'});
  expect(MOTION_LABELS.mixed).toBeTruthy();
  expect(exerciseOptions('warmup',{window:0,turn:0,exposure:0,distance:'standard',size:'standard',cue:'front',spread:'lane',
   pace:'standard',motion:'mixed'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'mixed'});
 });
 it('every crossing is one of the four motions, and all four come up in about equal shares',()=>{
  const all:Kind[]=[];
  for(const seed of [1,2,3,4,5,6])for(const pace of ['slow','fast'] as const){
   const {kinds:k}=kinds({...DEFAULT_WARMUP_OPTIONS,pace,motion:'mixed'},seed);expect(k.slice(0,-1)).not.toContain('?');all.push(...k.slice(0,-1));
   // A minute of one motion only would be no mix.
   expect(new Set(k).size,`${seed} ${pace}`).toBeGreaterThanOrEqual(3);}
  for(const kind of ['straight','stop','reverse','chain'] as const){const share=all.filter(x=>x===kind).length/all.length;
   expect(share,kind).toBeGreaterThan(.15);expect(share,kind).toBeLessThan(.35);}
 },60000);
 it('crossings stay whole when targets are shot early (no stale stop or turn)',()=>{
  const {kinds:k}=kinds({...DEFAULT_WARMUP_OPTIONS,motion:'mixed'},9,true);expect(k.length).toBeGreaterThan(10);
 });
 it('the other motions keep their checksums and the mix has its own personal best',()=>{
  // Taken on the code before the mixed motion (60 s, firing every quarter second). 13.10: retaken for the
  // field-agent-9 body version, which the checksum names, and again for its footwork (the legs, which can be hit, step differently).
  expect(run(DEFAULT_WARMUP_OPTIONS)).toBe('9b3b761097c33dd0');
  expect(run({...DEFAULT_WARMUP_OPTIONS,motion:'stop'})).toBe('ec64d5a72df8f959');
  expect(run({...DEFAULT_WARMUP_OPTIONS,motion:'reverse'})).toBe('dbacb2216b9e56d7');
  expect(run({...DEFAULT_WARMUP_OPTIONS,motion:'chain'})).toBe('9c67e0bca13858ba');
  const key=(exercise:WarmupOptions)=>exerciseBestKey({weapon:'rifleA',settings:DEFAULT_SETTINGS,sessionOptions:{exercise}});
  for(const motion of ['stop','reverse','chain'] as const)
   expect(key({...DEFAULT_WARMUP_OPTIONS,motion:'mixed'})).not.toBe(key({...DEFAULT_WARMUP_OPTIONS,motion}));
 },60000);
 it('replays a mixed minute with a firing player and verifies it',async()=>{
  const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:{...DEFAULT_WARMUP_OPTIONS,motion:'mixed'}});
  const recorder=new ReplayRecorder(s);s.running=true;
  for(let k=0;k<7200;k++)s.step(DT,{...emptyInput(),fire:k%30<2});
  expect((await new ReplayPlayer(recorder.finish()!).verify()).passed).toBe(true);
 });
});

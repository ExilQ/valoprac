import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS,WARMUP_CHAIN,WARMUP_STOP,validateExerciseOptions,type WarmupOptions} from '../training/exercises/types';
import {exerciseBestKey} from '../training/exercises/personalBest';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {MOTION_LABELS,exerciseOptions} from '../ui/ExerciseTraining';

// 13.09 content: a warm-up crossing changed only once (one stop since 13.07, or one turn back), so it never
// trained a target that strings changes together the way a strafing opponent does. A chained crossing stops on
// the near half of the lane, turns back on the far half, settles where the step back ends and runs on across.
// Its draws happen only for chained runs, so the other motions, personal bests and replays are unchanged.
const DT=1/120;
type Pause={x:number;seconds:number};
type Crossing={time:number;reversals:number;turns:number[];pauses:Pause[];entry:number;exit:number};
function crossings(exercise:WarmupOptions,seed=7){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise});s.running=true;
 const out:Crossing[]=[];let c:Crossing|null=null,start=0,dir=0,still=-1,moved=false;
 for(let k=0;k<7200;k++){s.step(DT,emptyInput());const t=s.targets[0],v=t.velocity.x;
  if(t.active){if(!c){c={time:0,reversals:0,turns:[],pauses:[],entry:t.position.x,exit:0};start=s.time;dir=0;still=-1;moved=false;}
   if(Math.abs(v)>.3){if(dir&&Math.sign(v)!==dir){c.reversals++;c.turns.push(t.position.x);}dir=Math.sign(v);moved=true;}
   // A pause is a stretch at walking-pace zero (under 0.05 m/s) after the crossing has started moving.
   if(moved&&Math.abs(v)<.05){if(still<0)still=s.time;}
   else if(still>=0){if(s.time-still>=.12)c.pauses.push({x:t.position.x,seconds:s.time-still});still=-1;}
   c.exit=t.position.x;}
  else if(c){c.time=s.time-start;out.push(c);c=null;}}
 // The minute's end cuts the last crossing short.
 return out.slice(0,-1);
}
describe('13.09 warm-up chained crossing',()=>{
 it('validates the motion and keeps the other motions as stored',()=>{
  expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'chain'})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'chain'});
  for(const motion of ['stop','reverse'] as const)
   expect(validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion})).toEqual({...DEFAULT_WARMUP_OPTIONS,motion});
  expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,motion:'chains'})).toThrow();
 });
 for(const pace of ['slow','standard','fast'] as const)it(`${pace}: every crossing stops, turns back, settles and runs on across`,()=>{
  const runs=crossings({...DEFAULT_WARMUP_OPTIONS,...(pace==='standard'?{}:{pace}),motion:'chain'});
  expect(runs.length).toBeGreaterThan(10);
  for(const c of runs){const side=Math.sign(c.entry);
   expect(c.reversals).toBe(2);expect(c.pauses.length).toBe(2);
   const [stop,settle]=c.pauses,[turn,back]=c.turns;
   // The stop is on the half the crossing started from; braking carries it up to 0.4 m on.
   expect(stop.x*side).toBeGreaterThan(WARMUP_CHAIN.minimumOffset-.45);expect(stop.x*side).toBeLessThan(WARMUP_CHAIN.maximumOffset);
   // Braking takes part of each hold: 0.17-0.47 s standing still at the three paces.
   expect(stop.seconds).toBeGreaterThan(WARMUP_STOP.minimumSeconds-.2);
   // The turn back is on the far half.
   expect(turn*side).toBeLessThan(-WARMUP_CHAIN.minimumOffset+.05);
   // The settle comes at the second turn, where the step back ends.
   expect(Math.abs(settle.x-back)).toBeLessThan(.3);
   expect(settle.seconds).toBeGreaterThan(WARMUP_CHAIN.minimumSettle-.2);
   expect(Math.sign(c.exit)).toBe(-side);}
 });
 it('other motions keep their crossings and the chain has its own personal best',()=>{
  expect(crossings({...DEFAULT_WARMUP_OPTIONS,motion:'reverse'},3).every(c=>c.reversals===2&&c.pauses.length===0)).toBe(true);
  expect(crossings({...DEFAULT_WARMUP_OPTIONS,motion:'stop'},3).every(c=>c.reversals===0&&c.pauses.length===1)).toBe(true);
  const key=(exercise:WarmupOptions)=>exerciseBestKey({weapon:'rifleA',settings:DEFAULT_SETTINGS,sessionOptions:{exercise}});
  for(const motion of ['stop','reverse'] as const)
   expect(key({...DEFAULT_WARMUP_OPTIONS,motion:'chain'})).not.toBe(key({...DEFAULT_WARMUP_OPTIONS,motion}));
 });
 it('replays a chained minute with a firing player and verifies it',async()=>{
  const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:{...DEFAULT_WARMUP_OPTIONS,motion:'chain'}});
  const recorder=new ReplayRecorder(s);s.running=true;
  for(let k=0;k<7200;k++)s.step(DT,{...emptyInput(),fire:k%30<2});
  expect((await new ReplayPlayer(recorder.finish()!).verify()).passed).toBe(true);
 });
 it('the setup lists the chain and passes it on',()=>{
  expect(MOTION_LABELS.chain).toBeTruthy();
  const options=exerciseOptions('warmup',{window:0,turn:0,exposure:0,distance:'standard',size:'standard',cue:'front',spread:'lane',
   pace:'standard',motion:'chain'});
  expect(options).toEqual({...DEFAULT_WARMUP_OPTIONS,motion:'chain'});
 });
});

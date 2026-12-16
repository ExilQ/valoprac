import {describe,it,expect} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_FLASH_OPTIONS,FLASH_SIDE_CUE_DEGREES,FLASH_SIDE_MINIMUM_TURN_DEGREES,validateExerciseOptions,type FlashCue,type FlashOptions} from '../training/exercises/types';
import {flashCueTitle} from '../ui/ExerciseTraining';

const DT=1/120,SIDE:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'side'};
function simulation(options:FlashOptions){return new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:options});}
/** Which side of the start view a cue is on: +1 left, -1 right (the yaw that turns towards it). */
function cueSide(cue:FlashCue){const v=cue.initialDirection,s=cue.sourceDirection!;return v.z*s.x-v.x*s.z<0?-1:1;}
/** Runs the 60 s task and turns `degrees` 0.25 s after each cue; away=true turns away from a side cue. */
function run(options:FlashOptions,degrees:number,away:boolean){
 const s=simulation(options),recorder=new ReplayRecorder(s);s.running=true;let turned=0;
 const counts=s.settings.sensitivity*s.settings.degreesPerCount;
 for(let n=0;n<7200;n++){const cue=s.exercise!.currentCue;
  if(cue&&cue.id!==turned&&s.time-cue.cueTime>=.25-1e-9){
   const towards=cue.sourceDirection?cueSide(cue):1;
   // look(-x) raises yaw by x degrees (turns left).
   s.look(-(away?-towards:towards)*degrees/counts,0);turned=cue.id;}
  s.step(DT,emptyInput());}
 return {s,recorder,report:s.exercise!.snapshot()};
}

describe('13.07 flash task side cue',()=>{
 it('stores the front cue without a key and accepts only front or side',()=>{
  expect(validateExerciseOptions(DEFAULT_FLASH_OPTIONS)).toEqual(DEFAULT_FLASH_OPTIONS);
  expect(validateExerciseOptions({...DEFAULT_FLASH_OPTIONS,cueDirection:'front'})).toEqual(DEFAULT_FLASH_OPTIONS);
  expect(validateExerciseOptions(SIDE)).toEqual(SIDE);
  expect(()=>validateExerciseOptions({...DEFAULT_FLASH_OPTIONS,cueDirection:'sideways' as never})).toThrow();
  // A side cue starts 60° away: a threshold under 80° would pass with almost no turn.
  expect(FLASH_SIDE_MINIMUM_TURN_DEGREES).toBe(80);
  expect(()=>validateExerciseOptions({...SIDE,turnThresholdDegrees:75})).toThrow();
  expect(validateExerciseOptions({...SIDE,turnThresholdDegrees:80})).toMatchObject({turnThresholdDegrees:80,cueDirection:'side'});
 });

 it('does not count a side cue without a turn at the lowest threshold',()=>{
  const {report}=run({...SIDE,turnThresholdDegrees:80},0,true);
  expect(report.score).toBe(0);expect(report.flash!.events.every(e=>e.success===false&&e.movementOnset===null&&e.maximumTurnDegrees<61)).toBe(true);
 });

 it('keeps the front task identical, so earlier flash runs and replays are unchanged',()=>{
  const a=run(DEFAULT_FLASH_OPTIONS,110,true),b=run({...DEFAULT_FLASH_OPTIONS,cueDirection:'front'} as FlashOptions,110,true);
  expect(a.report).toEqual(b.report);
  expect(a.report.flash!.events.every(e=>!('sourceDirection' in e))).toBe(true);
  expect(a.s.exercise!.integrityState()).toEqual(b.s.exercise!.integrityState());
 });

 it('places side cues 60° left or right at eye height and succeeds on a short turn away',async()=>{
  const {s,recorder,report}=run(SIDE,45,true),events=report.flash!.events;
  expect(report.completed).toBe(true);expect(events.length).toBeGreaterThan(20);
  const sides=new Set(events.map(cueSide));expect(sides).toEqual(new Set([1,-1]));
  for(const e of events){
   const v=e.initialDirection,d=e.sourceDirection!,angle=Math.acos(v.x*d.x+v.y*d.y+v.z*d.z)*180/Math.PI;
   expect(angle).toBeCloseTo(FLASH_SIDE_CUE_DEGREES,6);expect(d.y).toBe(0);
   expect(e.source.x-d.x*6).toBeCloseTo(0,10);expect(e.source.z-d.z*6).toBeCloseTo(5,10);
   expect(e.success).toBe(true);expect(e.maximumTurnDegrees).toBeGreaterThanOrEqual(100);
   expect(e.movementOnset!-e.cueTime).toBeGreaterThanOrEqual(.25-1e-8);
  }
  expect(s.movement.position.toArray()).toEqual([0,0,5]);
  const verified=await new ReplayPlayer(recorder.finish()!).verify();expect(verified.passed).toBe(true);
 },30000);

 it('does not count a turn towards the cue, even one past the front threshold',()=>{
  // 110° towards a cue 60° away leaves the view 50° from it: the front task would count 110° as a success.
  const {report}=run(SIDE,110,false);
  expect(report.score).toBe(0);expect(report.flash!.failures).toBeGreaterThan(20);
  expect(report.flash!.events.every(e=>e.success===false&&e.movementOnset!==null&&e.maximumTurnDegrees<100)).toBe(true);
 });

 it('names the side and the way to turn in the cue banner',()=>{
  const ahead={x:0,y:0,z:-1};
  expect(flashCueTitle({initialDirection:ahead})).toBe('회피 신호 · 시야를 돌리세요');
  expect(flashCueTitle({initialDirection:ahead,sourceDirection:{x:.87,y:0,z:-.5}})).toBe('오른쪽 신호 · 왼쪽으로 돌리세요');
  expect(flashCueTitle({initialDirection:ahead,sourceDirection:{x:-.87,y:0,z:-.5}})).toBe('왼쪽 신호 · 오른쪽으로 돌리세요');
 });
});

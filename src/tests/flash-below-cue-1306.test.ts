import {describe,it,expect} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_FLASH_OPTIONS,EXERCISE_PROTOCOL,FLASH_BELOW_CLEARANCE_METERS,FLASH_BELOW_CUE_DEGREES,FLASH_MINIMUM_TURN_DEGREES,validateExerciseOptions,
 type FlashOptions} from '../training/exercises/types';
import {flashCueTitle} from '../ui/ExerciseTraining';

// 13.09: the flash task had no cue from below. At the 6 m cue distance a cue 40° under a level view sits
// 2.3 m below the floor, so a below cue is brought in until it is 0.3 m over the player's feet.
const DT=1/120,DEG=180/Math.PI;
/** 60 s run; 0.25 s after each cue the view turns `pitch` degrees (+ up); `start` sets the pitch between cues. */
function run(options:FlashOptions,pitch:number,start=0){
 const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:options}),recorder=new ReplayRecorder(s);s.running=true;
 const gain=s.settings.sensitivity*s.settings.degreesPerCount;let turned=0;
 const level=()=>{const off=s.viewPitch*DEG-start;if(Math.abs(off)>1e-6)s.look(0,off/gain);};level();
 for(let n=0;n<7200;n++){const cue=s.exercise!.currentCue;
  if(cue&&cue.id!==turned&&s.time-cue.cueTime>=.25-1e-9){s.look(0,-pitch/gain);turned=cue.id;}
  s.step(DT,emptyInput());if(!s.exercise!.currentCue)level();}
 return {s,recorder,report:s.exercise!.snapshot()};
}
describe('13.09 flash cues from below the view',()=>{
 const options:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'below',turnThresholdDegrees:60};
 it('stores the direction with a threshold at least 20° beyond the cue',()=>{
  expect(FLASH_MINIMUM_TURN_DEGREES.below).toBe(FLASH_BELOW_CUE_DEGREES+20);
  expect(validateExerciseOptions(options)).toMatchObject({cueDirection:'below',turnThresholdDegrees:60});
  expect(()=>validateExerciseOptions({...options,turnThresholdDegrees:55})).toThrow();
 });
 it('places each cue 40° under the view and over the floor, and counts a turn up, not down',async()=>{
  const up=run(options,30),down=run(options,-30);
  const floor=up.s.movement.position.y,eye=up.s.movement.eyeHeight;
  expect(up.report.flash!.events.length).toBeGreaterThan(20);
  for(const e of up.report.flash!.events){const v=e.initialDirection,d=e.sourceDirection!;
   expect(Math.acos(v.x*d.x+v.y*d.y+v.z*d.z)*DEG).toBeCloseTo(FLASH_BELOW_CUE_DEGREES,6);
   expect(e.source.y).toBeCloseTo(floor+FLASH_BELOW_CLEARANCE_METERS,6);
   expect(Math.hypot(e.source.x-up.s.movement.position.x,e.source.y-floor-eye,e.source.z-up.s.movement.position.z)).toBeLessThan(EXERCISE_PROTOCOL.flash.cueDistanceMeters);
   expect(e.success).toBe(true);}
  expect(up.report.score).toBeGreaterThan(20);expect(down.report.score).toBe(0);
  // Without a turn a below cue starts at 40°, under the lowest threshold of 60°.
  expect(run(options,0).report.score).toBe(0);
  expect((await new ReplayPlayer(up.recorder.finish()!).verify()).passed).toBe(true);
 },30000);
 it('keeps the full distance when the cue is over the floor anyway (view raised 60°)',()=>{
  const {s,report}=run(options,30,60),floor=s.movement.position.y;
  for(const e of report.flash!.events){expect(e.source.y).toBeGreaterThan(floor+FLASH_BELOW_CLEARANCE_METERS);
   const p=s.movement.position;expect(Math.hypot(e.source.x-p.x,e.source.y-floor-s.movement.eyeHeight,e.source.z-p.z)).toBeCloseTo(EXERCISE_PROTOCOL.flash.cueDistanceMeters,6);}
 },30000);
 it('tells the player to turn up or aside from a below cue',()=>{
  expect(flashCueTitle({initialDirection:{x:0,y:0,z:-1},sourceDirection:{x:0,y:-Math.sin(40/DEG),z:-Math.cos(40/DEG)}})).toBe('아래쪽 신호 · 위나 옆으로 돌리세요');
 });
});

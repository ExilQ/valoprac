import {describe,it,expect} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_FLASH_OPTIONS,FLASH_ABOVE_CUE_DEGREES,FLASH_MINIMUM_TURN_DEGREES,validateExerciseOptions,type FlashCue,type FlashOptions} from '../training/exercises/types';
import {flashCueTitle} from '../ui/ExerciseTraining';

// 13.07: besides front and side cues, the flash task has cues above the view and a mixed setting
// that draws front, left, right or above for each cue.
const DT=1/120,DEG=180/Math.PI;
type Place='front'|'left'|'right'|'above';
function place(cue:FlashCue):Place{const s=cue.sourceDirection,v=cue.initialDirection;
 if(!s)return 'front';if(Math.asin(s.y)-Math.asin(v.y)>20/DEG)return 'above';return v.z*s.x-v.x*s.z<0?'right':'left';}
/** Runs the 60 s task; 0.25 s after each cue `react` returns [yaw, pitch] degrees to turn (+yaw left, +pitch up). */
function run(options:FlashOptions,react:(p:Place)=>[number,number]){
 const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:options}),recorder=new ReplayRecorder(s);s.running=true;
 const gain=s.settings.sensitivity*s.settings.degreesPerCount,places:Place[]=[];let turned=0;
 for(let n=0;n<7200;n++){const cue=s.exercise!.currentCue;
  if(cue&&cue.id!==turned&&s.time-cue.cueTime>=.25-1e-9){const p=place(cue),[yaw,pitch]=react(p);places.push(p);s.look(-yaw/gain,-pitch/gain);turned=cue.id;}
  s.step(DT,emptyInput());
  // Level the view again between cues so every cue starts from the same pitch.
  if(!s.exercise!.currentCue&&Math.abs(s.viewPitch)>1e-9)s.look(0,s.viewPitch*DEG/gain);}
 return {s,recorder,places,report:s.exercise!.snapshot()};
}
const away=(p:Place):[number,number]=>p==='front'?[110,0]:p==='left'?[-45,0]:p==='right'?[45,0]:[0,-45];

describe('13.07 flash cues above the view and in mixed directions',()=>{
 it('stores each direction and keeps every threshold 20° beyond where its cue starts',()=>{
  expect(FLASH_MINIMUM_TURN_DEGREES).toEqual({front:60,side:80,above:60,below:60,mixed:80,all:80,behind:60,around:80});
  for(const cue of ['side','above','mixed'] as const)
   expect(validateExerciseOptions({...DEFAULT_FLASH_OPTIONS,cueDirection:cue})).toMatchObject({cueDirection:cue});
  expect(()=>validateExerciseOptions({...DEFAULT_FLASH_OPTIONS,cueDirection:'mixed',turnThresholdDegrees:75})).toThrow();
  expect(validateExerciseOptions({...DEFAULT_FLASH_OPTIONS,cueDirection:'above',turnThresholdDegrees:60})).toMatchObject({turnThresholdDegrees:60});
  expect(()=>validateExerciseOptions({...DEFAULT_FLASH_OPTIONS,cueDirection:'sideways' as never})).toThrow();
 });

 it('places above cues 40° over the view and counts a turn down, not up',()=>{
  const options:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'above',turnThresholdDegrees:60};
  const down=run(options,()=>[0,-30]),up=run(options,()=>[0,30]);
  expect(down.places.every(p=>p==='above')).toBe(true);
  for(const e of down.report.flash!.events){const v=e.initialDirection,d=e.sourceDirection!;
   expect(Math.acos(v.x*d.x+v.y*d.y+v.z*d.z)*DEG).toBeCloseTo(FLASH_ABOVE_CUE_DEGREES,6);expect(e.success).toBe(true);}
  expect(down.report.score).toBeGreaterThan(20);
  expect(up.report.score).toBe(0);
  // Without a turn an above cue starts at 40°, under the lowest threshold of 60°.
  expect(run(options,()=>[0,0]).report.score).toBe(0);
 });

 it('mixes front, left, right and above cues and scores only turns away from each',async()=>{
  const options:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'mixed',turnThresholdDegrees:80};
  const {recorder,places,report}=run(options,away);
  expect(new Set(places)).toEqual(new Set(['front','left','right','above']));
  expect(report.flash!.events.every(e=>e.success)).toBe(true);expect(report.score).toBeGreaterThan(20);
  const towards=run(options,p=>{const [y,x]=away(p);return p==='front'?[30,0]:[-y,-x];});
  expect(towards.report.score).toBe(0);
  expect((await new ReplayPlayer(recorder.finish()!).verify()).passed).toBe(true);
 },30000);

 it('tells the player to turn down or aside from an above cue',()=>{
  expect(flashCueTitle({initialDirection:{x:0,y:0,z:-1},sourceDirection:{x:0,y:Math.sin(40/DEG),z:-Math.cos(40/DEG)}})).toBe('위쪽 신호 · 아래나 옆으로 돌리세요');
 });
});

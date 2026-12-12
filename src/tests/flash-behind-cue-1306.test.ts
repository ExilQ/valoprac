import {describe,it,expect} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {simulationChecksum} from '../engine/replay/integrity';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {CLEARING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_FLASH_OPTIONS,FLASH_BEHIND_HOLD_DEGREES,FLASH_MINIMUM_TURN_DEGREES,validateExerciseOptions,type FlashCue,type FlashOptions} from '../training/exercises/types';
import {CUE_DIRECTION_LABELS,exerciseOptions,flashCueTitle} from '../ui/ExerciseTraining';

// 13.10 content: every flash cue asked for a turn, so the task never trained the other half of the call: a flash
// that pops behind you is already out of sight, and turning toward its sound only brings it into view and leaves
// the angle you hold. The front-and-behind setting draws a front cue (dodge it) or a cue behind (hold the view
// within 30° of where it was) for each cue.
const DT=1/120,DEG=180/Math.PI;
type Place='front'|'behind';
const place=(c:FlashCue):Place=>c.hold?'behind':'front';
/** Runs the 60 s task; 0.25 s after each cue `react` returns the yaw (degrees, + left) to turn. */
function run(options:FlashOptions,react:(p:Place)=>number,seed=DEFAULT_SETTINGS.seed){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise:options}),recorder=new ReplayRecorder(s);s.running=true;
 const gain=s.settings.sensitivity*s.settings.degreesPerCount,places:Place[]=[],cues:FlashCue[]=[];let turned=0;
 for(let n=0;n<7200;n++){const cue=s.exercise!.currentCue;
  if(cue&&cue.id!==turned&&s.time-cue.cueTime>=.25-1e-9){const p=place(cue);places.push(p);cues.push(structuredClone(cue));s.look(-react(p)/gain,0);turned=cue.id;}
  s.step(DT,emptyInput());}
 return {places,cues,recorder,report:s.exercise!.snapshot()};
}
const BEHIND:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'behind',turnThresholdDegrees:60};

describe('13.10 flash cues behind the player',()=>{
 it('validates the setting and lists it in the setup',()=>{
  expect(FLASH_MINIMUM_TURN_DEGREES.behind).toBe(60);expect(FLASH_BEHIND_HOLD_DEGREES).toBe(30);
  expect(validateExerciseOptions(BEHIND)).toEqual(BEHIND);
  expect(()=>validateExerciseOptions({...BEHIND,turnThresholdDegrees:55})).toThrow();
  expect(CUE_DIRECTION_LABELS.behind).toBe('앞뒤 판단 · 정면이면 돌리고 뒤쪽이면 버티기');
  expect(exerciseOptions('flash',{window:DEFAULT_FLASH_OPTIONS.responseWindowSeconds,turn:60,exposure:0,distance:'standard',size:'standard',
   cue:'behind',spread:'lane',pace:'standard',motion:'straight'})).toEqual(BEHIND);
 });

 it('draws front and behind cues about half each, behind cues level and 180° from the view',()=>{
  let front=0,behind=0;
  for(let seed=1;seed<=8;seed++){const {cues}=run(BEHIND,p=>p==='front'?110:0,seed);
   for(const c of cues){if(!c.hold){front++;expect(c.sourceDirection).toBeUndefined();expect(flashCueTitle(c)).toBe('회피 신호 · 시야를 돌리세요');continue;}
    behind++;const s=c.sourceDirection!,v=c.initialDirection;
    expect(Math.acos(Math.max(-1,s.x*v.x+s.y*v.y+s.z*v.z))*DEG).toBeCloseTo(180,4);expect(s.y).toBe(0);
    expect(flashCueTitle(c)).toBe('뒤쪽 신호 · 돌아보지 말고 버티세요');}}
  expect(front+behind).toBeGreaterThan(200);
  expect(front/(front+behind)).toBeGreaterThan(.4);expect(behind/(front+behind)).toBeGreaterThan(.4);
 },60000);

 it('scores a dodge in front and a hold behind, and fails a turn toward the cue behind',async()=>{
  // Right call every time: turn 110° from a front cue, stay put for one behind (a 20° flinch still holds).
  const right=run(BEHIND,p=>p==='front'?110:20),events=right.report.flash!.events;
  expect(new Set(right.places)).toEqual(new Set(['front','behind']));
  expect(events.every(e=>e.success)).toBe(true);expect(right.report.score).toBeGreaterThan(20);
  // Held cues stay out of the turn timings: the mean onset is the front cues' 0.25 s (plus a tick).
  expect(right.report.flash!.meanOnsetSeconds).toBeCloseTo(.255,1);
  expect(events.filter(e=>e.hold).every(e=>e.completionTime===null&&e.maximumTurnDegrees<FLASH_BEHIND_HOLD_DEGREES)).toBe(true);
  expect((await new ReplayPlayer(right.recorder.finish()!).verify()).passed).toBe(true);
  const timeline=right.recorder.finish()!.events.map(e=>e.label);
  expect(timeline).toContain('뒤쪽 신호');expect(timeline).toContain('버티기 성공');
  // Turning every time scores only the front cues; never turning scores only the cues behind.
  const always=run(BEHIND,()=>110),never=run(BEHIND,()=>0);
  const count=(r:ReturnType<typeof run>,p:Place)=>r.places.filter(x=>x===p).length;
  expect(always.report.score).toBe(count(always,'front'));expect(never.report.score).toBe(count(never,'behind'));
  // A turn toward the cue behind fails it as it passes 30°, ending the cue early.
  const toward=run(BEHIND,p=>p==='front'?110:180),failed=toward.report.flash!.events.filter(e=>e.hold);
  expect(failed.length).toBeGreaterThan(5);
  for(const e of failed){expect(e.success).toBe(false);expect(e.completionTime!-e.cueTime).toBeLessThan(.27);}
  expect(toward.recorder.finish()!.events.map(e=>e.label)).toContain('돌아봄');
 },60000);

 it('leaves the full mix replaying as before',()=>{
  const o:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'all',turnThresholdDegrees:80};
  const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:o},CURRENT_SIMULATION_RULES,CLEARING_FIELD_GEOMETRY);s.running=true;
  for(let k=0;k<7200;k++){if(k%240===60)s.look(300,0);s.step(DT,emptyInput());}
  expect(simulationChecksum(s)).toBe('ac498a73bfa12d47');
 },30000);
});

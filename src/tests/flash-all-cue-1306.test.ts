import {describe,it,expect} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {simulationChecksum} from '../engine/replay/integrity';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {CLEARING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_FLASH_OPTIONS,FLASH_MINIMUM_TURN_DEGREES,validateExerciseOptions,type FlashCue,type FlashOptions} from '../training/exercises/types';
import {CUE_DIRECTION_LABELS,exerciseOptions} from '../ui/ExerciseTraining';

// 13.10 content: the mixed setting drew front, side and above cues but never below, so a player who wanted every
// direction in one minute had to run the below task on its own. The full mix draws front, left or right, above and
// below. The draw happens only for this setting; the other directions replay with the same checksums as before.
const DT=1/120,DEG=180/Math.PI;
type Place='front'|'left'|'right'|'above'|'below';
function place(cue:FlashCue):Place{const s=cue.sourceDirection,v=cue.initialDirection;
 if(!s)return 'front';const lift=Math.asin(s.y)-Math.asin(v.y);
 if(lift>20/DEG)return 'above';if(lift<-20/DEG)return 'below';return v.z*s.x-v.x*s.z<0?'right':'left';}
/** Runs the 60 s task; 0.25 s after each cue `react` returns [yaw, pitch] degrees to turn (+yaw left, +pitch up). */
function run(options:FlashOptions,react:(p:Place)=>[number,number],seed=DEFAULT_SETTINGS.seed){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise:options}),recorder=new ReplayRecorder(s);s.running=true;
 const gain=s.settings.sensitivity*s.settings.degreesPerCount,places:Place[]=[];let turned=0;
 for(let n=0;n<7200;n++){const cue=s.exercise!.currentCue;
  if(cue&&cue.id!==turned&&s.time-cue.cueTime>=.25-1e-9){const p=place(cue),[yaw,pitch]=react(p);places.push(p);s.look(-yaw/gain,-pitch/gain);turned=cue.id;}
  s.step(DT,emptyInput());
  if(!s.exercise!.currentCue&&Math.abs(s.viewPitch)>1e-9)s.look(0,s.viewPitch*DEG/gain);}
 return {places,recorder,report:s.exercise!.snapshot()};
}
const away=(p:Place):[number,number]=>p==='front'?[110,0]:p==='left'?[-45,0]:p==='right'?[45,0]:p==='above'?[0,-45]:[0,45];
const ALL:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'all',turnThresholdDegrees:80};

describe('13.10 flash full-mix cue direction',()=>{
 it('validates the setting with the side threshold and lists it in the setup',()=>{
  expect(FLASH_MINIMUM_TURN_DEGREES.all).toBe(80);
  expect(validateExerciseOptions(ALL)).toEqual(ALL);
  expect(()=>validateExerciseOptions({...ALL,turnThresholdDegrees:75})).toThrow();
  expect(CUE_DIRECTION_LABELS.all).toBeTruthy();
  expect(exerciseOptions('flash',{window:DEFAULT_FLASH_OPTIONS.responseWindowSeconds,turn:80,exposure:0,distance:'standard',size:'standard',
   cue:'all',spread:'lane',pace:'standard',motion:'straight'})).toEqual(ALL);
 });

 it('draws all five places in about equal shares',()=>{
  const all:Place[]=[];for(let seed=1;seed<=12;seed++)all.push(...run(ALL,away,seed).places);
  const count=(p:Place)=>all.filter(x=>x===p).length;
  expect(all.length).toBeGreaterThan(200);
  for(const p of ['front','left','right','above','below'] as const)expect(count(p)/all.length).toBeGreaterThan(.13);
  for(const p of ['front','above','below'] as const)expect(count(p)/all.length).toBeLessThan(.27);
  expect((count('left')+count('right'))/all.length).toBeGreaterThan(.32);
 },60000);

 it('scores every cue turned away from and none without a turn',async()=>{
  const {recorder,report,places}=run(ALL,away);
  expect(new Set(places)).toEqual(new Set(['front','left','right','above','below']));
  expect(report.flash!.events.every(e=>e.success)).toBe(true);expect(report.score).toBeGreaterThan(20);
  expect(run(ALL,()=>[0,0]).report.score).toBe(0);
  expect((await new ReplayPlayer(recorder.finish()!).verify()).passed).toBe(true);
 },30000);

 it('leaves the other directions replaying as before',()=>{
  const sums:Record<string,string>={};
  for(const c of ['front','side','above','below','mixed'] as const){
   const o:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:c,turnThresholdDegrees:c==='side'||c==='mixed'?80:60};
   // Pinned on the field-agent-8 body (the checksum records the body version; exercises do not use the duel push).
   const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:o},CURRENT_SIMULATION_RULES,CLEARING_FIELD_GEOMETRY);s.running=true;
   for(let k=0;k<7200;k++){if(k%240===60)s.look(300,0);s.step(DT,emptyInput());}
   sums[c]=simulationChecksum(s);}
  expect(sums).toEqual({front:'784757484bcc4122',side:'444529ceb08098f0',above:'226138cac8c14630',below:'01fdb195cea06ff3',mixed:'763f5da56a7650cf'});
 },30000);
});

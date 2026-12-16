import {describe,it,expect} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {simulationChecksum} from '../engine/replay/integrity';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {CLEARING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_FLASH_OPTIONS,FLASH_BELOW_CLEARANCE_METERS,FLASH_MINIMUM_TURN_DEGREES,validateExerciseOptions,type FlashCue,type FlashOptions} from '../training/exercises/types';
import {CUE_DIRECTION_LABELS,exerciseOptions,flashCueTitle} from '../ui/ExerciseTraining';

// 13.13 (C47): the full mix (front, sides, above, below) never drew a cue behind, and the front-and-behind setting only
// a front cue or one behind, so no setting asked for both calls at once: dodge a cue you can see, hold on one behind.
// The all-around setting draws front, left, right, above, below or behind, a sixth each.
const DT=1/120,DEG=180/Math.PI;
const AROUND:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'around',turnThresholdDegrees:80};
const angle=(a:{x:number,y:number,z:number},b:{x:number,y:number,z:number})=>Math.acos(Math.max(-1,Math.min(1,a.x*b.x+a.y*b.y+a.z*b.z)))*DEG;
type Cue=FlashCue&{source:{x:number,y:number,z:number}};
type Place='front'|'left'|'right'|'above'|'below'|'behind';
const place=(c:FlashCue):Place=>{const t=flashCueTitle(c);
 return t.startsWith('뒤쪽')?'behind':t.startsWith('위쪽')?'above':t.startsWith('아래쪽')?'below':t.startsWith('왼쪽')?'left':t.startsWith('오른쪽')?'right':'front';};
/** The right call: dodge a visible cue (yaw and pitch away, degrees), flinch 20° on a cue behind. */
const RIGHT:Record<Place,[number,number]>={front:[110,0],left:[-45,0],right:[45,0],above:[0,-50],below:[0,50],behind:[20,0]};
/** 0.25 s after each cue `react` turns the view; `level` brings the pitch back to the horizon between cues. */
function run(react:(p:Place)=>[number,number],seed=DEFAULT_SETTINGS.seed,level=true){
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise:AROUND}),recorder=new ReplayRecorder(s);s.running=true;
 const gain=s.settings.sensitivity*s.settings.degreesPerCount,cues:Cue[]=[],places:Place[]=[];let turned=0;
 for(let n=0;n<7200;n++){const cue=s.exercise!.currentCue as Cue|null;
  if(cue&&cue.id!==turned&&s.time-cue.cueTime>=.25-1e-9){turned=cue.id;cues.push(structuredClone(cue));const p=place(cue),[yaw,pitch]=react(p);
   places.push(p);s.look(-yaw/gain,-pitch/gain);}
  if(level&&!s.exercise!.currentCue&&Math.abs(s.viewPitch)>1e-9)s.look(0,s.viewPitch*DEG/gain);
  s.step(DT,emptyInput());}
 return {cues,places,recorder,floor:s.movement.position.y,report:s.exercise!.snapshot()};
}
describe('13.13 flash cues from all around',()=>{
 it('validates the setting and lists it in the setup',()=>{
  expect(FLASH_MINIMUM_TURN_DEGREES.around).toBe(80);expect(validateExerciseOptions(AROUND)).toEqual(AROUND);
  expect(()=>validateExerciseOptions({...AROUND,turnThresholdDegrees:75})).toThrow();
  expect(CUE_DIRECTION_LABELS.around).toBe('전방위 · 앞·좌우·위·아래는 돌리고 뒤쪽은 버티기');
  expect(exerciseOptions('flash',{window:DEFAULT_FLASH_OPTIONS.responseWindowSeconds,turn:80,exposure:0,distance:'standard',size:'standard',
   cue:'around',spread:'lane',pace:'standard',motion:'straight'})).toEqual(AROUND);
 });
 it('draws all six directions; a cue behind starts straight behind the view, even a pitched one, and over the floor',async()=>{
  const counts:Record<string,number>={};let pitchedBehind=0;
  for(let seed=1;seed<=8;seed++){const {cues,places,floor}=run(p=>RIGHT[p],seed,seed%2===0);
   for(const [i,c] of cues.entries()){counts[places[i]]=(counts[places[i]]??0)+1;
    expect(c.source.y-floor).toBeGreaterThan(FLASH_BELOW_CLEARANCE_METERS-1e-6);
    if(!c.hold)continue;expect(places[i]).toBe('behind');
    expect(angle(c.initialDirection,c.sourceDirection!)).toBeCloseTo(180,4);
    if(Math.abs(Math.asin(c.initialDirection.y)*DEG)>20)pitchedBehind++;}}
  const total=Object.values(counts).reduce((a,b)=>a+b,0);expect(total).toBeGreaterThan(200);
  // A view left near the 85° pitch limit takes its above or below cue from the other side (as in the full mix).
  for(const p of ['front','behind'] as const)expect(counts[p]/total,p).toBeGreaterThan(.1),expect(counts[p]/total,p).toBeLessThan(.25);
  for(const p of ['above','below'] as const)expect(counts[p]/total,p).toBeGreaterThan(.07);
  expect((counts.above+counts.below)/total).toBeGreaterThan(.25);expect((counts.above+counts.below)/total).toBeLessThan(.42);
  if(process.env.OUT)(await import('node:fs')).writeFileSync(process.env.OUT,JSON.stringify({total,counts,pitchedBehind}));
  expect((counts.left+counts.right)/total).toBeGreaterThan(.25);expect((counts.left+counts.right)/total).toBeLessThan(.42);
  expect(pitchedBehind).toBeGreaterThan(3);
 },60000);
 it('scores the right call on every cue, and only that call',async()=>{
  const right=run(p=>RIGHT[p]),events=right.report.flash!.events;
  expect(new Set(right.places).size).toBe(6);expect(events.every(e=>e.success)).toBe(true);expect(right.report.score).toBeGreaterThan(25);
  expect((await new ReplayPlayer(right.recorder.finish()!).verify()).passed).toBe(true);
  // Dodging every cue (turning 110° from the one behind as well) fails the cues behind; never turning scores only them.
  const always=run(p=>p==='behind'?[110,0]:RIGHT[p]),never=run(()=>[0,0]);
  const count=(r:ReturnType<typeof run>,p:Place)=>r.places.filter(x=>x===p).length;
  expect(always.report.score).toBe(always.places.length-count(always,'behind'));expect(count(always,'behind')).toBeGreaterThan(3);
  expect(never.report.score).toBe(count(never,'behind'));
 },60000);
 it('leaves the full mix and the front-and-behind setting replaying as before',()=>{
  const check=(cue:'all'|'behind',turn:number)=>{const o:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:cue,turnThresholdDegrees:turn};
   const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:o},CURRENT_SIMULATION_RULES,CLEARING_FIELD_GEOMETRY);s.running=true;
   for(let k=0;k<7200;k++){if(k%240===60)s.look(300,0);s.step(DT,emptyInput());}return simulationChecksum(s);};
  expect(check('all',80)).toBe('ac498a73bfa12d47');expect(check('behind',60)).toBe(BEHIND_CHECKSUM);
 },30000);
});
const BEHIND_CHECKSUM='07547c3e29a4fa5c';

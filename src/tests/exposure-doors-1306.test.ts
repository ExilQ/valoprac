import {describe,it,expect} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {LEVEL_IDS,LEVEL_SPECS} from '../config/tactical';
import {LEVELS,visibleBetween} from '../engine/tactical/levels';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_WARMUP_OPTIONS,EXPOSURE_ENTRIES,validateExerciseOptions} from '../training/exercises/types';
import {entryLayout} from '../training/exercises/entries';
import {exerciseOptions} from '../ui/ExerciseTraining';

// 13.11 content (C32): every one-minute task ran on the free range. An exposure run can now take a focused map:
// the player stands between its first two doors and each target shows behind the left or right one.
const DT=1/120,DEG=180/Math.PI,HALF_VIEW=103/2;
function aimAtHead(s:Simulation){
 const t=s.targets[0],head=t.headPosition(new Vector3()),d=head.sub(s.movement.position).sub(new Vector3(0,s.movement.eyeHeight,0));
 const yaw=Math.atan2(-d.x,-d.z),pitch=Math.atan2(d.y,Math.hypot(d.x,d.z)),gain=s.settings.sensitivity*s.settings.degreesPerCount;
 s.look(-(yaw-s.viewYaw)*DEG/gain,-(pitch-s.viewPitch)*DEG/gain);
}
const run=(map:typeof LEVEL_IDS[number])=>new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:{...DEFAULT_EXPOSURE_OPTIONS,map}});

describe('exposure between two doors',()=>{
 it('validates the map option and keeps the range runs as they were',()=>{
  expect(validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,map:'mid'})).toEqual({...DEFAULT_EXPOSURE_OPTIONS,map:'mid'});
  for(const map of ['range','complex','bunny',3])expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,map})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,map:'mid',spread:'wide'})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,map:'mid',distance:'close'})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,map:'mid'})).toThrow();
  const base={window:.8,turn:100,exposure:.9,distance:'close' as const,size:'standard' as const,cue:'front' as const,spread:'wide' as const,pace:'standard' as const,motion:'straight' as const};
  // The setup leaves the band and the arc out of a map run, and adds no key to a range run.
  expect(exerciseOptions('exposure',{...base,place:'tower'})).toEqual({...DEFAULT_EXPOSURE_OPTIONS,map:'tower'});
  expect(exerciseOptions('exposure',{...base,place:'range'})).toEqual({...DEFAULT_EXPOSURE_OPTIONS,spread:'wide'});
  expect(Object.hasOwn(exerciseOptions('exposure',base),'map')).toBe(false);
 });
 it('starts on the map between the first two doors, without the map\'s own bots',()=>{
  for(const map of LEVEL_IDS){const s=run(map);
   expect(s.practiceMap).toBe(map);expect(s.angles).toBeNull();expect(s.defenders).toBeNull();expect(s.drill).toBeNull();
   expect(s.movement.position.x).toBeCloseTo(LEVEL_SPECS[map].width/2,9);expect(s.movement.position.z).toBeCloseTo(EXPOSURE_ENTRIES.standZ,9);
   expect(s.viewYaw).toBe(0);expect(s.snapshot().tactical).toBeUndefined();}
  // A range run still starts on the range.
  expect(new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:DEFAULT_EXPOSURE_OPTIONS}).practiceMap).toBe('range');
 });
 it('puts every spot inside the start view, in sight and on its own door\'s side',()=>{
  for(const map of LEVEL_IDS){const layout=entryLayout(map),eye={x:layout.stand.x,y:EXPOSURE_ENTRIES.eyeHeight,z:layout.stand.z};
   for(const [side,spots] of layout.entries.entries()){expect(spots.length).toBeGreaterThan(30);
    for(const p of spots){const yaw=Math.atan2(-(p.x-eye.x),-(p.z-eye.z))*DEG;
     expect(Math.abs(yaw)).toBeLessThan(HALF_VIEW-5);expect(Math.sign(yaw)).toBe(side===0?1:-1);
     expect(p.z).toBeLessThan(0);
     for(const h of EXPOSURE_ENTRIES.sightHeights)expect(visibleBetween(LEVELS[map].obstacles,eye,{x:p.x,y:p.y+h,z:p.z},CURRENT_SIMULATION_RULES)).toBe(true);}}}
 });
 it('shows targets behind both doors that a 0.3 s reaction kills, and replays',async()=>{
  for(const map of LEVEL_IDS){
   const s=run(map),r=new ReplayRecorder(s),stand=entryLayout(map).stand;s.running=true;let shownAt=-1,generation=-1;const sides=[0,0];
   for(let tick=0;tick<7200;tick++){const t=s.targets[0];
    if(t.active&&t.generation!==generation){generation=t.generation;shownAt=s.time;sides[t.position.x<stand.x?0:1]++;
     // It shows inside the view the player starts with.
     const yaw=Math.atan2(-(t.position.x-stand.x),-(t.position.z-stand.z))*DEG;expect(Math.abs(yaw)).toBeLessThan(HALF_VIEW-5);}
    const shoot=t.active&&shownAt>=0&&s.time-shownAt>=.3;if(shoot){aimAtHead(s);shownAt=-1;}
    s.step(DT,{...emptyInput(),fire:shoot,firePresses:shoot?1:0});}
   const report=s.exercise!.snapshot(),x=report.exposure!;
   expect(report.completed).toBe(true);expect(x.appearances).toBeGreaterThan(50);
   expect(report.score).toBeGreaterThanOrEqual(x.appearances-2);expect(x.headshots).toBe(report.score);
   expect(Math.min(...sides)).toBeGreaterThan(x.appearances*.3);
   const verified=await new ReplayPlayer(r.finish()!).verify();expect(verified.passed).toBe(true);expect(verified.score).toBe(report.score);}
 },120000);
});

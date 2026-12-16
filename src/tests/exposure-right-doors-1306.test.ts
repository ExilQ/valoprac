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

// 13.11 content (C33): a map exposure run stood only between the first two doors, where the third room shows a
// sliver 61-69 degrees aside, outside the view, so it never took a target. 'right' stands between the second and
// third doors, so the third room (raised on tower and multi, level on mid) is trained too.
const DT=1/120,DEG=180/Math.PI,HALF_VIEW=103/2;
type MapId=typeof LEVEL_IDS[number];
function aimAtHead(s:Simulation){
 const t=s.targets[0],head=t.headPosition(new Vector3()),d=head.sub(s.movement.position).sub(new Vector3(0,s.movement.eyeHeight,0));
 const yaw=Math.atan2(-d.x,-d.z),pitch=Math.atan2(d.y,Math.hypot(d.x,d.z)),gain=s.settings.sensitivity*s.settings.degreesPerCount;
 s.look(-(yaw-s.viewYaw)*DEG/gain,-(pitch-s.viewPitch)*DEG/gain);
}
const options=(map:MapId)=>({...DEFAULT_EXPOSURE_OPTIONS,map,doors:'right' as const});
const run=(map:MapId)=>new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:options(map)});
const room=(map:MapId,x:number)=>Math.round(x/LEVEL_SPECS[map].width);

describe('exposure between the right two doors',()=>{
 it('validates the doors option and keeps the first-pair runs as they were',()=>{
  expect(validateExerciseOptions(options('mid'))).toEqual(options('mid'));
  // The first pair is stored without the key; the key needs a map and only takes 'right'.
  for(const doors of ['left','middle',2,null])expect(()=>validateExerciseOptions({...options('mid'),doors})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_EXPOSURE_OPTIONS,doors:'right'})).toThrow();
  expect(()=>validateExerciseOptions({...DEFAULT_WARMUP_OPTIONS,doors:'right'})).toThrow();
  const base={window:.8,turn:100,exposure:.9,distance:'standard' as const,size:'standard' as const,cue:'front' as const,spread:'lane' as const,
   pace:'standard' as const,motion:'straight' as const};
  expect(exerciseOptions('exposure',{...base,place:'tower:right'})).toEqual(options('tower'));
  expect(exerciseOptions('exposure',{...base,place:'tower'})).toEqual({...DEFAULT_EXPOSURE_OPTIONS,map:'tower'});
  for(const map of LEVEL_IDS)expect(entryLayout(map,'left')).toBe(entryLayout(map));
 });
 it('starts between the second and third doors and shows targets in rooms two and three, in view and in sight',()=>{
  for(const map of LEVEL_IDS){const s=run(map),w=LEVEL_SPECS[map].width,layout=entryLayout(map,'right');
   expect(s.practiceMap).toBe(map);expect(s.angles).toBeNull();expect(s.defenders).toBeNull();expect(s.viewYaw).toBe(0);
   expect(s.movement.position.x).toBeCloseTo(1.5*w,9);expect(s.movement.position.z).toBeCloseTo(EXPOSURE_ENTRIES.standZ,9);
   const eye={x:layout.stand.x,y:EXPOSURE_ENTRIES.eyeHeight,z:layout.stand.z};
   for(const [side,spots] of layout.entries.entries()){expect(spots.length).toBeGreaterThan(30);
    for(const p of spots){expect(room(map,p.x)).toBe(side+1);const yaw=Math.atan2(-(p.x-eye.x),-(p.z-eye.z))*DEG;
     expect(Math.abs(yaw)).toBeLessThan(HALF_VIEW-5);expect(Math.sign(yaw)).toBe(side===0?1:-1);
     for(const h of EXPOSURE_ENTRIES.sightHeights)expect(visibleBetween(LEVELS[map].obstacles,eye,{x:p.x,y:p.y+h,z:p.z},CURRENT_SIMULATION_RULES)).toBe(true);}}
   // The third room's raised landing takes targets where the map has one.
   const raised=layout.entries[1].filter(p=>p.y>0).length;
   if(LEVEL_SPECS[map].heights[2]>0)expect(raised).toBeGreaterThan(10);else expect(raised).toBe(0);
   // The first pair never puts a target in the third room.
   expect(entryLayout(map).entries.flat().some(p=>room(map,p.x)===2)).toBe(false);}
 });
 it('shows targets behind both doors that a 0.3 s reaction kills, and replays',async()=>{
  for(const map of LEVEL_IDS){
   const s=run(map),r=new ReplayRecorder(s),stand=entryLayout(map,'right').stand;s.running=true;let shownAt=-1,generation=-1;const rooms=[0,0,0];
   for(let tick=0;tick<7200;tick++){const t=s.targets[0];
    if(t.active&&t.generation!==generation){generation=t.generation;shownAt=s.time;rooms[room(map,t.position.x)]++;
     const yaw=Math.atan2(-(t.position.x-stand.x),-(t.position.z-stand.z))*DEG;expect(Math.abs(yaw)).toBeLessThan(HALF_VIEW-5);}
    const shoot=t.active&&shownAt>=0&&s.time-shownAt>=.3;if(shoot){aimAtHead(s);shownAt=-1;}
    s.step(DT,{...emptyInput(),fire:shoot,firePresses:shoot?1:0});}
   const report=s.exercise!.snapshot(),x=report.exposure!;
   expect(report.completed).toBe(true);expect(x.appearances).toBeGreaterThan(50);
   expect(report.score).toBeGreaterThanOrEqual(x.appearances-2);expect(x.headshots).toBe(report.score);
   expect(rooms[0]).toBe(0);expect(Math.min(rooms[1],rooms[2])).toBeGreaterThan(x.appearances*.3);
   const verified=await new ReplayPlayer(r.finish()!).verify();expect(verified.passed).toBe(true);expect(verified.score).toBe(report.score);}
 },120000);
});

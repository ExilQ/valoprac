import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {WIDE_SWING_RUN_METERS} from '../training/modes/TapDrill';
import {FIELD_CHARACTER_GEOMETRY,PUSH_FIELD_GEOMETRY,usesDistinctBrakingDrills,type CharacterGeometryVersion} from '../engine/targets/characterProfile';

// C31: the braking mode's wide-swing drill and repeat-strafe drill scored exactly like any opposite-key brake,
// so a shoulder jiggle passed the wide swing and the same side every time passed the repeat drill. From
// field-agent-10 the wide swing counts runs of 1.5 m or more and the repeat drill asks for the other side each time.
const DT=1/120,DEG=180/Math.PI;
function aimAtHead(s:Simulation){
 const t=s.targets.find(o=>o.active)!,d=t.headPosition(new Vector3()).sub(s.movement.position).sub(new Vector3(0,s.movement.eyeHeight,0));
 const yaw=Math.atan2(-d.x,-d.z),pitch=Math.atan2(d.y,Math.hypot(d.x,d.z)),gain=s.settings.sensitivity*s.settings.degreesPerCount;
 s.look(-(yaw-s.viewYaw)*DEG/gain,-(pitch-s.viewPitch)*DEG/gain);
}
function session(version:CharacterGeometryVersion,drill:'wide'|'repeat'){
 const s=new Simulation('braking','rifleA',{...structuredClone(DEFAULT_SETTINGS),drill,behavior:'stationary',infiniteMagazine:true},{},CURRENT_SIMULATION_RULES,version);
 s.running=true;for(let n=0;n<60;n++)s.step(DT,emptyInput());return s;
}
/** Run to one side for `ticks`, tap the other key, then fire at a head once accurate. Returns the run measured. */
function attempt(s:Simulation,side:-1|1,ticks:number,tap=6){
 s.movement.position.x=0;s.movement.previous.copy(s.movement.position);
 for(let n=0;n<ticks;n++)s.step(DT,{...emptyInput(),strafe:side});
 for(let n=0;n<tap;n++)s.step(DT,{...emptyInput(),strafe:-side});const run=s.braking.runDistance;
 for(let n=0;n<120&&!s.movement.accurate;n++)s.step(DT,emptyInput());
 aimAtHead(s);const before=s.shots.length;
 for(let n=0;n<8&&s.shots.length===before;n++)s.step(DT,{...emptyInput(),fire:true,firePresses:1});
 for(let n=0;n<60;n++)s.step(DT,emptyInput());
 expect(s.shots.at(-1)!.hit).toBe('head');expect(s.shots.at(-1)!.brakingKind).toBe('opposite');
 return run!;
}

describe('C31: the wide-swing and repeat drills check what they name',()=>{
 it('is the current version; field-agent-9 replays keep the old scoring',()=>{
  expect(usesDistinctBrakingDrills(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesDistinctBrakingDrills(PUSH_FIELD_GEOMETRY)).toBe(false);
 });
 it('the wide swing counts a run of 1.5 m or more and not a shoulder jiggle',()=>{
  const s=session(FIELD_CHARACTER_GEOMETRY,'wide'),runs:number[]=[];
  for(const [side,ticks] of [[-1,120],[1,60],[-1,40],[1,30],[-1,20]] as const){const before=s.tap.stats.successes;runs.push(attempt(s,side,ticks));
   expect(s.tap.stats.successes-before,`${ticks} ticks, ${runs.at(-1)!.toFixed(2)} m`).toBe(Number(runs.at(-1)!>=WIDE_SWING_RUN_METERS));}
  expect(runs[0]).toBeGreaterThan(4.5);expect(runs[1]).toBeGreaterThan(1.8);expect(runs[3]).toBeLessThan(.8);
  expect(s.tap.stats).toMatchObject({attempts:5,successes:2});expect(s.tap.last).toContain('넓게');
 });
 it('the repeat drill asks for the other side each time',()=>{
  const s=session(FIELD_CHARACTER_GEOMETRY,'repeat'),counted:number[]=[];
  for(const side of [-1,-1,1,1,-1,1] as const){const before=s.tap.stats.successes;attempt(s,side,90);counted.push(s.tap.stats.successes-before);}
  expect(counted).toEqual([1,0,1,0,1,1]);expect(s.tap.stats.wrongDirection).toBe(2);
 });
 it('field-agent-9 still counts every brake in both drills',()=>{
  for(const drill of ['wide','repeat'] as const){const s=session(PUSH_FIELD_GEOMETRY,drill);
   // A tap held past the threshold: field-agent-9 reads shorter taps as neutral stops (C30).
   for(const [side,ticks] of [[-1,90],[-1,30],[-1,20]] as const)attempt(s,side,ticks,14);
   expect(s.tap.stats).toMatchObject({attempts:3,successes:3,wrongDirection:0});}
 });
});

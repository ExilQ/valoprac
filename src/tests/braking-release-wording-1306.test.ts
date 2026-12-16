import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {emptyInput,type Settings} from '../engine/types';
import {FIXED_DT} from '../engine/simulation/FixedClock';
import english from '../i18n/catalog.en.json';
import {FIELD_CHARACTER_GEOMETRY,FRESH_SPOTS_FIELD_GEOMETRY,usesReleaseBrakeWording,type CharacterGeometryVersion}
 from '../engine/targets/characterProfile';

// C36. The braking mode's key-release drill ("좌우 이동 → 키 해제 → 사격") counts only brakes made by letting the
// movement key go, yet a counted shot read "톡브레이킹 헤드샷 성공" (a tap brake), the line every tap drill shows.
// From field-agent-11 it reads "키 해제 제동 헤드샷 성공". The line is in the replay checksum (TapDrill.last), so
// field-agent-10 runs keep the old one; the counts are the same in both.
/** 20 s of one drill: run 40 ticks to alternating sides, brake (`release`, or a 4-tick tap the other way), fire once
 * the player is nearly still, with the crosshair on the nearest head. */
function drill(name:Settings['drill'],brake:'release'|'opposite',version:CharacterGeometryVersion){
 const s=new Simulation('braking','rifleA',{...structuredClone(DEFAULT_SETTINGS),duration:20,drill:name,practiceMap:'range'},{},CURRENT_SIMULATION_RULES,version);
 s.running=true;let phase=0,side=1,timer=0;const lines=new Set<string>();
 for(let i=0;i<2400&&s.running;i++){const input=emptyInput();
  const t=s.targets.filter(x=>x.active).sort((a,b)=>a.position.distanceTo(s.movement.position)-b.position.distanceTo(s.movement.position))[0];
  if(t){const eye=new Vector3(s.movement.position.x,s.movement.position.y+s.movement.eyeHeight,s.movement.position.z),d=t.headPosition(new Vector3()).sub(eye).normalize();
   s.yaw=Math.atan2(-d.x,-d.z);s.pitch=Math.asin(d.y);}
  timer++;
  if(phase===0){input.strafe=side;if(timer>40){phase=1;timer=0;}}
  else if(phase===1){if(brake==='opposite'&&timer<=4)input.strafe=-side;if(timer>=8&&s.movement.speed<.5){input.fire=true;input.firePresses=1;phase=2;timer=0;}}
  else if(timer>30){phase=0;timer=0;side=-side;}
  s.step(FIXED_DT,input);lines.add(s.tap.last);}
 return {stats:{...s.tap.stats},lines:[...lines]};
}

describe('C36: the key-release drill names the brake it counted',()=>{
 it('is the current body version; field-agent-10 keeps the old line',()=>{
  expect(usesReleaseBrakeWording(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesReleaseBrakeWording(FRESH_SPOTS_FIELD_GEOMETRY)).toBe(false);
 });
 it('a counted release brake reads as a release brake',()=>{
  const now=drill('release','release',FIELD_CHARACTER_GEOMETRY),old=drill('release','release',FRESH_SPOTS_FIELD_GEOMETRY);
  expect(now.stats.successes).toBeGreaterThan(15);expect(now.stats).toEqual(old.stats);
  expect(now.lines).toContain('키 해제 제동 헤드샷 성공');expect(now.lines).not.toContain('톡브레이킹 헤드샷 성공');
  // Before: the tap-brake line for a brake the drill counts only when no key is tapped.
  expect(old.lines).toContain('톡브레이킹 헤드샷 성공');expect(old.lines).not.toContain('키 해제 제동 헤드샷 성공');
 },60000);
 it('the tap drills keep the tap-brake line',()=>{
  for(const name of ['tapAD','stopMoving'] as const){const now=drill(name,'opposite',FIELD_CHARACTER_GEOMETRY);
   expect(now.stats.successes,name).toBeGreaterThan(5);expect(now.lines,name).toContain('톡브레이킹 헤드샷 성공');
   expect(now.lines,name).not.toContain('키 해제 제동 헤드샷 성공');}
 },60000);
 it('a tap in the release drill is still turned down',()=>{
  const now=drill('release','opposite',FIELD_CHARACTER_GEOMETRY);
  expect(now.stats.successes).toBe(0);expect(now.lines).toContain('반대 키 대신 이동 키를 놓아 제동하세요.');
 },60000);
 it('has an English line',()=>{
  expect(english.entries.find(e=>e.source==='키 해제 제동 헤드샷 성공')?.en).toBe('Release-braking headshot successful');
 });
});

import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {emptyInput,type Settings} from '../engine/types';
import {FIXED_DT} from '../engine/simulation/FixedClock';
import {summarize} from '../training/analytics/statistics';
import {sessionHighlights} from '../training/analytics/highlights';
import {FIELD_CHARACTER_GEOMETRY,FRESH_SPOTS_FIELD_GEOMETRY,usesTrackingReacquire,type CharacterGeometryVersion}
 from '../engine/targets/characterProfile';

// C35. The tracking mode times how long the player takes to put the crosshair back on a target's head after the target
// changes direction ("방향 전환 후 2초 이내에 머리를 다시 조준한 게임 내 지연"). A head still under the crosshair at the
// change counted at once: a perfect tracker logged every change as a 0 ms reaction, a 25 ms-late one 18-26% of its
// changes at 0-8 ms, and "가장 빠른 머리 재획득" showed 0 ms. From field-agent-11 a change is timed only once the
// crosshair has left that head and comes back; a head held through the change is no reaction.
/** 60 s of the tracking mode with the crosshair on the first target's head as it was `lag` seconds ago. */
function track(behavior:Settings['behavior'],lag:number,version:CharacterGeometryVersion){
 const s=new Simulation('tracking','rifleA',{...structuredClone(DEFAULT_SETTINGS),duration:60,behavior},{},CURRENT_SIMULATION_RULES,version);
 s.running=true;const history:(Vector3|null)[]=[],delay=Math.round(lag/FIXED_DT);
 for(let i=0;i<7200&&s.running;i++){
  const t=s.targets.find(x=>x.active);history.push(t?t.headPosition(new Vector3()):null);
  const head=history[Math.max(0,history.length-1-delay)];
  if(head){const eye=new Vector3(s.movement.position.x,s.movement.position.y+s.movement.eyeHeight,s.movement.position.z),d=head.sub(eye).normalize();
   s.yaw=Math.atan2(-d.x,-d.z);s.pitch=Math.asin(d.y);}
  s.step(FIXED_DT,emptyInput());}
 return s;
}
const latencies=(s:Simulation)=>s.reactions.map(r=>r.latency*1000);

describe('C35: a direction-change reaction is the head regained, not the head held',()=>{
 it('is the current version; field-agent-10 replays keep the old timing',()=>{
  expect(FIELD_CHARACTER_GEOMETRY).toBe('field-agent-11');
  expect(usesTrackingReacquire(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesTrackingReacquire(FRESH_SPOTS_FIELD_GEOMETRY)).toBe(false);
 });
 for(const behavior of ['strafe','short','reactive'] as const)it(`${behavior}: a head held through every change is no reaction`,()=>{
  const now=track(behavior,0,FIELD_CHARACTER_GEOMETRY),old=track(behavior,0,FRESH_SPOTS_FIELD_GEOMETRY);
  expect(now.tracking.onHead/now.tracking.samples).toBe(1);
  expect(now.reactions).toHaveLength(0);
  // Before: every change, each a 0-8 ms 'reaction'.
  expect(old.reactions.length).toBeGreaterThan(60);expect(Math.max(...latencies(old))).toBeLessThan(10);
  const session=now.snapshot();expect(summarize(session.shots,session.kills,session.reactions,session.tracking).reactionTimes).toEqual([]);
  expect(sessionHighlights(session).some(h=>h.type==='fastest-reacquisition')).toBe(false);
 },60000);
 for(const behavior of ['random','reactive'] as const)it(`${behavior}: a crosshair 25 ms behind is timed when it comes back`,()=>{
  const now=latencies(track(behavior,.025,FIELD_CHARACTER_GEOMETRY)),old=latencies(track(behavior,.025,FRESH_SPOTS_FIELD_GEOMETRY));
  // Before: 10 and 20 of 65 and 81 at 0 ms (the head still under the crosshair at the change).
  expect(old.filter(x=>x<1).length).toBeGreaterThanOrEqual(10);
  expect(now.filter(x=>x<1)).toEqual([]);expect(now.length).toBeGreaterThan(50);
  // A crosshair that slid off after the change is timed when it is back (the old code had already stopped at 0 ms).
  const median=[...now].sort((a,b)=>a-b)[now.length>>1];expect(median).toBeGreaterThan(20);expect(median).toBeLessThan(60);
 },60000);
 it('a late crosshair keeps the same timing as before',()=>{
  const now=latencies(track('short',.1,FIELD_CHARACTER_GEOMETRY)),old=latencies(track('short',.1,FRESH_SPOTS_FIELD_GEOMETRY));
  expect(now).toEqual(old);expect(Math.min(...now)).toBeGreaterThan(90);
 },60000);
});

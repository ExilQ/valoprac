import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {levelFor,visibleBetween} from '../engine/tactical/levels';
import {DUEL_COURSES,TACTICAL_COURSES,isDuelMap} from '../config/mapCourses';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DuelSetup} from '../ui/DuelReport';
import catalog from '../i18n/catalog.en.json';

// 13.13 (C56): the duel arenas started fights at about 10, 14 and 18 m. The long hall starts them at about 27 m, with
// one central pillar at the midpoint hiding the two starts as in the pillar hall, and two low crates.
function duel(offset:number,skill:string,seconds=90){
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-long',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true,defenderSkill:skill});
 const sim=new Simulation('free','rifleA',settings);sim.running=true;const spawn=sim.level!.spawn,head=new Vector3();let seenAt=-1;
 for(let i=0;i<120*seconds;i++){const m=sim.movement,input=emptyInput(),dx=spawn.x+offset-m.position.x,t=sim.targets[0];
  if(Math.abs(dx)>.1)input.strafe=dx>0?1:-1;
  if(t?.active){t.headPosition(head);const eye=new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z),seen=visibleBetween(sim.obstacles,eye,head);
   if(!seen)seenAt=-1;else if(seenAt<0)seenAt=sim.time;
   if(seen&&sim.time-seenAt>=.3){const d=head.clone().sub(eye);sim.yaw=Math.atan2(-d.x,-d.z);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));
    if(Math.abs(dx)<.3&&i%10===0)input.fire=true;}}
  sim.step(1/120,input);}
 const record=sim.snapshot().duel!;let last=0,gap=0;for(const r of record.rounds){gap=Math.max(gap,r.end-last);last=r.end;}
 return{rounds:record.rounds.length,gap:Math.max(gap,sim.time-last),distances:record.contacts.map(c=>c.distance)};
}
describe('C56 long-range duel hall',()=>{
 it('is a duel arena of its own, kept out of the course lists, and reads in English',()=>{
  expect(DUEL_COURSES.map(c=>c.id)).toEqual(['duel','duel-close','duel-mid','duel-high','duel-long']);expect(isDuelMap('duel-long')).toBe(true);
  expect(TACTICAL_COURSES.some(c=>c.id==='duel-long')).toBe(false);
  expect(sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-long'}).practiceMap).toBe('duel-long');
  const course=DUEL_COURSES.find(c=>c.id==='duel-long')!,en=new Map(catalog.entries.map(e=>[e.source,e.en]));
  expect(en.get(course.title)).toBe('Long-range duel hall');expect(en.get(course.description)).toMatch(/about 27 m apart/);expect(en.get('약 27m')).toBe('about 27 m');
 });
 it('starts the two about 27 m apart, hidden by the pillar until either steps 1.6 m out to the same side',()=>{
  const level=levelFor('duel-long')!,a=level.angles[0].position,s=level.spawn;
  expect(level.angles).toHaveLength(1);
  const distance=Math.hypot(a.x-s.x,a.z-s.z);expect(distance).toBeGreaterThan(26);expect(distance).toBeLessThan(28);
  const ux=-(s.z-a.z)/distance,uz=(s.x-a.x)/distance;
  const see=(bot:number,player:number)=>visibleBetween(level.obstacles,{x:a.x+bot*ux,y:a.y+1.6,z:a.z+bot*uz},{x:s.x+player*ux,y:1.6,z:s.z+player*uz});
  for(const k of [-1.2,-.8,-.4,0,.4,.8,1.2])expect(see(k,k),`${k}`).toBe(false);
  for(const k of [-2,-1.6,1.6,2])expect(see(k,k),`${k}`).toBe(true);
  expect(see(-2,2)||see(2,-2)).toBe(false);
 });
 it('fights at about 27 m, and a silent player anywhere near the start is found within 30 s',()=>{
  const all:number[]=[];
  for(const skill of ['normal','expert'])for(const offset of [-2,0,2]){const r=duel(offset,skill);
   expect(r.rounds,`${skill} ${offset}`).toBeGreaterThanOrEqual(7);expect(r.gap,`${skill} ${offset}`).toBeLessThan(30);all.push(...r.distances);}
  all.sort((x,y)=>x-y);const median=all[Math.floor(all.length/2)];
  expect(median).toBeGreaterThan(25);expect(median).toBeLessThan(28);
  // The longest contact in the other arenas is under 19 m; here most contacts are past 22 m.
  expect(all.filter(d=>d>22).length/all.length).toBeGreaterThan(.9);
 },240000);
 it('replays a duel in the hall exactly',async()=>{
  const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-long',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
  const sim=new Simulation('free','rifleA',settings);sim.running=true;const recorder=new ReplayRecorder(sim);
  for(let i=0;i<120*40;i++){const input=emptyInput();input.strafe=Math.floor(i/90)%3===0?1:-1;input.fire=i%25<6;sim.step(1/120,input);}
  const recording=recorder.finish()!;expect(recording.header.map).toBe('duel-long');
  expect((await new ReplayPlayer(recording).verify()).passed).toBe(true);
 },150000);
 it('offers the hall in the duel setup with its range',()=>{
  const html=renderToStaticMarkup(createElement(DuelSetup));
  expect(html).toContain('원거리 결투장');expect(html).toContain('value="duel-long"');expect(html).toContain('약 27m');
 });
});

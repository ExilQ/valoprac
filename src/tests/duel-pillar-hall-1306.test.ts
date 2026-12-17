import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {levelFor,visibleBetween} from '../engine/tactical/levels';
import {DUEL_COURSES,TACTICAL_COURSES,FUNDAMENTAL_COURSES,isDuelMap} from '../config/mapCourses';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DuelSetup} from '../ui/DuelReport';

// 13.10 content: duel fights started at about 18 m (first arena) or about 10 m (close room), nothing between. The
// pillar duel hall is an open room with one central pillar and two low crates; the starts sit 13.9 m apart on
// either side of the pillar, so fights begin at about 14 m and each round opens with the choice of a side.
function duel(offset:number,skill:string,seconds=90){
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-mid',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true,defenderSkill:skill});
 const sim=new Simulation('free','rifleA',settings);sim.running=true;const spawn=sim.level!.spawn,head=new Vector3();let seenAt=-1;
 // The player stands `offset` m beside the spawn line, reacts 0.3 s after the bot's head appears and fires.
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
describe('13.10 pillar duel hall',()=>{
 it('is a duel arena of its own, kept out of the course lists',()=>{
  expect(DUEL_COURSES.map(c=>c.id)).toEqual(['duel','duel-close','duel-mid','duel-high','duel-long']);expect(isDuelMap('duel-mid')).toBe(true);
  expect(TACTICAL_COURSES.some(c=>c.id==='duel-mid')).toBe(false);expect(FUNDAMENTAL_COURSES.some(c=>(c.id as string)==='duel-mid')).toBe(false);
  expect(sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-mid'}).practiceMap).toBe('duel-mid');
 });
 it('starts both sides hidden behind the pillar, and a peek from either side starts the fight',()=>{
  const level=levelFor('duel-mid')!,a=level.angles[0].position,s=level.spawn;
  expect(level.angles).toHaveLength(1);
  const distance=Math.hypot(a.x-s.x,a.z-s.z);expect(distance).toBeGreaterThan(13);expect(distance).toBeLessThan(15);
  // Offsets across the line between the starts.
  const ux=-(s.z-a.z)/distance,uz=(s.x-a.x)/distance;
  const see=(bot:number,player:number)=>visibleBetween(level.obstacles,{x:a.x+bot*ux,y:1.6,z:a.z+bot*uz},{x:s.x+player*ux,y:1.6,z:s.z+player*uz});
  expect(see(0,0)).toBe(false);for(const k of [-.8,-.4,.4,.8])expect(see(k,k),`${k}`).toBe(false);
  // Both sides of the pillar open: stepping 2 m one way or the other.
  expect(see(-2,-2)).toBe(true);expect(see(2,2)).toBe(true);
  expect(see(-2,2)||see(2,-2)).toBe(false);
 });
 it('fights at about 14 m, and a silent player anywhere near the start is found',()=>{
  const all:number[]=[];
  for(const offset of [-2,0,2]){const r=duel(offset,'expert');
   expect(r.rounds,`${offset}`).toBeGreaterThanOrEqual(6);expect(r.gap,`${offset}`).toBeLessThan(30);all.push(...r.distances);}
  all.sort((x,y)=>x-y);const median=all[Math.floor(all.length/2)];
  expect(median).toBeGreaterThan(12);expect(median).toBeLessThan(15.5);
  // A bot that pushed toward a player behind their own wall (+2) can meet them nearer (C28: 7.9 m).
  for(const d of all){expect(d).toBeGreaterThan(7.5);expect(d).toBeLessThan(17);}
 },120000);
 it('replays a duel in the hall exactly',async()=>{
  const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-mid',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
  const sim=new Simulation('free','rifleA',settings);sim.running=true;const recorder=new ReplayRecorder(sim);
  for(let i=0;i<120*40;i++){const input=emptyInput();input.strafe=Math.floor(i/90)%3===0?1:-1;input.fire=i%25<6;sim.step(1/120,input);}
  const recording=recorder.finish()!;expect(recording.header.map).toBe('duel-mid');
  expect((await new ReplayPlayer(recording).verify()).passed).toBe(true);
 },150000);
 it('offers the hall in the duel setup with its range',()=>{
  const html=renderToStaticMarkup(createElement(DuelSetup));
  expect(html).toContain('기둥 결투장');expect(html).toContain('value="duel-mid"');expect(html).toContain('약 14m');
 });
});

import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {levelFor,visibleBetween} from '../engine/tactical/levels';
import {DUEL_COURSES,TACTICAL_COURSES,FUNDAMENTAL_COURSES} from '../config/mapCourses';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DuelSetup} from '../ui/DuelReport';

// 13.07 content: in the only duel arena every contact began 17.6-18.6 m away, so the duel trained one
// range. The close duel room has the same mirrored start behind a central pillar at half the depth, so
// fights begin at about 10 m.
const contacts=(map:string,seconds=60)=>{
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map,botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
 const sim=new Simulation('free','rifleA',settings);sim.running=true;const spawn=sim.level!.spawn,head=new Vector3();
 for(let i=0;i<120*seconds;i++){const m=sim.movement,input=emptyInput(),dx=(spawn.x-1.6)-m.position.x;
  if(Math.abs(dx)>.1)input.strafe=dx>0?1:-1;const t=sim.targets[0];
  if(t?.active){t.headPosition(head);const d=head.clone().sub(new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z));
   sim.yaw=Math.atan2(-d.x,-d.z);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));
   if(visibleBetween(sim.obstacles,{x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z},head)&&Math.abs(dx)<.3&&i%10===0)input.fire=true;}
  sim.step(1/120,input);}
 const record=sim.snapshot().duel!;return {record,distances:record.contacts.map(c=>c.distance)};
};
describe('13.07 close duel room',()=>{
 it('is a duel arena of its own, kept out of the course lists',()=>{
  expect(DUEL_COURSES.map(c=>c.id)).toContain('duel-close');
  expect(TACTICAL_COURSES.some(c=>c.id==='duel-close')).toBe(false);expect(FUNDAMENTAL_COURSES.some(c=>(c.id as string)==='duel-close')).toBe(false);
  expect(sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-close'}).practiceMap).toBe('duel-close');
 });
 it('starts both sides hidden, and a short peek from each side starts the fight',()=>{
  const level=levelFor('duel-close')!,a=level.angles[0].position,s=level.spawn;
  expect(level.angles).toHaveLength(1);
  const see=(bot:number,player:number)=>visibleBetween(level.obstacles,{x:a.x+bot,y:1.6,z:a.z},{x:s.x+player,y:1.6,z:s.z});
  expect(see(0,0)).toBe(false);
  expect([-1.6,-1.2,-.8,.8,1.2,1.6].some(bot=>[-2,-1.6,-1.2,1.2,1.6,2].some(player=>see(bot,player)))).toBe(true);
  const distance=Math.hypot(a.x-s.x,a.z-s.z);expect(distance).toBeGreaterThan(8);expect(distance).toBeLessThan(12);
 });
 it('fights at about 10 m against about 18 m in the first arena',()=>{
  const close=contacts('duel-close'),wide=contacts('duel');
  expect(close.record.rounds.length).toBeGreaterThanOrEqual(5);expect(close.distances.length).toBeGreaterThan(5);
  for(const d of close.distances){expect(d).toBeGreaterThan(8);expect(d).toBeLessThan(12);}
  for(const d of wide.distances)expect(d).toBeGreaterThan(16);
 },120000);
 it('replays a close duel exactly',async()=>{
  const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-close',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
  const sim=new Simulation('free','rifleA',settings);sim.running=true;const recorder=new ReplayRecorder(sim);
  for(let i=0;i<120*40;i++){const input=emptyInput();input.strafe=Math.floor(i/90)%3===0?1:-1;input.fire=i%25<6;sim.step(1/120,input);}
  const recording=recorder.finish()!;expect(recording.header.map).toBe('duel-close');
  expect((await new ReplayPlayer(recording).verify()).passed).toBe(true);
 },150000);
 it('offers both arenas in the duel setup',()=>{
  const html=renderToStaticMarkup(createElement(DuelSetup));
  expect(html).toContain('aria-label="결투장"');expect(html).toContain('근접 결투실');expect(html).toContain('value="duel-close"');
 });
});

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
import catalog from '../i18n/catalog.en.json';

// 13.13 (C54): every duel arena was level. The raised-deck hall puts the bot on a 1.2 m deck across the far half,
// about 14 m from the player, with the pillar hiding the starts. A bot cannot step down 1.2 m, so the deck runs deep
// enough for its push; from the deck it sees over the low crate that hides a crouched player in the pillar hall.
function duel(offset:number,skill:string,seconds=90){
 const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-high',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true,defenderSkill:skill});
 const sim=new Simulation('free','rifleA',settings);sim.running=true;const spawn=sim.level!.spawn,head=new Vector3();let seenAt=-1,low=9;
 for(let i=0;i<120*seconds;i++){const m=sim.movement,input=emptyInput(),dx=spawn.x+offset-m.position.x,t=sim.targets[0];
  if(Math.abs(dx)>.1)input.strafe=dx>0?1:-1;
  if(t?.active){low=Math.min(low,t.position.y);t.headPosition(head);const eye=new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z),seen=visibleBetween(sim.obstacles,eye,head);
   if(!seen)seenAt=-1;else if(seenAt<0)seenAt=sim.time;
   if(seen&&sim.time-seenAt>=.3){const d=head.clone().sub(eye);sim.yaw=Math.atan2(-d.x,-d.z);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));
    if(Math.abs(dx)<.3&&i%10===0)input.fire=true;}}
  sim.step(1/120,input);}
 const record=sim.snapshot().duel!;let last=0,gap=0;for(const r of record.rounds){gap=Math.max(gap,r.end-last);last=r.end;}
 return{rounds:record.rounds.length,gap:Math.max(gap,sim.time-last),distances:record.contacts.map(c=>c.distance),low};
}
/** How many bot eye positions on its side see a crouched head 0.6 m behind the player-side crate. */
function crateCover(map:string){
 const level=levelFor(map)!,a=level.angles[0].position;
 const crate=level.obstacles.filter(o=>o.kind==='cover'&&o.box.min.y===0&&o.box.max.y>1.2&&o.box.max.y<1.4).sort((x,y)=>y.box.max.z-x.box.max.z||y.box.min.x-x.box.min.x)[0];
 const x=(crate.box.min.x+crate.box.max.x)/2,z=crate.box.max.z+.6;let seen=0,total=0;
 for(let bx=-4;bx<=4;bx+=.5)for(let bz=0;bz<=4.4;bz+=1.1){total++;
  if([-.15,0,.15].some(dx=>visibleBetween(level.obstacles,{x:a.x+bx,y:a.y+1.6,z:a.z+bz},{x:x+dx,y:1.15,z})))seen++;}
 return{seen,total};
}
describe('C54 raised-deck duel hall',()=>{
 it('is a duel arena of its own, kept out of the course lists, and reads in English',()=>{
  expect(DUEL_COURSES.map(c=>c.id)).toEqual(['duel','duel-close','duel-mid','duel-high','duel-long']);expect(isDuelMap('duel-high')).toBe(true);
  expect(TACTICAL_COURSES.some(c=>c.id==='duel-high')).toBe(false);expect(FUNDAMENTAL_COURSES.some(c=>(c.id as string)==='duel-high')).toBe(false);
  expect(sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-high'}).practiceMap).toBe('duel-high');
  const course=DUEL_COURSES.find(c=>c.id==='duel-high')!,en=new Map(catalog.entries.map(e=>[e.source,e.en]));
  expect(en.get(course.title)).toBe('Raised-deck duel hall');expect(en.get(course.description)).toMatch(/1\.2 m deck/);
 });
 it('starts the bot on the 1.2 m deck and the player on the floor, hidden by the pillar until either steps 2 m out',()=>{
  const level=levelFor('duel-high')!,a=level.angles[0].position,s=level.spawn;
  expect(level.angles).toHaveLength(1);expect(a.y).toBeCloseTo(1.2,9);expect(s.y).toBe(0);
  const distance=Math.hypot(a.x-s.x,a.z-s.z);expect(distance).toBeGreaterThan(13);expect(distance).toBeLessThan(15);
  const ux=-(s.z-a.z)/distance,uz=(s.x-a.x)/distance;
  const see=(bot:number,player:number)=>visibleBetween(level.obstacles,{x:a.x+bot*ux,y:a.y+1.6,z:a.z+bot*uz},{x:s.x+player*ux,y:1.6,z:s.z+player*uz});
  for(const k of [-1.2,-.8,-.4,0,.4,.8,1.2])expect(see(k,k),`${k}`).toBe(false);
  expect(see(-2,-2)).toBe(true);expect(see(2,2)).toBe(true);expect(see(-2,2)||see(2,-2)).toBe(false);
 });
 it('from the deck the bot sees over the low crate that hides a crouched player in the pillar hall',()=>{
  const hall=crateCover('duel-mid'),deck=crateCover('duel-high');
  expect(hall.seen).toBe(0);expect(deck.seen).toBeGreaterThanOrEqual(5);
 });
 it('fights at about 14 m, the bot keeps the deck, and a silent player anywhere near the start is found',()=>{
  const all:number[]=[];
  for(const offset of [-2,0,2]){const r=duel(offset,'expert');
   expect(r.rounds,`${offset}`).toBeGreaterThanOrEqual(7);expect(r.gap,`${offset}`).toBeLessThan(25);expect(r.low).toBeCloseTo(1.2,6);all.push(...r.distances);}
  all.sort((x,y)=>x-y);const median=all[Math.floor(all.length/2)];
  expect(median).toBeGreaterThan(12);expect(median).toBeLessThan(15.5);
  for(const d of all){expect(d).toBeGreaterThan(7.5);expect(d).toBeLessThan(17);}
 },120000);
 it('replays a duel in the hall exactly',async()=>{
  const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-high',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
  const sim=new Simulation('free','rifleA',settings);sim.running=true;const recorder=new ReplayRecorder(sim);
  for(let i=0;i<120*40;i++){const input=emptyInput();input.strafe=Math.floor(i/90)%3===0?1:-1;input.fire=i%25<6;sim.step(1/120,input);}
  const recording=recorder.finish()!;expect(recording.header.map).toBe('duel-high');
  expect((await new ReplayPlayer(recording).verify()).passed).toBe(true);
 },150000);
 it('offers the hall in the duel setup with its range',()=>{
  const html=renderToStaticMarkup(createElement(DuelSetup));
  expect(html).toContain('단상 결투장');expect(html).toContain('value="duel-high"');
 });
});

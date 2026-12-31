import {describe,expect,it} from 'vitest';
import {Box3,Vector3} from 'three';
import type {Obstacle} from '../engine/collision/environment';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {GOD_MODE_GRACE,GodModeWatch,lineOfFire} from '../versus/hitCheck';
import {ORIGIN_REACH,ORIGIN_WINDOW,TELEPORT_HOLD,VersusLink} from '../versus/link';
import {VERSUS_HEALTH} from '../versus/opponent';
import {shotLimit} from '../versus/shotGuard';
import type {StateMessage} from '../versus/protocol';

// 13.74 real-time 1:1 hit checks on the page that is hit: line of fire through this arena's
// walls, the shooter's origin against its own states, teleports; and on the shooter's page,
// a player who takes far more than its health and does not die.

const rules=CURRENT_SIMULATION_RULES;
const wall=(front:number,thickness:number):Obstacle=>({box:new Box3(new Vector3(-20,0,-front-thickness),new Vector3(20,4,-front)),kind:'cover',color:0,material:'thinWood'});
const shot=(patch:Partial<Parameters<typeof lineOfFire>[0]>={})=>({o:[0,1.6,0] as [number,number,number],i:[0,1.4,-10] as [number,number,number],w:'rifleA' as const,h:'body' as const,d:20,...patch});

describe('13.74 line of fire',()=>{
 it('lets a hit through open space and through a wall a round can pass, with the damage the wall leaves',()=>{
  expect(lineOfFire(shot(),[],rules)).toBe(true);
  const full=shotLimit('rifleA').body;
  expect(lineOfFire(shot({d:full}),[],rules)).toBe(true);
  expect(lineOfFire(shot({d:full*.5}),[wall(3,.05)],rules)).toBe(true);
  // Through the wall the full damage is too much.
  expect(lineOfFire(shot({d:full}),[wall(3,.05)],rules)).toBe(false);
 });
 it('refuses a hit through a wall no round gets through, and a knife through any wall',()=>{
  expect(lineOfFire(shot({d:1}),[wall(3,6)],rules)).toBe(false);
  expect(lineOfFire(shot({w:'knife',i:[0,1.4,-1.5],d:50}),[],rules)).toBe(true);
  expect(lineOfFire(shot({w:'knife',i:[0,1.4,-1.5],d:50}),[wall(.8,.05)],rules)).toBe(false);
 });
 it('lets a wall that touches the impact pass, and never checks a miss',()=>{
  expect(lineOfFire(shot({d:1}),[wall(9.9,6)],rules)).toBe(true);
  expect(lineOfFire(shot({h:'miss',d:0}),[wall(3,6)],rules)).toBe(true);
 });
});

const state=(p:[number,number,number],patch:Partial<StateMessage>={}):StateMessage=>({t:'s',l:1,p,v:[0,0,0],y:0,x:0,c:0,a:1,g:1,w:'rifleA',...patch});
class FakeSocket{readyState=1;sent:string[]=[];onopen=null;onmessage=null;onclose=null;onerror=null;send(t:string){this.sent.push(t);}close(){this.readyState=3;}}
function linked(){
 const clock={t:0},link=new VersusLink('ABC234',new FakeSocket(),()=>clock.t);
 link.receive(JSON.stringify({t:'hello',role:'host',peer:true}));link.receive(JSON.stringify({t:'h',v:2}));
 return {clock,link,hear:(s:StateMessage)=>link.receive(JSON.stringify(s))};
}

describe('13.74 where the shooter was',()=>{
 it('takes a shot only from near where its recent states put the shooter, at eye height',()=>{
  const {clock,link,hear}=linked();
  hear(state([10,0,5]));
  expect(link.shotFrom([10,1.6,5])).toBe(true);
  expect(link.shotFrom([10+ORIGIN_REACH-.1,1.6,5])).toBe(true);
  expect(link.shotFrom([10+ORIGIN_REACH+.2,1.6,5])).toBe(false);
  expect(link.shotFrom([10,6,5])).toBe(false);
  clock.t+=ORIGIN_WINDOW+1;expect(link.shotFrom([10,1.6,5])).toBe(false);
  link.close();
 });
 it('marks a jump further than anyone moves, for a moment, but not a new round at the spawn',()=>{
  const {clock,link,hear}=linked();
  hear(state([0,0,0]));clock.t+=25;hear(state([.4,0,0]));expect(link.teleported()).toBe(false);
  clock.t+=25;hear(state([20,0,0]));expect(link.teleported()).toBe(true);expect(link.teleports).toBe(1);
  clock.t+=TELEPORT_HOLD+1;expect(link.teleported()).toBe(false);
  clock.t+=25;hear(state([-30,0,0],{l:2}));expect(link.teleported()).toBe(false);
  // After a long silence a long way is no teleport.
  clock.t+=3000;hear(state([10,0,0],{l:2}));expect(link.teleported()).toBe(false);
  link.close();
 });
});

describe('13.74 a player who does not die',()=>{
 it('ends the match void once twice its health stays alive past the grace, on the shooter page only',()=>{
  let now=0;const watch=new GodModeWatch(VERSUS_HEALTH,()=>now);
  watch.hit(1,150);watch.hit(1,140);now+=GOD_MODE_GRACE*2;expect(watch.broken(1,true)).toBe(false);
  watch.hit(1,20);now+=GOD_MODE_GRACE-1;expect(watch.broken(1,true)).toBe(false);
  now+=1;expect(watch.broken(1,true)).toBe(true);
 });
 it('lets a player who dies, or a new round, start over, so lagging or refused hits do not void the match',()=>{
  let now=0;const watch=new GodModeWatch(VERSUS_HEALTH,()=>now);
  watch.hit(1,400);now+=GOD_MODE_GRACE+1;expect(watch.broken(1,false)).toBe(false);
  expect(watch.broken(2,true)).toBe(false);now+=GOD_MODE_GRACE*3;expect(watch.broken(2,true)).toBe(false);
  // Damage of an earlier life does not count toward the next.
  watch.hit(2,200);watch.hit(1,200);now+=GOD_MODE_GRACE+1;expect(watch.broken(2,true)).toBe(false);
 });
});

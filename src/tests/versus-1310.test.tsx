import {afterEach,describe,expect,it} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ALL_WEAPONS} from '../config/weapons';
import {emptyInput} from '../engine/types';
import {setLocale,missingTranslations,clearMissingTranslations} from '../i18n/locale';
import {INTERPOLATION_DELAY,MAX_INTERPOLATION_DELAY,MIN_INTERPOLATION_DELAY,VERSUS_RELAY_URL,VersusLink,versusSocketURL,type RemoteSample,type VersusFeed} from '../versus/link';
import {VersusOpponent,VERSUS_HEALTH} from '../versus/opponent';
import {
 createRoomCode,inviteURL,isRoomCode,MAX_SHOT_DAMAGE,STATE_RATE,parsePeerMessage,parseRelayMessage,roomFromHash,WIRE_WEAPONS,type Role,type StateMessage,
} from '../versus/protocol';
import {DEFAULT_SETUP} from '../versus/rules';
import {useVersus,setVersusLinkFactory} from '../versus/store';
import {VersusLobby} from '../ui/VersusLobby';
import {DuelHud,VersusResult} from '../ui/DuelReport';
import type {Settings} from '../engine/types';
// @ts-expect-error the hosting worker module is plain JavaScript without types.
import {SECURITY_HEADERS} from '../../worker/headers.js';
import {RANKING_URL} from '../ranking/api';

// 13.10 content: real-time 1:1. Two players meet in a duel arena through a relay room; each one's
// simulation shows the other in the duel bot's place. The shooter decides hits, the victim decides
// deaths, a hit only counts against the life it was aimed at, and the first to five rounds wins.

const state=(patch:Partial<StateMessage>={}):StateMessage=>({t:'s',l:1,p:[0,0,0],v:[0,0,0],y:0,x:0,c:0,a:1,g:1,w:'rifleA',...patch});
class FakeSocket{readyState=1;sent:string[]=[];onopen=null;onmessage=null;onclose=null;onerror=null;send(text:string){this.sent.push(text);}close(){this.readyState=3;}}

describe('13.10 versus protocol',()=>{
 it('makes readable room codes and invite links',()=>{
  const code=createRoomCode();expect(isRoomCode(code)).toBe(true);expect(code).not.toMatch(/[01OIL]/);
  expect(inviteURL('ABC234')).toBe('https://valoprac.trade/#versus=ABC234');
  expect(roomFromHash('#versus=abc234')).toBe('ABC234');expect(roomFromHash('#versus=ABC')).toBeNull();expect(roomFromHash('#challenge=x')).toBeNull();
 });
 it('connects to the Railway relay, which the page policy allows',()=>{
  expect(versusSocketURL('ABC234')).toBe(`${VERSUS_RELAY_URL}/api/versus?room=ABC234`);
  expect(versusSocketURL('ABC234','ws://localhost:8080/')).toBe('ws://localhost:8080/api/versus?room=ABC234');
  expect(VERSUS_RELAY_URL).toMatch(/^wss:\/\/[a-z0-9.-]+$/);
  expect(SECURITY_HEADERS['Content-Security-Policy']).toContain(`connect-src 'self' ${VERSUS_RELAY_URL} ${RANKING_URL};`);
 });
 it('lists every weapon the game knows',()=>{expect([...WIRE_WEAPONS].sort()).toEqual(Object.keys(ALL_WEAPONS).sort());});
 it('drops malformed or out-of-range messages',()=>{
  expect(parsePeerMessage(JSON.stringify(state()))).toEqual(state());
  for(const bad of [state({p:[1e9,0,0]}),state({c:2}),state({w:'bfg' as never}),state({l:-1}),
   {t:'go',v:2,n:1,setup:{...DEFAULT_SETUP,map:'range' as never}},{t:'x'},[1,2]])expect(parsePeerMessage(JSON.stringify(bad))).toBeNull();
  expect(parsePeerMessage('{"t":"s"')).toBeNull();expect(parsePeerMessage('x'.repeat(2000))).toBeNull();
  const shot={t:'f',o:[0,1,0],i:[0,1,-5],w:'rifleA',h:'head',d:MAX_SHOT_DAMAGE+1,l:1};
  expect(parsePeerMessage(JSON.stringify(shot))).toBeNull();
  expect(parsePeerMessage(JSON.stringify({...shot,h:'miss',d:40}))).toMatchObject({h:'miss',d:0});
  expect(parseRelayMessage('{"t":"hello","role":"guest","peer":true}')).toEqual({t:'hello',role:'guest',peer:true});
 });
});

describe('13.10 versus link',()=>{
 it('shows the other player between two received states, 100 ms in the past',()=>{
  let now=1000;const link=new VersusLink('ABC234',new FakeSocket(),()=>now);
  link.receive('{"t":"hello","role":"host","peer":true}');
  link.receive(JSON.stringify(state({p:[0,0,0]})));now=1050;link.receive(JSON.stringify(state({p:[1,0,0],v:[20,0,0]})));
  now=1125;expect(link.sample()!.position.x).toBeCloseTo(.5);
  // VWE 3: the delay starts at 100 ms and then glides toward what the connection needs.
  now=1200;const x=link.sample()!.position.x,delay=link.interpolationDelay;
  expect(delay).toBeLessThan(INTERPOLATION_DELAY);expect(x).toBeCloseTo(1+20*(1200-delay-1050)/1000);
  expect(link.present()).toBe(true);now=4000;expect(link.present()).toBe(false);
 });
 it('VWE 3: shortens the delay on a steady 40 Hz stream, without jumps',()=>{
  let now=1000;const link=new VersusLink('ABC234',new FakeSocket(),()=>now);
  link.receive('{"t":"hello","role":"host","peer":true}');
  let last=link.interpolationDelay;expect(last).toBe(INTERPOLATION_DELAY);
  for(let i=0;i<160;i++){
   link.receive(JSON.stringify(state({p:[i*.1,0,0],v:[4,0,0]})));
   now+=12.5;link.sample();now+=12.5;link.sample();
   const delay=link.interpolationDelay;expect(Math.abs(delay-last)).toBeLessThanOrEqual(25*.05+1e-9);last=delay;
  }
  expect(1000/STATE_RATE).toBe(25);
  expect(link.interpolationDelay).toBeCloseTo(MIN_INTERPOLATION_DELAY,5);
  // Shown between two states: steady motion, never stuck on the newest one.
  const x=link.sample()!.position.x;expect(x).toBeGreaterThan(15.9-.4*MIN_INTERPOLATION_DELAY/25-.11);expect(x).toBeLessThan(15.9);
 });
 it('VWE 3: waits longer when states arrive unevenly, within the bounds',()=>{
  let now=1000;const link=new VersusLink('ABC234',new FakeSocket(),()=>now);
  link.receive('{"t":"hello","role":"host","peer":true}');
  for(let i=0;i<400;i++){link.receive(JSON.stringify(state({p:[i,0,0]})));now+=i%2?10:90;link.sample();}
  expect(link.targetDelay()).toBeGreaterThan(100);
  expect(link.interpolationDelay).toBeGreaterThan(100);expect(link.interpolationDelay).toBeLessThanOrEqual(MAX_INTERPOLATION_DELAY);
 });
 it('VWE 3: a stall does not count as timing, and an old 20 Hz peer still shows smoothly',()=>{
  let now=1000;const link=new VersusLink('ABC234',new FakeSocket(),()=>now);
  link.receive('{"t":"hello","role":"host","peer":true}');
  for(let i=0;i<200;i++){link.receive(JSON.stringify(state({p:[i,0,0]})));now+=i===100?3000:50;link.sample();}
  const target=link.targetDelay();expect(target).toBeGreaterThan(70);expect(target).toBeLessThan(80);
  now-=25;const s=link.sample()!;expect(s.position.x).toBeGreaterThan(197);expect(s.position.x).toBeLessThan(199.6);
 });
 it('lets only the host start, and the guest follows the start message',()=>{
  const setup={...DEFAULT_SETUP,map:'duel-close' as const},say=(m:object)=>JSON.stringify(m);
  const guest=new VersusLink('ABC234',new FakeSocket(),()=>0);let started='';guest.onGo=m=>{started=m.setup.map;};
  guest.receive('{"t":"hello","role":"guest","peer":true}');guest.receive(say({t:'h',v:2}));guest.receive(say({t:'u',k:1,n:0,setup}));expect(guest.go('duel')).toBe(false);
  expect(guest.setReady(true)).toBe(true);
  guest.receive(say({t:'go',v:2,n:1,setup}));expect(started).toBe('duel-close');expect(guest.started).toBe('duel-close');
  const socket=new FakeSocket(),host=new VersusLink('ABC234',socket,()=>0);host.receive('{"t":"hello","role":"host","peer":true}');host.receive(say({t:'h',v:2}));
  expect(host.go()).toBe(false);host.receive(say({t:'r',n:1,k:0,y:1}));
  expect(host.go()).toBe(true);expect(JSON.parse(socket.sent.at(-1)!)).toEqual({t:'go',v:2,n:1,setup:DEFAULT_SETUP});
  guest.close();host.close();
 });
});

/** Two simulations joined directly, as the relay would join them. */
class Loopback implements VersusFeed {
 last:RemoteSample|null=null;playing=true;
 constructor(readonly role:Role){}
 sample(){return this.last;}
 present(){return !!this.last&&this.last.playing;}
}
function match(map:'duel'|'duel-close'='duel-close'){
 const settings:Settings={...DEFAULT_SETTINGS,practiceMap:map,seed:5};
 const make=(role:Role)=>{const sim=new Simulation('free','rifleA',settings),feed=new Loopback(role),opponent=new VersusOpponent(feed,sim.level!,()=>0);
  sim.attachVersus(opponent);sim.running=true;return {sim,feed,opponent};};
 const host=make('host'),guest=make('guest');
 const share=(from:typeof host,to:typeof host)=>{const m=from.sim.movement;
  to.feed.last={life:from.opponent.life,position:{x:m.position.x,y:m.position.y,z:m.position.z},velocity:{x:0,y:0,z:0},yaw:from.sim.viewYaw,pitch:0,crouch:0,
   alive:from.opponent.alive,playing:true,weapon:'rifleA',air:false};};
 const tick=(n=1)=>{for(let i=0;i<n;i++){share(host,guest);share(guest,host);host.sim.step(1/120,emptyInput());guest.sim.step(1/120,emptyInput());}};
 return {host,guest,tick};
}

describe('13.10 versus in the simulation',()=>{
 it('puts the players at opposite ends and each sees the other as target 0',()=>{
  const {host,guest,tick}=match();tick(2);
  expect(host.sim.defenders).toBeNull();expect(host.sim.duel).not.toBeNull();
  expect(host.sim.movement.position.z).toBeGreaterThan(guest.sim.movement.position.z);
  const seen=host.sim.targets[0];expect(seen.active).toBe(true);
  expect(seen.position.x).toBeCloseTo(guest.sim.movement.position.x);expect(seen.position.z).toBeCloseTo(guest.sim.movement.position.z);
  expect(host.sim.targets.slice(1).every(t=>!t.active)).toBe(true);
 });
 it('waits while the other player is away or paused',()=>{
  const {host,guest,tick}=match();tick(2);guest.feed.playing=false;
  host.feed.last=null;const z=host.sim.movement.position.z;
  for(let i=0;i<30;i++)host.sim.step(1/120,{...emptyInput(),forward:1});expect(host.sim.targets[0].active).toBe(false);expect(host.sim.movement.position.z).toBe(z);
  expect(host.sim.versus!.live().waiting).toBe(true);
 });
 it('counts a hit only against the life it was aimed at, and the victim ends the round',()=>{
  const {host,guest,tick}=match();tick(2);
  const life=guest.opponent.life;let died=-1;guest.sim.onVersusDeath=l=>{died=l;};
  expect(guest.sim.versusHit(40,life-1)).toBe(false);expect(guest.opponent.health).toBe(VERSUS_HEALTH);
  // combat-v18: a bullet slows this player, the knife (no slow) does not.
  expect(guest.sim.versusHit(100,life)).toBe(true);expect(guest.sim.playerTag).toBeUndefined();
  expect(guest.sim.versusHit(100,life,.725)).toBe(true);expect(guest.sim.playerTag?.slow).toBe(.725);
  expect(guest.opponent.health).toBe(0);expect(died).toBe(life);expect(guest.sim.versusHit(10,life)).toBe(false);
  expect(host.sim.versusOpponentDied(life)).toBe(true);expect(host.sim.targets[0].active).toBe(false);
  expect(host.sim.duel!.live(host.sim.time)).toMatchObject({wins:1,losses:0,between:true});
  expect(guest.sim.duel!.live(guest.sim.time)).toMatchObject({wins:0,losses:1,between:true});
  tick(200);
  expect(guest.opponent.life).toBe(life+1);expect(guest.opponent.health).toBe(VERSUS_HEALTH);expect(host.sim.targets[0].active).toBe(true);
 });
 it('ends the match when a player reaches five rounds',()=>{
  const {host,guest,tick}=match();tick(2);let finished=0;host.sim.onFinish=()=>{finished++;};
  for(let round=0;round<DEFAULT_SETUP.first;round++){const life=guest.opponent.life;guest.sim.versusHit(VERSUS_HEALTH,life);host.sim.versusOpponentDied(life);tick(200);}
  expect(finished).toBe(1);expect(host.sim.completed).toBe(true);
  const data=host.sim.snapshot();expect(data.versus).toMatchObject({role:'host',wins:5,losses:0,complete:true});expect(data.duel!.rounds).toHaveLength(5);
 });
 it('needs a duel arena',()=>{
  const sim=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,practiceMap:'range'});
  expect(()=>sim.attachVersus(new VersusOpponent(new Loopback('host'),{angles:[],spawn:{x:0,y:0,z:0}} as never))).toThrow();
 });
});

describe('13.10 versus lobby',()=>{
 const initial={...useVersus.getInitialState()};
 afterEach(async()=>{Object.assign(useVersus.getInitialState(),initial);useVersus.setState(initial);await setLocale('ko');clearMissingTranslations();});
 it('renders every state in English without missing text',async()=>{
  await setLocale('en');clearMissingTranslations();
  const sockets:FakeSocket[]=[];setVersusLinkFactory(code=>{const s=new FakeSocket();sockets.push(s);return new VersusLink(code,s,()=>0);});
  // Server rendering reads a store's initial state.
  const lobby=()=>{Object.assign(useVersus.getInitialState(),useVersus.getState());return renderToStaticMarkup(h(VersusLobby));};
  const html=[lobby()];
  useVersus.getState().create();const link=useVersus.getState().link!;
  link.receive('{"t":"hello","role":"host","peer":false}');html.push(lobby());
  link.receive('{"t":"peer","present":true}');html.push(lobby());
  // 13.50: a room that is full says so instead of greeting; once greeted, a "full" is not believed.
  useVersus.getState().leave();useVersus.getState().create();useVersus.getState().link!.receive('{"t":"full"}');html.push(lobby());
  html.push(renderToStaticMarkup(h(DuelHud,{live:{round:2,wins:1,losses:0,between:false,lastResult:null,resumeIn:0},versus:{waiting:true,opponentPaused:false}})));
  html.push(renderToStaticMarkup(h(VersusResult,{report:{role:'host',wins:5,losses:3,firstTo:5,complete:true}})));
  expect(missingTranslations()).toEqual([]);
  expect(html[1]).toContain('Waiting for an opponent');expect(html[2]).toContain('Checking the connection');expect(html[3]).toContain('already has two players');
  expect(sockets).toHaveLength(2);useVersus.getState().leave();expect(sockets[0].readyState).toBe(3);expect(sockets[1].readyState).toBe(3);
 });
});

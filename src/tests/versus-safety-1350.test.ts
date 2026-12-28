import {describe,expect,it} from 'vitest';
import {PAUSE_LIMIT,PAUSE_TOTAL,PRESENCE_TIMEOUT,VersusLink,WIELD_WINDOW} from '../versus/link';
import {RATE_SLACK,ShotGuard,shotLimit} from '../versus/shotGuard';
import type {ShotMessage,StateMessage} from '../versus/protocol';
import type {WeaponId} from '../engine/types';

// 13.50 real-time 1:1 safety: the other player cannot speak as the relay, cannot shoot a player
// its own pause has frozen, cannot hold a match with a pause forever, and cannot add fire rates
// up by switching weapons.

const state=(patch:Partial<StateMessage>={}):StateMessage=>({t:'s',l:1,p:[0,0,0],v:[0,0,0],y:0,x:0,c:0,a:1,g:1,w:'rifleA',...patch});
class FakeSocket{readyState=1;sent:string[]=[];onopen=null;onmessage=null;onclose=null;onerror=null;send(text:string){this.sent.push(text);}close(){this.readyState=3;}}
const say=(m:object)=>JSON.stringify(m);
/** A host in a started party match, on a clock the test moves. */
function match(){
 const clock={t:0},socket=new FakeSocket(),link=new VersusLink('ABC234',socket,()=>clock.t),ended:string[]=[];
 link.handlers={over:r=>ended.push(r)};
 link.receive(say({t:'hello',role:'host',peer:true}));link.receive(say({t:'h',v:2}));link.receive(say({t:'r',n:1,k:0,y:1}));
 expect(link.go()).toBe(true);
 return {clock,socket,link,ended};
}

describe('13.50 relay messages',()=>{
 it('never believes a second greeting, or a wait, timeout or full room once greeted',()=>{
  const {link}=match();
  link.receive(say({t:'hello',role:'guest',peer:false}));expect(link.role).toBe('host');expect(link.status).toBe('paired');
  for(const t of ['full','timeout','queued'])link.receive(say({t}));
  expect(link.status).toBe('paired');expect(link.started).not.toBeNull();
  link.close();
 });
 it('still hears the relay where it really speaks: a full room, and the quick-match wait',()=>{
  const full=new VersusLink('ABC234',new FakeSocket(),()=>0);full.receive(say({t:'full'}));expect(full.status).toBe('full');
  const quick=new VersusLink(null,new FakeSocket(),()=>0);quick.receive(say({t:'queued'}));expect(quick.status).toBe('searching');
  quick.receive(say({t:'timeout'}));expect(quick.status).toBe('timeout');
  // A party room has no queue.
  const party=new VersusLink('ABC234',new FakeSocket(),()=>0);party.receive(say({t:'queued'}));party.receive(say({t:'timeout'}));expect(party.status).toBe('connecting');
 });
});

describe('13.50 a paused or dead shooter',()=>{
 it('counts as active only while its latest state says it plays and lives',()=>{
  const {clock,link}=match();
  expect(link.active()).toBe(false);
  link.receive(say(state()));expect(link.active()).toBe(true);
  link.receive(say(state({g:0})));expect(link.active()).toBe(false);
  link.receive(say(state()));expect(link.active()).toBe(true);
  link.receive(say(state({a:0})));expect(link.active()).toBe(false);
  link.receive(say(state()));clock.t+=PRESENCE_TIMEOUT+1;expect(link.active()).toBe(false);
  link.close();
 });
 it('may shoot only with a weapon its recent states showed',()=>{
  const {clock,link}=match();
  link.receive(say(state({w:'rifleA'})));clock.t+=10;link.receive(say(state({w:'sheriff'})));
  expect(link.wields('sheriff')).toBe(true);expect(link.wields('rifleA')).toBe(true);expect(link.wields('operator')).toBe(false);
  clock.t+=WIELD_WINDOW+1;expect(link.wields('rifleA')).toBe(false);expect(link.wields('sheriff')).toBe(true);
  link.close();
 });
});

describe('13.50 pause limits',()=>{
 /** Time passes with the other player's states arriving once a second (so it never falls silent). */
 const pass=(m:ReturnType<typeof match>,ms:number,g:0|1)=>{
  for(let left=ms;left>0;){const step=Math.min(1000,left);m.clock.t+=step;left-=step;m.link.receive(say(state({g})));m.link.tick();}};
 it('ends the match unfinished after one pause too long',()=>{
  const m=match();m.link.receive(say(state({g:0})));
  pass(m,PAUSE_LIMIT-1,0);expect(m.ended).toEqual([]);expect(m.link.pauseLeft()).toBe(1);
  pass(m,1,0);expect(m.ended).toEqual(['opponent']);
  m.link.close();
 });
 it('ends it once short pauses add up past the total, and forgets them in the next match',()=>{
  const m=match();
  // Three pauses of 26 s (each counted until the first playing state arrives): 78 s of the 90 s.
  for(let i=0;i<3;i++){m.link.receive(say(state({g:0})));pass(m,25_000,0);pass(m,1000,1);}
  expect(m.ended).toEqual([]);expect(m.link.pauseLeft()).toBeNull();
  m.link.receive(say(state({g:0})));expect(m.link.pauseLeft()).toBe(PAUSE_TOTAL-78_000);
  pass(m,PAUSE_TOTAL-78_000-1000,0);expect(m.ended).toEqual([]);
  pass(m,1000,0);expect(m.ended).toEqual(['opponent']);
  // The next match starts with a fresh allowance.
  m.link.finish(0,0);m.link.receive(say({t:'r',n:2,k:0,y:1}));expect(m.link.go()).toBe(true);
  m.link.receive(say(state({g:0})));pass(m,PAUSE_LIMIT-1,0);expect(m.link.pauseLeft()).toBe(1);
  m.link.close();
 });
 it('does not count pauses outside a match',()=>{
  const clock={t:0},link=new VersusLink('ABC234',new FakeSocket(),()=>clock.t);
  link.receive(say({t:'hello',role:'host',peer:true}));link.receive(say({t:'h',v:2}));
  link.receive(say(state({g:0})));clock.t+=PAUSE_LIMIT*3;expect(link.pauseLeft()).toBeNull();
  link.close();
 });
});

describe('13.50 one fire budget for every weapon',()=>{
 const shot=(w:WeaponId):ShotMessage=>({t:'f',o:[0,1.6,-10],i:[0,1.6,-.3],w,h:'body',d:1,l:1});
 it('does not let two rifles fired in turn add their rates up',()=>{
  let t=0;const guard=new ShotGuard(()=>t),gap=Math.min(1/shotLimit('rifleA').rate,1/shotLimit('rifleB').rate);
  let passed=0;const n=400;
  for(let i=0;i<n;i++){if(guard.admit(shot(i%2?'rifleA':'rifleB'),[0,1.6,0]))passed++;t+=gap/2;}
  // Each rifle fired at its own full rate: alone, every shot would pass; together, about the rate of one.
  expect(passed).toBeLessThan(n*.75);
 });
 it('still lets a player switch weapons and fire at once, as a real switch takes far longer than a shot',()=>{
  let t=0;const guard=new ShotGuard(()=>t),op=shotLimit('operator');
  expect(guard.admit(shot('operator'),[0,1.6,0])).toBe(true);
  // The quickest switch in the game takes well over this.
  t+=.5;expect(guard.admit(shot('sheriff'),[0,1.6,0])).toBe(true);
  t+=1/op.rate;expect(guard.admit(shot('operator'),[0,1.6,0])).toBe(true);
  expect(RATE_SLACK/shotLimit('sheriff').rate).toBeLessThan(.5);
 });
});

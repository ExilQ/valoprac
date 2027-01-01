// 13.56: a counted run that is still on its way survives a reload while its ticket lasts.
import {indexedDB as fakeIndexedDB} from 'fake-indexeddb';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {RankingError,type RankingApi} from '../ranking/api';
import {indexedPending,type PendingRun,type PendingStore} from '../ranking/pending';
import {createRanking,RANKING_STORAGE_KEY} from '../ranking/useRanking';
import type {SessionData} from '../engine/types';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {CHALLENGE_CONDITIONS} from '../ranking/challenge';

const DAY={day:'2026-12-28',conditions:CHALLENGE_CONDITIONS,task:'exposure',rules:CURRENT_SIMULATION_RULES};

const saved=new Map<string,string>();
beforeEach(()=>{saved.clear();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
 getItem:(k:string)=>saved.get(k)??null,setItem:(k:string,v:string)=>{saved.set(k,v);},removeItem:(k:string)=>{saved.delete(k);}}});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');});

const KEY='k'.repeat(43);
function memory():PendingStore&{rows:Map<string,PendingRun>}{
 const rows=new Map<string,PendingRun>();
 return {rows,save:async j=>{rows.set(j.session,structuredClone(j));},remove:async s=>{rows.delete(s);},all:async()=>[...rows.values()].map(j=>structuredClone(j))};
}
function api(submits:unknown[]){
 const calls:string[]=[];
 const answer=(what:string,usual:unknown,list:unknown[]=[])=>async()=>{calls.push(what);const v=list.length?list.shift():usual;if(v instanceof Error)throw v;return v;};
 const day=DAY;
 return {calls,api:{board:answer('board',{now:Date.now(),open:true,busy:false,yesterday:'2026-12-27',me:null,board:{...day,ends:Date.now()+3_600_000,players:0,mine:null,entries:[]}}),
  ticket:answer('ticket',{...day,ticket:'t.t',run:'r1',seed:7,expires:Date.now()+600_000,left:2}),submit:answer('submit',{run:'r1'},submits),
  run:answer('run',{run:'r1',state:'counted',reason:null,score:9,best:{rank:1,score:9,accuracy:1}}),name:answer('name',{name:'나무'}),
  report:answer('report',{ok:true}),leave:answer('leave',{ok:true})} as unknown as RankingApi};
}
const session={id:'s1',duration:60,exercise:{completed:true},replay:{}} as unknown as SessionData;
const fast={encode:async()=>new Uint8Array([31,139,8]),pause:async()=>{}};

describe('a run on its way',()=>{
 it('is kept while the service is away, sent after a reload, and forgotten once it arrived',async()=>{
  saved.set(RANKING_STORAGE_KEY,JSON.stringify({key:KEY,name:'나무',hidden:[]}));
  const pending=memory(),away=()=>new RankingError('offline');
  const before=createRanking(api(Array.from({length:7},away)).api,{...fast,pending});
  await vi.waitFor(()=>expect(before.getState().outcome).toBeNull());
  expect(await before.getState().begin()).toBeNull();before.getState().complete(session);
  await vi.waitFor(()=>expect(before.getState().outcome?.state).toBe('unsent'));
  expect([...pending.rows.keys()]).toEqual(['s1']);expect(pending.rows.get('s1')!.file).toEqual(new Uint8Array([31,139,8]));
  // The page is opened again: the run is sent by itself.
  const later=api([]),after=createRanking(later.api,{...fast,pending});
  await vi.waitFor(()=>expect(after.getState().outcome?.state).toBe('counted'));
  expect(later.calls).toContain('submit');expect(pending.rows.size).toBe(0);
 });
 it('drops a run whose ticket ran out or that belongs to another key',async()=>{
  saved.set(RANKING_STORAGE_KEY,JSON.stringify({key:KEY,name:'나무',hidden:[]}));
  const pending=memory(),run={...DAY,seed:7,ticket:'t.t',run:'r1'};
  await pending.save({session:'old',key:KEY,run:{...run,expires:Date.now()-1},file:new Uint8Array([1])});
  await pending.save({session:'theirs',key:'z'.repeat(43),run:{...run,expires:Date.now()+600_000},file:new Uint8Array([1])});
  const {api:service,calls}=api([]),ranking=createRanking(service,{...fast,pending});
  await vi.waitFor(()=>expect(pending.rows.size).toBe(0));
  expect(calls).not.toContain('submit');expect(ranking.getState().outcome).toBeNull();
 });
 it('13.75: sends every run left on its way, not only the newest one shown',async()=>{
  saved.set(RANKING_STORAGE_KEY,JSON.stringify({key:KEY,name:'나무',hidden:[]}));
  const pending=memory(),run={...DAY,seed:7,ticket:'t.t',run:'r1'};
  await pending.save({session:'older',key:KEY,run:{...run,expires:Date.now()+300_000},file:new Uint8Array([1])});
  await pending.save({session:'newer',key:KEY,run:{...run,expires:Date.now()+600_000},file:new Uint8Array([2])});
  const {api:service,calls}=api([]),ranking=createRanking(service,{...fast,pending});
  await vi.waitFor(()=>expect(pending.rows.size).toBe(0));
  expect(calls.filter(c=>c==='submit')).toHaveLength(2);
  await vi.waitFor(()=>expect(ranking.getState().outcome).toMatchObject({session:'newer',state:'counted'}));
 });
 it('lasts in IndexedDB',async()=>{
  const store=indexedPending(fakeIndexedDB)!,run={...DAY,seed:7,ticket:'t.t',run:'r1',expires:1};
  await store.save({session:'a',key:KEY,run,file:new Uint8Array([4,5])});
  expect((await store.all()).map(j=>[j.session,[...j.file]])).toEqual([['a',[4,5]]]);
  await store.remove('a');expect(await store.all()).toEqual([]);
  expect(indexedPending(undefined)).toBeNull();
 });
});

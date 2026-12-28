import 'fake-indexeddb/auto';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {clearActiveTraining,saveActiveTraining,setActiveTraining} from '../app/activeTraining';
import {isStaleChunkError,RELOAD_KEY,reloadForNewBuild} from '../app/staleChunks';
import {useApp} from '../app/store';
import {loadSettingsForApplication,SETTINGS_KEY} from '../config/settings';
import {keepStorage,nearlyFull,PERSIST_ASKED_KEY} from '../storage/persist';
import {VersusLink} from '../versus/link';
import {SAVED_FOR_MATCH,setVersusLinkFactory,useVersus} from '../versus/store';

// 13.55 keeping records: a quick match found during training saves that training first, a page left
// open across a deploy reloads instead of showing the error screen, the browser is asked to keep the
// records, and a settings move is not marked done before the moved profile is saved.

class FakeSocket{readyState=1;sent:string[]=[];onopen=null;onmessage=null;onclose:(()=>void)|null=null;onerror=null;
 send(text:string){this.sent.push(text);}close(){this.readyState=3;}}
const memory=(entries:Record<string,string>={},fail:(key:string)=>boolean=()=>false)=>{const map=new Map(Object.entries(entries));
 return {map,getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{if(fail(k))throw new Error('quota');map.set(k,v);}};};

describe('13.55 a quick match during training',()=>{
 const initial={...useVersus.getInitialState()},app=useApp.getState();
 afterEach(()=>{vi.useRealTimers();useVersus.getState().leave();useVersus.setState(initial);useApp.setState(app,true);});
 it('ends and saves the running training before the arena opens',()=>{
  vi.useFakeTimers();
  setVersusLinkFactory(code=>new VersusLink(code,new FakeSocket(),()=>0));
  const order:string[]=[],saver=()=>{order.push(`saved on ${useApp.getState().screen}`);return true;};
  useApp.setState({screen:'training'});setActiveTraining(saver);
  useVersus.getState().findMatch();const host=useVersus.getState().link!;
  host.receive('{"t":"hello","role":"host","peer":true,"open":true}');host.receive('{"t":"h","v":2}');
  vi.advanceTimersByTime(3000);
  expect(useVersus.getState().started).not.toBeNull();
  expect(order).toEqual(['saved on training']);expect(useApp.getState().notice).toBe(SAVED_FOR_MATCH);
  clearActiveTraining(saver);
 });
 it('says nothing when there was no training to keep',()=>{
  setActiveTraining(()=>false);expect(saveActiveTraining()).toBe(false);
  setActiveTraining(()=>{throw new Error('gone');});expect(saveActiveTraining()).toBe(false);
  setActiveTraining(null);expect(saveActiveTraining()).toBe(false);
 });
 it('lets only the newest runtime unregister',()=>{
  const a=()=>true,b=()=>true;setActiveTraining(a);setActiveTraining(b);clearActiveTraining(a);expect(saveActiveTraining()).toBe(true);
  clearActiveTraining(b);expect(saveActiveTraining()).toBe(false);
 });
});

describe('13.55 a page left open across a deploy',()=>{
 it('tells a missing code file from other errors',()=>{
  expect(isStaleChunkError(new TypeError('Failed to fetch dynamically imported module: https://valoprac.trade/assets/History-abc.js'))).toBe(true);
  expect(isStaleChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
  expect(isStaleChunkError(new Error('error loading dynamically imported module'))).toBe(true);
  expect(isStaleChunkError(new Error('Cannot read properties of undefined'))).toBe(false);
  expect(isStaleChunkError(new TypeError('Failed to fetch'))).toBe(false);
 });
 it('reloads once a minute at most, so an outage cannot loop',()=>{
  const store=memory(),reload=vi.fn();
  expect(reloadForNewBuild(store,reload,100_000)).toBe(true);expect(store.map.get(RELOAD_KEY)).toBe('100000');
  expect(reloadForNewBuild(store,reload,130_000)).toBe(false);
  expect(reloadForNewBuild(store,reload,160_000)).toBe(true);expect(reload).toHaveBeenCalledTimes(2);
  // Storage that cannot hold the mark never reloads, rather than reload forever.
  expect(reloadForNewBuild(memory({},()=>true),reload,500_000)).toBe(false);expect(reload).toHaveBeenCalledTimes(2);
 });
});

describe('13.55 keeping the records',()=>{
 it('asks the browser once to keep storage',async()=>{
  const flags=memory(),api={persisted:vi.fn(async()=>false),persist:vi.fn(async()=>true),estimate:vi.fn()};
  expect(await keepStorage(api,flags)).toBe(true);expect(flags.map.get(PERSIST_ASKED_KEY)).toBe('1');
  expect(await keepStorage(api,flags)).toBe(false);expect(api.persist).toHaveBeenCalledTimes(1);
  expect(await keepStorage({...api,persisted:async()=>true},memory())).toBe(true);
  expect(await keepStorage(undefined,flags)).toBeNull();
 });
 it('warns when the space is nearly full',async()=>{
  expect(await nearlyFull({estimate:async()=>({usage:95,quota:100})})).toBe(true);
  expect(await nearlyFull({estimate:async()=>({usage:50,quota:100})})).toBe(false);
  expect(await nearlyFull({estimate:async()=>({})})).toBe(false);
  expect(await nearlyFull(undefined)).toBe(false);
 });
});

describe('13.55 settings moves',()=>{
 const old=JSON.stringify({eliminationRule:'head'});
 it('are not marked done when the moved profile could not be saved',()=>{
  const store=memory({[SETTINGS_KEY]:old},key=>key===SETTINGS_KEY);
  loadSettingsForApplication(store);
  expect([...store.map.keys()]).toEqual([SETTINGS_KEY]);expect(store.map.get(SETTINGS_KEY)).toBe(old);
 });
 it('are marked done together with the saved profile',()=>{
  const store=memory({[SETTINGS_KEY]:old});
  const loaded=loadSettingsForApplication(store);
  expect(loaded.eliminationRule).toBe('damage');expect(JSON.parse(store.map.get(SETTINGS_KEY)!).eliminationRule).toBe('damage');
  expect(store.map.size).toBeGreaterThan(1);
 });
});

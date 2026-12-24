import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-expect-error the hosting worker module is plain JavaScript without types.
import {createAccountHandler} from '../../worker/account.js';
// @ts-expect-error a plain JavaScript test double.
import {fakeGoogle} from '../../worker/testing/fakeGoogle.mjs';
import {autoSaveReplay,deleteAccountReplay,LINK_HINT,loadAccount,loadReplays,openAccountReplay,
 replayKey,resetReplayAccount,saveReplay,unlinkAccount,useReplayAccount} from '../app/replayAccount';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {replayRows} from '../ui/ReplayLibrary';
import {readReplayFile} from '../ui/ReplayViewer';

// 13.26: replays live in the player's Google account. The page's own code runs here against the real Worker
// code, with a stand-in for Google behind it.
const env={GOOGLE_CLIENT_ID:'client.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only-client-secret'},origin='https://valoprac.trade';
function finished():SessionData{
 const sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS)),recorder=new ReplayRecorder(sim);sim.running=true;
 for(let i=0;i<60;i++)sim.step(1/120,{...emptyInput(),fire:i>10,firePresses:i===11?1:0});sim.running=false;
 const replay=recorder.finish()!;recorder.dispose();return{...sim.snapshot(),replay};
}
let google:ReturnType<typeof fakeGoogle>,jar:Map<string,string>,stored:Map<string,string>,requests:string[],online:boolean;
beforeEach(()=>{
 google=fakeGoogle({clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET});jar=new Map();stored=new Map();requests=[];online=true;resetReplayAccount();
 const handle=createAccountHandler({fetcher:google.fetch});
 const go=async(path:string,init:RequestInit={})=>{
  if(!online)throw new TypeError('Failed to fetch');
  const headers=new Headers(init.headers);if(!headers.has('sec-fetch-site'))headers.set('sec-fetch-site','same-origin');
  if((init.method??'GET')!=='GET')headers.set('origin',origin);if(jar.size)headers.set('cookie',[...jar].map(([k,v])=>`${k}=${v}`).join('; '));
  requests.push((init.method??'GET')+' '+path);
  const reply:Response=await handle(new Request(origin+path,{method:init.method,body:init.body,headers}),env);
  for(const line of reply.headers.getSetCookie()){const pair=line.split(';')[0],at=pair.indexOf('=');
   if(/Max-Age=0(;|$)/.test(line))jar.delete(pair.slice(0,at));else jar.set(pair.slice(0,at),pair.slice(at+1));}
  return reply;
 };
 vi.stubGlobal('fetch',go);
 vi.stubGlobal('localStorage',{getItem:(k:string)=>stored.get(k)??null,setItem:(k:string,v:string)=>{stored.set(k,v);},removeItem:(k:string)=>{stored.delete(k);}});
});
afterEach(()=>{vi.unstubAllGlobals();});
async function link(){
 const address=(await fetch('/api/account/link')).headers.get('location')!,state=new URL(address).searchParams.get('state');
 await fetch(`/api/account/callback?state=${state}&code=${encodeURIComponent(google.consent(address,'player@example.test'))}`);await loadAccount(true);
}
describe('13.26 replays in the Google account',()=>{
 it('saves nothing and asks nobody while no account is linked',async()=>{
  await autoSaveReplay(finished());expect(requests).toEqual([]);
  await loadAccount();expect(useReplayAccount.getState().status).toBe('unlinked');expect(google.calls).toEqual([]);
 });
 it('saves a finished session by itself and plays the account copy with the same result',async()=>{
  await link();expect(useReplayAccount.getState()).toMatchObject({status:'linked',email:'player@example.test'});
  const session=finished();await autoSaveReplay(session);expect(useReplayAccount.getState().saves[session.id]).toBe('saved');
  resetReplayAccount();await loadAccount();await loadReplays();const [saved]=useReplayAccount.getState().replays!;
  expect(saved).toMatchObject({session:session.id,title:'자유 훈련장',literal:false,kills:session.replay!.final.score,seconds:.5});
  const bytes=await openAccountReplay(saved.id),opened=await readReplayFile({size:bytes.length,arrayBuffer:async()=>bytes.buffer as ArrayBuffer});
  expect(opened).toEqual(session.replay);expect((await new ReplayPlayer(opened).verify()).passed).toBe(true);
 });
 it('shows one row for a replay held both here and in the account',async()=>{
  await link();const here=finished(),only=finished();await autoSaveReplay(here);await loadReplays();
  const rows=replayRows([here,only],useReplayAccount.getState().replays!);expect(rows).toHaveLength(2);
  expect(rows.find(r=>r.key===here.id)).toMatchObject({account:expect.any(String),local:here});expect(rows.find(r=>r.key===only.id)?.account).toBeUndefined();
  expect(replayRows([],useReplayAccount.getState().replays!)).toHaveLength(1);
 });
 it('keeps the reason of a failed save and lets the player try again',async()=>{
  await link();const session=finished();online=false;await autoSaveReplay(session);
  expect(useReplayAccount.getState().saves[session.id]).toEqual({error:expect.stringContaining('인터넷')});
  online=true;await saveReplay(session.replay!,session.id,session.createdAt);expect(useReplayAccount.getState().saves[session.id]).toBe('saved');
  await saveReplay(session.replay!,session.id,session.createdAt);expect(requests.filter(r=>r==='POST /api/replays')).toHaveLength(1);
 });
 it('asks for a new link once Google no longer takes the old one',async()=>{
  await link();google.refresh.clear();google.access.clear();const session=finished();await autoSaveReplay(session);
  expect(useReplayAccount.getState().status).toBe('unlinked');expect(stored.has(LINK_HINT)).toBe(false);
  expect(useReplayAccount.getState().saves[session.id]).toEqual({error:expect.stringContaining('다시 연동')});
 });
 it('deletes from the account and unlinks without touching what is saved',async()=>{
  await link();const first=finished(),second=finished();await autoSaveReplay(first);await autoSaveReplay(second);await loadReplays();
  await deleteAccountReplay(useReplayAccount.getState().replays!.find(r=>r.session===first.id)!.id);
  expect(useReplayAccount.getState().replays!.map(r=>r.session)).toEqual([second.id]);expect(useReplayAccount.getState().saves[first.id]).toBeUndefined();
  await unlinkAccount();expect(google.files.size).toBe(1);await autoSaveReplay(finished());expect(google.files.size).toBe(1);
 });
 it('falls back to files where the site has no account server',async()=>{
  vi.stubGlobal('fetch',async()=>new Response('<!doctype html>',{status:200}));await loadAccount();expect(useReplayAccount.getState().status).toBe('unavailable');
 });
 it('asks again after a failed request, but not after an answer',async()=>{
  online=false;await loadAccount();expect(useReplayAccount.getState().status).toBe('unavailable');
  online=true;await loadAccount();expect(useReplayAccount.getState().status).toBe('unlinked');
  await loadAccount();expect(requests).toEqual(['GET /api/account']);
 });
 it('gives a file opened by hand one steady key',async()=>{
  const {replay}=finished(),key=await replayKey(replay!);expect(key).toMatch(/^file-[0-9a-f]{32}$/);expect(await replayKey(structuredClone(replay!))).toBe(key);
 });
});

import {IDBFactory} from 'fake-indexeddb';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-expect-error the hosting worker module is plain JavaScript without types.
import {createAccountHandler} from '../../worker/account.js';
// @ts-expect-error a plain JavaScript test double.
import {fakeGoogle} from '../../worker/testing/fakeGoogle.mjs';
import {CURRENT_SETTINGS_REVISION,DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData,type Settings} from '../engine/types';

// 13.32: results and preferences follow the player between browsers. Each "browser" here is a fresh copy of the
// site's own modules with its own storage and cookies; behind them stand the real Worker code and one stand-in Google.
const env={GOOGLE_CLIENT_ID:'client.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only-client-secret'},origin='https://valoprac.trade';
let google:ReturnType<typeof fakeGoogle>,requests:string[],online:boolean;
beforeEach(()=>{google=fakeGoogle({clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET});requests=[];online=true;});
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});

const template=(()=>{const sim=new Simulation('precision','rifleA',structuredClone(DEFAULT_SETTINGS));sim.running=true;
 for(let i=0;i<40;i++)sim.step(1/120,{...emptyInput(),fire:true});return sim.snapshot();})();
const session=(id:string,createdAt:number):SessionData=>({...structuredClone(template),id:'session-'+id,createdAt});
const DAY=86_400_000,NOW=Date.now();

function browser(){
 const stored=new Map<string,string>(),jar=new Map<string,string>(),database=new IDBFactory(),handle=createAccountHandler({fetcher:google.fetch});
 const go=async(path:string,init:RequestInit={})=>{
  if(!online)throw new TypeError('Failed to fetch');
  const headers=new Headers(init.headers);headers.set('sec-fetch-site','same-origin');
  if((init.method??'GET')!=='GET')headers.set('origin',origin);if(jar.size)headers.set('cookie',[...jar].map(([k,v])=>`${k}=${v}`).join('; '));
  requests.push((init.method??'GET')+' '+path.replace(/file_\d+/,'file'));
  const reply:Response=await handle(new Request(origin+path,{method:init.method,body:init.body,headers}),env);
  for(const line of reply.headers.getSetCookie()){const pair=line.split(';')[0],at=pair.indexOf('=');
   if(/Max-Age=0(;|$)/.test(line))jar.delete(pair.slice(0,at));else jar.set(pair.slice(0,at),pair.slice(at+1));}
  return reply;
 };
 /** Loads the site in this browser, as after a reload. */
 const open=async()=>{
  vi.resetModules();vi.stubGlobal('fetch',go);vi.stubGlobal('indexedDB',database);
  vi.stubGlobal('localStorage',{getItem:(k:string)=>stored.get(k)??null,setItem:(k:string,v:string)=>{stored.set(k,v);},removeItem:(k:string)=>{stored.delete(k);}});
  const [sync,account,history,{useApp},entries]=await Promise.all([import('../app/accountSync'),import('../app/replayAccount'),import('../storage/history'),
   import('../app/store'),import('../app/sync/entries')]);
  const link=async(email='player@example.test')=>{
   const address=(await go('/api/account/link')).headers.get('location')!,state=new URL(address).searchParams.get('state');
   await go(`/api/account/callback?state=${state}&code=${encodeURIComponent(google.consent(address,email))}`);await account.loadAccount(true);};
  await account.loadAccount();
  return{link,entries,history,account,sync,set:(patch:Partial<Settings>)=>useApp.getState().updateSettings(patch),
   settings:()=>useApp.getState().settings,shown:()=>useApp.getState().history.map(s=>s.id),app:useApp,
   ids:async()=>(await history.loadHistory()).map(s=>s.id),view:()=>sync.useAccountSync.getState(),
   syncNow:async(choice?:'account'|'browser')=>{requests=[];await sync.syncAccount(choice);return requests;}};
 };
 return{open,stored};
}
const filled=(over:Record<string,string>)=>(b:ReturnType<typeof browser>)=>{for(const [k,v] of Object.entries(over))b.stored.set(k,v);return b;};

describe('13.32 training results in every linked browser',()=>{
 it('asks the server nothing while no account is linked',async()=>{
  const a=await browser().open();await a.history.saveSession(session('a',NOW));expect(await a.syncNow()).toEqual([]);
 });
 it('joins what two browsers recorded, newest first, without shots or replays',async()=>{
  const A=browser(),B=browser();
  let a=await A.open();await a.history.saveSession(session('a1',NOW-3*DAY));await a.history.saveSession(session('a2',NOW-DAY));await a.link();await a.syncNow();
  const b=await B.open();await b.history.saveSession(session('b1',NOW-2*DAY));await b.link();await b.syncNow();
  expect(await b.ids()).toEqual(['session-a2','session-b1','session-a1']);expect(b.shown()).toEqual(await b.ids());
  const list=await b.history.loadHistory();expect(list[0].shots).toEqual([]);expect(list[1].shots.length).toBeGreaterThan(0);
  expect(list[0].summary).toEqual(session('a2',0).summary);expect(list[0]).not.toHaveProperty('account');
  a=await A.open();await a.syncNow();expect(await a.ids()).toEqual(await b.ids());
  expect((await a.history.loadHistory())[0].shots.length).toBeGreaterThan(0);
 });
 it('sends a session once and only its own period again',async()=>{
  const a=await browser().open();await a.link();await a.history.saveSession(session('old',NOW-40*DAY));await a.syncNow();
  expect(await a.syncNow()).toEqual(['GET /api/sync','GET /api/sync/file']);
  await a.history.saveSession(session('new',NOW));const sent=(await a.syncNow()).filter(r=>r.startsWith('PUT'));
  expect(sent).toHaveLength(1);expect(sent[0]).toMatch(/\/api\/sync\/history-[0-9a-f]{12}-\d{6}[abc]$/);
  expect([...google.files.values()].filter(f=>f.name.startsWith('history-'))).toHaveLength(2);
 });
 it('keeps a session finished offline and sends it on the next sync',async()=>{
  const a=await browser().open();await a.link();await a.history.saveSession(session('a',NOW));online=false;await a.syncNow();
  expect(a.view()).toMatchObject({phase:'error',message:expect.stringContaining('인터넷')});expect(google.files.size).toBe(0);
  online=true;await a.syncNow();expect(a.view().phase).toBe('idle');expect([...google.files.values()].some(f=>f.name.startsWith('history-'))).toBe(true);
 });
 it('deletes the results everywhere, and neither browser brings them back',async()=>{
  const A=browser(),B=browser(),a=await A.open();await a.history.saveSession(session('a',NOW-DAY));await a.link();await a.syncNow();
  let b=await B.open();await b.history.saveSession(session('b',NOW-2*DAY));await b.link();await b.syncNow();expect(await b.ids()).toHaveLength(2);
  await b.sync.clearAccountHistory();expect(await b.ids()).toEqual([]);expect([...google.files.values()].some(f=>f.name.startsWith('history-'))).toBe(false);
  const again=await A.open();await again.history.saveSession(session('later',Date.now()+1000));await again.syncNow();expect(await again.ids()).toEqual(['session-later']);
  b=await B.open();await b.syncNow();expect(await b.ids()).toEqual(['session-later']);
 });
 it('sends a result again when another browser\'s delete took the file it had just gone into',async()=>{
  const A=browser(),B=browser(),a=await A.open();await a.link();await a.history.saveSession(session('old',NOW-DAY));await a.syncNow();
  const later=Date.now()+60_000;await a.history.saveSession(session('later',later));await a.syncNow();
  // B's delete listed the files before that upload and removes them after it.
  const b=await B.open();await b.link();await b.syncNow();await b.sync.clearAccountHistory();
  expect([...google.files.values()].some(f=>f.name.startsWith('history-'))).toBe(false);
  const again=await A.open();await again.syncNow();expect(await again.ids()).toEqual(['session-later']);
  expect([...google.files.values()].filter(f=>f.name.startsWith('history-'))).toHaveLength(1);
 });
 it('starts over for another account and after the app folder was emptied by hand',async()=>{
  const a=await browser().open();await a.history.saveSession(session('a',NOW));await a.link();await a.syncNow();
  google.files.clear();await a.syncNow();expect([...google.files.values()].filter(f=>f.name.startsWith('history-'))).toHaveLength(1);
  await a.account.unlinkAccount();await a.sync.forgetAccountSync();expect(await a.ids()).toEqual(['session-a']);
  await a.link('other@example.test');await a.syncNow();
  expect([...google.files.values()].filter(f=>f.owner==='other@example.test').map(f=>f.name).sort()).toEqual([expect.stringMatching(/^history-/),'settings']);
 });
 it('sends its own older results even when newer ones from the account fill this browser',async()=>{
  const a=await browser().open();await a.link();
  for(let i=0;i<3;i++)await a.history.saveSession(session('far'+i,NOW-i*DAY));
  await a.syncNow();
  const b=await browser().open();await b.history.saveSession(session('own',NOW-60*DAY));await b.link();
  const keep=b.history.RETENTION as {sessions:number},before=keep.sessions;keep.sessions=3;
  try{await b.syncNow();}finally{keep.sessions=before;}
  expect(await b.ids()).toEqual(['session-far0','session-far1','session-far2']);
  const c=await browser().open();await c.link();await c.syncNow();expect(await c.ids()).toContain('session-own');
 });
 it('asks for the account again when the first question went unanswered',async()=>{
  const A=browser(),a=await A.open();await a.link();await a.syncNow();
  online=false;const again=await A.open();expect(again.account.useReplayAccount.getState().status).toBe('unavailable');
  await again.history.saveSession(session('a',NOW));online=true;
  expect((await again.syncNow()).some(r=>r.startsWith('PUT /api/sync/history-'))).toBe(true);
 });
 it('shows what arrived even when sending its own results fails after that',async()=>{
  const a=await browser().open();await a.history.saveSession(session('a',NOW));await a.link();await a.syncNow();
  const b=await browser().open(),go=globalThis.fetch;await b.history.saveSession(session('b',NOW-DAY));await b.link();
  vi.stubGlobal('fetch',(path:string,init?:RequestInit)=>init?.method==='PUT'?Promise.reject(new TypeError('Failed to fetch')):go(path,init));
  await b.syncNow();expect(b.view().phase).toBe('error');expect(b.shown()).toEqual(['session-a','session-b']);
 });
 it('shows the delete at once and finishes it later when a file could not be removed',async()=>{
  const a=await browser().open(),go=globalThis.fetch,files=()=>[...google.files.values()].filter(f=>f.name.startsWith('history-'));
  await a.link();await a.history.saveSession(session('a',NOW));await a.history.saveSession(session('b',NOW-40*DAY));await a.syncNow();
  await a.app.getState().refreshHistory();expect(a.shown()).toHaveLength(2);expect(files()).toHaveLength(2);
  vi.stubGlobal('fetch',(path:string,init?:RequestInit)=>init?.method==='DELETE'?Promise.reject(new TypeError('Failed to fetch')):go(path,init));
  await expect(a.sync.clearAccountHistory()).rejects.toThrow('인터넷');expect(a.shown()).toEqual([]);expect(files()).toHaveLength(2);
  // Dated into the period of the file left behind.
  const later=session('later',Date.now()+1000);await a.history.saveSession(later);
  vi.stubGlobal('fetch',go);await a.syncNow();expect(a.view().phase).toBe('idle');expect(await a.ids()).toEqual([later.id]);
  expect(files().map(f=>f.name.slice(-7))).toEqual([(await import('../app/sync/sessions')).periodOf(later.createdAt)]);
 });
 it('skips results it cannot read instead of failing',async()=>{
  const {readSessions,writeSessions}=await import('../app/sync/sessions'),good=session('good',NOW);
  const text=writeSessions([good,{...good,id:'<b>'},{...good,mode:'future'} as never,{...good,summary:{}} as never]);
  expect(readSessions(text).map(s=>s.id)).toEqual([good.id]);expect(readSessions('{')).toEqual([]);expect(readSessions('{"schema":2}')).toEqual([]);
 });
 it('keeps full detail for the newest sessions recorded here even when many came from elsewhere',async()=>{
  const {saveSession,mergeAccountSessions,loadHistory}=await (await browser().open()).history,keep={sessions:12,detailed:2};
  for(let i=0;i<4;i++)await saveSession(session('own'+i,NOW-(20-i)*DAY),keep);
  const {readSessions,writeSessions}=await import('../app/sync/sessions');
  expect(await mergeAccountSessions(readSessions(writeSessions(Array.from({length:10},(_,i)=>session('far'+i,NOW-i*DAY)))),keep)).toBe(10);
  const list=await loadHistory();expect(list).toHaveLength(12);expect(list.filter(s=>s.shots.length).map(s=>s.id)).toEqual(['session-own3','session-own2']);
 });
});

describe('13.32 preferences in every linked browser',()=>{
 it('gives a new browser the account\'s preferences without asking, and leaves its graphics alone',async()=>{
  const a=await browser().open();a.set({sensitivity:.42,crosshairColor:'#ff00ff',graphicsPreset:'ultra',practiceMap:'duel'});
  const {storeAimKey}=await import('../config/aimKey');storeAimKey('KeyQ');await a.link();await a.syncNow();
  const B=browser(),b=await B.open();const before=b.settings();await b.link();await b.syncNow();
  expect(b.settings()).toMatchObject({sensitivity:.42,crosshairColor:'#ff00ff',graphicsPreset:before.graphicsPreset,practiceMap:before.practiceMap});
  expect(b.view().choice).toBe(false);expect(B.stored.get('valoprac-aim-key-v1')).toBe('KeyQ');
  expect(JSON.parse(B.stored.get('tactical-aim-settings-v1')!).sensitivity).toBe(.42);
 });
 it('merges changes to different settings and settles',async()=>{
  const A=browser(),B=browser();let a=await A.open();a.set({sensitivity:.42});await a.link();await a.syncNow();
  let b=await B.open();await b.link();await b.syncNow();b.set({fov:90});await b.syncNow();
  a=await A.open();a.set({volume:.1});await a.syncNow();expect(a.settings()).toMatchObject({sensitivity:.42,fov:90,volume:.1});
  b=await B.open();await b.syncNow();expect(b.settings()).toMatchObject({sensitivity:.42,fov:90,volume:.1});
  expect((await b.syncNow()).some(r=>r.startsWith('PUT'))).toBe(false);
 });
 it('asks which side to keep when two browsers that never met differ',async()=>{
  const a=await browser().open();a.set({sensitivity:.42});await a.link();await a.syncNow();
  for(const [choice,expected] of [['account',.42],['browser',.6]] as const){
   const b=await browser().open();b.set({sensitivity:.6});await b.history.saveSession(session('from-'+choice,NOW));await b.link();await b.syncNow();
   expect(b.view().choice).toBe(true);expect(b.settings().sensitivity).toBe(.6);expect(await b.ids()).toContain('session-from-'+choice);
   await b.syncNow(choice);expect(b.view().choice).toBe(false);expect(b.settings().sensitivity).toBe(expected);
  }
  const c=await browser().open();await c.link();await c.syncNow();expect(c.settings().sensitivity).toBe(.6);
 });
 it('never changes settings under a running session',async()=>{
  const A=browser(),B=browser();let a=await A.open();a.set({sensitivity:.42});await a.link();await a.syncNow();
  const b=await B.open();await b.link();await b.syncNow();b.set({sensitivity:.5});await b.syncNow();
  a=await A.open();a.app.setState({screen:'training'});await a.syncNow();expect(a.settings().sensitivity).toBe(.42);
  a.app.setState({screen:'menu'});await a.syncNow();expect(a.settings().sensitivity).toBe(.5);
 });
 it('leaves the settings alone when training starts while they are on their way',async()=>{
  const A=browser(),B=browser();let a=await A.open();a.set({sensitivity:.42});await a.link();await a.syncNow();
  const b=await B.open();await b.link();await b.syncNow();b.set({sensitivity:.5});await b.syncNow();
  a=await A.open();const go=globalThis.fetch;let downloads=0;
  vi.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{const reply=await go(path,init);
   if(path.startsWith('/api/sync/')&&!init?.method){downloads++;a.app.setState({screen:'training'});}return reply;});
  await a.syncNow();expect(downloads).toBeGreaterThan(0);expect(a.settings().sensitivity).toBe(.42);
  vi.stubGlobal('fetch',go);a.app.setState({screen:'menu'});await a.syncNow();expect(a.settings().sensitivity).toBe(.5);
 });
 it('merges again when another computer saved its settings in between',async()=>{
  const A=browser(),B=browser(),a=await A.open();await a.link();await a.syncNow();
  const world=()=>({fetch:globalThis.fetch,localStorage,indexedDB});
  const enter=(w:ReturnType<typeof world>)=>{for(const [name,value] of Object.entries(w))vi.stubGlobal(name,value);};
  const b=await B.open(),atB=world();await b.link();await b.syncNow();b.set({volume:.1});
  const again=await A.open(),atA=world();again.set({sensitivity:.42});
  // Two computers share no lock.
  let crossed=false;vi.stubGlobal('navigator',{});
  vi.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{
   if(path==='/api/sync/settings'&&!crossed){crossed=true;enter(atB);await b.sync.syncAccount();enter(atA);}
   return atA.fetch(path,init);});
  await again.syncNow();expect(crossed).toBe(true);expect(again.view().phase).toBe('idle');
  expect(again.settings()).toMatchObject({sensitivity:.42,volume:.1});
  const c=await browser().open();await c.link();await c.syncNow();expect(c.settings()).toMatchObject({sensitivity:.42,volume:.1});
 });
 it('joins saved drills and best scores of a browser and an account that never met, whichever side is kept',async()=>{
  const drills='valoprac-saved-drills-v1',best='valoprac-exercise-records-v1';
  const list=(...codes:string[])=>JSON.stringify(codes.map(code=>({code}))),score=(n:number)=>JSON.stringify([{key:'k',score:n,recordedAt:1}]);
  const a=await filled({[drills]:list('a'),[best]:score(5)})(browser()).open();a.set({sensitivity:.42});await a.link();await a.syncNow();
  for(const choice of [undefined,'account','browser'] as const){
   const B=filled({[drills]:list('b-'+choice),[best]:score(choice?9:3)})(browser()),b=await B.open();
   if(choice)b.set({sensitivity:.6});await b.link();await b.syncNow(choice);
   expect(b.view().choice).toBe(false);const codes=(JSON.parse(B.stored.get(drills)!) as {code:string}[]).map(d=>d.code);
   expect(codes).toContain('a');expect(codes).toContain('b-'+choice);expect(B.stored.get(best)).toBe(score(choice?9:5));
  }
 });
 it('keeps best scores deleted, here and in the other browser',async()=>{
  const best='valoprac-exercise-records-v1',row=JSON.stringify([{key:'k',score:5,recordedAt:1}]);
  const A=filled({[best]:row})(browser()),B=browser();let a=await A.open();await a.link();await a.syncNow();
  const b=await B.open();await b.link();await b.syncNow();expect(B.stored.get(best)).toBe(row);
  a=await A.open();const {clearExerciseBests,loadExerciseBests}=await import('../training/exercises/personalBest');
  expect(clearExerciseBests()).toBe(true);await a.syncNow();expect(loadExerciseBests()).toEqual([]);
  const again=await B.open();await again.syncNow();expect(B.stored.get(best)).toBe('[]');
 });
 it('lets no screen hold a synced preference in a state that would miss what arrives',()=>{
  const files=import.meta.glob<string>(['../ui/**/*.tsx','../aim/ui/**/*.tsx'],{query:'?raw',import:'default',eager:true});
  // The HUD draws the knife during training, when nothing arrives.
  const loose=/useState(<\w+>)?\((\(\)=>)?load(AimKey|InspectKey|EnemyHighlight|ArenaTone|ArenaPatterns|WeaponFinishes|KnifeSkin|CrosshairProfiles|CalibrationProfiles|Drills)\b/;
  expect(Object.keys(files).filter(name=>loose.test(files[name]))).toEqual(['../ui/GameHUD.tsx']);
 });
 it('syncs by itself after a preference with a storage key of its own changed, and then rests',async()=>{
  const A=browser(),a=await A.open();await a.link();await a.syncNow();
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval']});
  try{
   const settle=async()=>{await vi.waitFor(()=>expect(a.view().phase).toBe('idle'));await a.sync.syncAccount();};
   a.sync.startAccountSync();await settle();requests=[];
   await vi.advanceTimersByTimeAsync(60_000);expect(requests).toEqual([]);
   const {storeAimKey}=await import('../config/aimKey');storeAimKey('KeyQ');await vi.advanceTimersByTimeAsync(20_000);
   await vi.waitFor(()=>expect(requests).toContain('PUT /api/sync/settings'));await settle();requests=[];
   await vi.advanceTimersByTimeAsync(60_000);expect(requests).toEqual([]);
  }finally{a.sync.resetAccountSync();vi.useRealTimers();}
 });
 it('combines lists both sides added to and keeps the better score',async()=>{
  const {mergeEntries,baseOf}=await import('../app/sync/entries'),key='store/valoprac-saved-drills-v1',best='store/valoprac-exercise-records-v1';
  const drills=(...codes:string[])=>JSON.stringify(codes.map(code=>({code}))),score=(n:number)=>JSON.stringify([{key:'k',score:n,recordedAt:1}]);
  const base=baseOf({[key]:drills('a'),[best]:score(1)});
  const merged=mergeEntries({[key]:drills('a','b'),[best]:score(5)},{[key]:drills('a','c'),[best]:score(9)},base);
  expect(merged[key]).toBe(drills('a','b','c'));expect(merged[best]).toBe(score(9));
  expect(mergeEntries({[key]:drills()},{[key]:drills('a')},base)[key]).toBe(drills());
 });
});

describe('13.32 today\'s training on two computers',()=>{
 it('counts every finished day and goes on with the routine that is further along',async()=>{
  const {mergeEntries}=await import('../app/sync/entries'),key='store/valoprac-daily-v1';
  const daily=(days:string[],day:string,...done:boolean[])=>JSON.stringify({minutes:20,run:{day,steps:done.map(d=>({done:d}))},days});
  const merged=(a:string,b:string)=>JSON.parse(String(mergeEntries({[key]:a},{[key]:b},{})[key])) as {days:string[];run:{day:string;steps:{done:boolean}[]}};
  const same=merged(daily(['2026-12-20','2026-12-22'],'2026-12-24',true,false),daily(['2026-12-21','2026-12-22'],'2026-12-24',true,true));
  expect(same.days).toEqual(['2026-12-20','2026-12-21','2026-12-22']);expect(same.run.steps.every(s=>s.done)).toBe(true);
  expect(merged(daily([],'2026-12-24',false),daily([],'2026-12-23',true)).run.day).toBe('2026-12-24');
 });
});

describe('13.32 the settings file',()=>{
 it('carries preferences over and refuses other files',async()=>{
  const a=await browser().open();a.set({sensitivity:.42,graphicsPreset:'ultra'});const text=JSON.stringify(a.entries.settingsDocument(a.entries.readEntries()));
  expect(text).not.toContain('graphicsPreset');
  const b=await filled({'valoprac-knife-skin-v1':'tanto'})(browser()).open();b.entries.applyEntries(b.entries.parseSettingsDocument(text).entries,b.set);
  expect(b.settings().sensitivity).toBe(.42);expect(localStorage.getItem('valoprac-knife-skin-v1')).toBe('tanto');
  for(const bad of ['','[]','{"schema":1}',JSON.stringify({...JSON.parse(text),kind:'history'})])expect(()=>b.entries.parseSettingsDocument(bad)).toThrow('설정 파일이 아닙니다');
  expect(()=>b.entries.parseSettingsDocument(JSON.stringify({...JSON.parse(text),revision:CURRENT_SETTINGS_REVISION+1}))).toThrow('새로운 버전');
  const odd=b.entries.parseSettingsDocument(JSON.stringify({...JSON.parse(text),entries:{'settings/fov':9999,'settings/practiceMap':'duel','store/evil':'x'}}));
  expect(odd.entries).toEqual({'settings/fov':120});
 });
});

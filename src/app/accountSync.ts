import {create} from 'zustand';
import {clearHistory,dropSessionsUntil,forgetAccountMarks,markUploaded,mergeAccountSessions,sessionsToUpload} from '../storage/history';
import type {SessionData} from '../engine/types';
import {accountHint} from './accountHint';
import {accountMessage,api,AccountError,loadAccount,useReplayAccount} from './replayAccount';
import {useApp} from './store';
import {applyEntries,baseOf,firstBase,mergeEntries,openChoices,parseSettingsDocument,PREFERENCES,readEntries,settingsDocument,type Base,type Entries} from './sync/entries';
import {historyFile,periodOf,readSessions,writeSessions} from './sync/sessions';

/**
 * 13.32: keeps training results and preferences the same in every browser linked to one Google account. The files lie
 * in the hidden app folder the replays already use; worker/account.js passes them through and stores nothing.
 *
 * Results only ever add up: each browser writes files of its own and reads everyone's. Preferences are one file,
 * merged entry by entry against what both sides held after the last sync (sync/entries.ts).
 */
const STATE_KEY='valoprac-account-sync-v1',MAX_PLAIN_BYTES=48_000_000;
interface SyncState {device:string;email:string|null;/** File versions already read. */seen:Record<string,string>;base:Base|null;/** Results up to this time were deleted. */cleared:number;at:number;}
interface RemoteFile {id:string;name:string;version:string;}
export type SyncPhase='idle'|'syncing'|'error';
interface SyncView {phase:SyncPhase;at:number;message:string;/** The account and this browser hold different preferences and never met. */choice:boolean;}
const EMPTY:SyncView={phase:'idle',at:0,message:'',choice:false};
export const useAccountSync=create<SyncView>(()=>({...EMPTY}));
const show=useAccountSync.setState;

const newDevice=()=>[...crypto.getRandomValues(new Uint8Array(6))].map(b=>b.toString(16).padStart(2,'0')).join('');
function readState():SyncState{
 try{const s=JSON.parse(localStorage.getItem(STATE_KEY)??'null') as SyncState|null;
  if(s&&/^[0-9a-f]{12}$/.test(s.device)&&s.seen&&typeof s.seen==='object'&&Number.isSafeInteger(s.cleared))return s;}catch{/* starts over */}
 return{device:newDevice(),email:null,seen:{},base:null,cleared:0,at:0};
}
function writeState(state:SyncState){try{localStorage.setItem(STATE_KEY,JSON.stringify(state));}catch{/* the next sync reads the files again */}}

async function streamed(bytes:Uint8Array<ArrayBuffer>,through:CompressionStream|DecompressionStream,limit:number){
 const reader=new Blob([bytes]).stream().pipeThrough(through as ReadableWritablePair<Uint8Array,Uint8Array<ArrayBuffer>>).getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];
 for(let size=0;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw new AccountError('size');}chunks.push(Uint8Array.from(value));}
 return new Blob(chunks);
}
async function download(file:RemoteFile){
 const bytes=new Uint8Array(await (await api('/api/sync/'+file.id)).arrayBuffer());
 return(await streamed(bytes,new DecompressionStream('gzip'),MAX_PLAIN_BYTES)).text();
}
/** `over`: the version this text was made from ('' for no file yet). If the account holds another by now, nothing is
 * written and the error is `changed`. */
async function upload(name:string,text:string,over?:string){
 const body=await streamed(Uint8Array.from(new TextEncoder().encode(text)),new CompressionStream('gzip'),MAX_PLAIN_BYTES);
 return await (await api('/api/sync/'+name,{method:'PUT',body,
  headers:{'Content-Type':'application/gzip',...(over===undefined?{}:{'X-Sync-Over':over||'none'})}})).json() as RemoteFile;
}
const CLEARED=/^cleared-(\d{1,15})$/;
async function list(){return((await (await api('/api/sync')).json()) as {files:RemoteFile[]}).files;}

/** Results: take in what is new in the account, then add this browser's own. `changed` is called when the stored
 * history is no longer the one shown, even if a later step fails. */
async function syncHistory(state:SyncState,files:RemoteFile[],changed:()=>void){
 const markers=files.map(f=>Number(CLEARED.exec(f.name)?.[1]??0)),cleared=Math.max(0,...markers);
 if(cleared>state.cleared){if(await dropSessionsUntil(cleared))changed();state.cleared=cleared;state.seen={};
  // That delete may have taken a file a newer result had just gone into: whatever is left here is sent again.
  await forgetAccountMarks();}
 else if(state.cleared>cleared)await upload('cleared-'+state.cleared,'{}');
 const history=files.filter(f=>f.name.startsWith('history-')),present=new Set(history.map(f=>f.id));
 // Someone emptied the app folder by hand: what this browser had sent is sent again.
 if(Object.keys(state.seen).some(id=>!present.has(id))){await forgetAccountMarks();state.seen={};}
 // Read before anything comes in: newer results may push these out of this browser, but not out of the account.
 const pending=await sessionsToUpload();
 const own=new Map<string,SessionData[]>(),mine=`history-${state.device}-`;
 const read=async(file:RemoteFile)=>{const all=readSessions(await download(file)),sessions=all.filter(s=>s.createdAt>state.cleared);
  if(file.name.startsWith(mine))own.set(file.name,[...own.get(file.name)??[],...sessions]);
  // Everything in it was deleted: an earlier delete did not get as far as this file.
  if(all.length&&!sessions.length){await api('/api/sync/'+file.id,{method:'DELETE'});return null;}
  return sessions;};
 // Newest period first, stored together: what arrived before a connection broke off is kept.
 const news:SessionData[]=[],versions:Record<string,string>={};
 try{for(const file of history.sort((a,b)=>a.name.slice(-7)<b.name.slice(-7)?1:-1)){
  if(state.seen[file.id]===file.version)continue;
  const sessions=await read(file);if(sessions){news.push(...sessions);versions[file.id]=file.version;}
 }}finally{if(Object.keys(versions).length){
  if(await mergeAccountSessions(news))changed();
  Object.assign(state.seen,versions);writeState(state);
 }}
 const periods=new Map<string,SessionData[]>();
 for(const session of pending){const name=historyFile(state.device,periodOf(session.createdAt));
  if(session.createdAt>state.cleared)periods.set(name,[...periods.get(name)??[],session]);}
 for(const [name,sessions] of periods){
  if(!own.has(name))for(const file of history)if(file.name===name)await read(file);
  const all=new Map([...own.get(name)??[],...sessions].map(s=>[s.id,s]));
  const saved=await upload(name,writeSessions([...all.values()].sort((a,b)=>a.createdAt-b.createdAt)));
  await markUploaded(sessions.map(s=>s.id));state.seen[saved.id]=saved.version;writeState(state);
 }
}
/** Another computer may save its preferences between this one's reading and writing: then both are merged again. */
async function settleSettings(state:SyncState,files:RemoteFile[],choice?:Choice){
 for(let tries=1;;tries++)try{return await syncSettings(state,files,choice);}catch(error){
  if(!(error instanceof AccountError)||error.code!=='changed')throw error;
  if(tries===4)throw new AccountError('busy');
  files=await list();
 }
}
type Choice='account'|'browser';
/** Preferences. Returns whether the player has to say which side to keep. */
async function syncSettings(state:SyncState,files:RemoteFile[],choice?:Choice){
 const file=files.find(f=>f.name==='settings');
 let theirs:Entries={};
 if(file){try{theirs=parseSettingsDocument(await download(file)).entries;}catch(error){if(error instanceof AccountError)throw error;
  // Written by a newer version of the site: this tab leaves it alone until it is reloaded.
  return false;}}
 // The download took a while: training may have begun (the sync after it goes on), or a setting changed.
 if(training())return false;
 const mine=readEntries();let base=state.base;
 if(!base){
  const open=openChoices(mine,theirs);
  if(open.length&&!choice)return true;
  base=firstBase(choice==='browser'?theirs:mine);
 }
 const merged=mergeEntries(mine,theirs,base),here=baseOf(mine),there=baseOf(theirs);
 const news=Object.fromEntries(Object.entries(merged).filter(([name])=>baseOf({[name]:merged[name]})[name]!==here[name]));
 if(Object.keys(news).length)applyEntries(news,useApp.getState().updateSettings);
 // Read back: the profile may refuse or adjust a value, and both sides must end on the same one.
 const final={...theirs,...readEntries()},result=baseOf(final);
 noted=stored();
 // What both sides hold now is settled, even if the rest has to be merged once more.
 state.base={...base,...Object.fromEntries(Object.entries(result).filter(([name,mark])=>mark===there[name]))};
 if(Object.keys(result).some(name=>result[name]!==there[name]))await upload('settings',JSON.stringify(settingsDocument(final)),file?.version??'');
 state.base=result;return false;
}

const training=()=>useApp.getState().screen==='training';
let running:Promise<void>|null=null,again=false,quiet=false;
const exclusive=<T,>(work:()=>Promise<T>):Promise<T>=>typeof navigator!=='undefined'&&navigator.locks
 ?navigator.locks.request('valoprac-account-sync',work) as Promise<T>:work();
/** An account other than the last one starts from nothing: neither its results nor its preferences are known here. */
async function stateFor(email:string|null){
 const state=readState();
 if(state.email!==email){await forgetAccountMarks();state.email=email;state.seen={};state.base=null;state.cleared=0;}
 return state;
}
async function run(choice?:Choice){
 show({phase:'syncing',message:''});
 try{
  let ask=false;
  await exclusive(async()=>{
   const state=await stateFor(useReplayAccount.getState().email),files=await list();
   let stale=false;
   try{await syncHistory(state,files,()=>{stale=true;});}
   finally{if(stale){quiet=true;try{await useApp.getState().refreshHistory();}finally{quiet=false;}}}
   // Preferences never change under a running session; the sync after it brings them.
   if(!training())ask=await settleSettings(state,files,choice);
   state.at=Date.now();writeState(state);
  });
  show({phase:'idle',at:Date.now(),choice:ask});
 }catch(error){show({phase:'error',message:accountMessage(error)});}
}
/** One sync at a time; a request during one runs once more after it. */
export function syncAccount(choice?:Choice):Promise<void>{
 const linked=()=>useReplayAccount.getState().status==='linked';
 // The site opened without a connection: whether an account is linked was never answered, so it is asked again.
 if(!linked())return accountHint.get()?loadAccount().then(()=>linked()?running??syncAccount(choice):undefined):Promise.resolve();
 if(running){again=true;return choice?running.then(()=>syncAccount(choice)):running;}
 running=run(choice).finally(()=>{running=null;if(again){again=false;void syncAccount();}});
 return running;
}
/** Deletes the results here and in the account. Other browsers drop theirs at their next sync. */
export async function clearAccountHistory(){
 await exclusive(async()=>{
  const state=await stateFor(useReplayAccount.getState().email),files=await list();
  const cleared=Math.max(Date.now(),state.cleared+1);
  await upload('cleared-'+cleared,'{}');
  await clearHistory();state.cleared=cleared;state.seen={};writeState(state);
  // The results are gone here whatever becomes of the files; what stays behind goes at the next sync.
  await useApp.getState().refreshHistory();
  for(const file of files)if(file.name.startsWith('history-')||CLEARED.test(file.name))await api('/api/sync/'+file.id,{method:'DELETE'});
 });
}
/** After unlinking: this browser keeps its results and preferences and forgets what the account knows. */
export async function forgetAccountSync(){
 try{localStorage.removeItem(STATE_KEY);}catch{/* overwritten by the next link */}
 show({...EMPTY});await forgetAccountMarks();
}

/** Preferences with a storage key of their own have many writers and no common signal, so the menu looks at them. */
const LOOK_EVERY=5000;
const stored=()=>PREFERENCES.map(p=>{try{return localStorage.getItem(p.key);}catch{return null;}});
let noted:(string|null)[]=[];
let timer:ReturnType<typeof setTimeout>|undefined,stop:(()=>void)|null=null;
const soon=(delay:number)=>{clearTimeout(timer);timer=setTimeout(()=>{void syncAccount();},delay);};
/** Syncs now and from then on: after a session, after a changed setting, and on coming back to the tab. */
export function startAccountSync(){
 if(stop)return;
 const app=useApp.subscribe((now,before)=>{
  if(quiet||now.screen==='training')return;
  if(now.history!==before.history)soon(1500);
  else if(now.settings!==before.settings||now.screen!==before.screen&&before.screen==='training')soon(4000);
 });
 const account=useReplayAccount.subscribe((now,before)=>{if(now.status==='linked'&&before.status!=='linked')void syncAccount();});
 const back=()=>{if(document.visibilityState==='visible'&&Date.now()-useAccountSync.getState().at>600_000)void syncAccount();};
 if(typeof document!=='undefined')document.addEventListener('visibilitychange',back);
 noted=stored();
 const look=setInterval(()=>{
  if(running||training()||typeof document!=='undefined'&&document.visibilityState==='hidden')return;
  const now=stored();if(now.some((raw,i)=>raw!==noted[i])){noted=now;soon(1500);}
 },LOOK_EVERY);
 stop=()=>{app();account();clearTimeout(timer);clearInterval(look);if(typeof document!=='undefined')document.removeEventListener('visibilitychange',back);};
 void syncAccount();
}
export function resetAccountSync(){stop?.();stop=null;running=null;again=false;show({...EMPTY});}
/** On loading the site, where an account was linked before. */
export async function resumeAccount(){if(accountHint.get()){await loadAccount();startAccountSync();}}

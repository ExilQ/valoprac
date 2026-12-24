import {create} from 'zustand';
import {ReplayError,type ReplayRecording} from '../engine/replay/types';
import type {SessionData} from '../engine/types';
import {scenarioTitleIsLiteral,trainingTitle} from '../ui/trainingPresentation';

/** 13.26: replays in the player's Google account. worker/account.js talks to Google; this only talks to our own origin. */
export interface AccountReplay {id:string;session:string|null;bytes:number;title:string;literal:boolean;at:number;seconds:number;kills:number;}
/** `unavailable`: this copy of the site has no Google link set up, or its server cannot be reached. */
export type AccountStatus='unknown'|'unavailable'|'unlinked'|'linked';
export type SaveState='saving'|'saved'|{error:string};
export const LINK_PATH='/api/account/link',LINK_HINT='valoprac-replay-account';
export const ACCOUNT_MESSAGES:Record<string,string>={
 relink:'구글 연동이 끊겼습니다. 다시 연동하세요.',
 full:'구글 드라이브 저장 공간이 부족합니다. 공간을 비운 뒤 다시 저장하세요.',
 busy:'요청이 많습니다. 잠시 뒤 다시 시도하세요.',
 setup:'지금은 구글 계정에 저장할 수 없습니다.',
 size:'리플레이가 저장할 수 있는 크기를 넘습니다.',
 missing:'계정에서 이 리플레이를 찾지 못했습니다.',
 google:'구글 드라이브가 응답하지 않습니다. 잠시 뒤 다시 시도하세요.',
 offline:'서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.',
};
/** What came of the trip to Google's consent screen (`?account=` on the way back). */
export const LINK_RESULTS:Record<string,string>={
 linked:'구글 계정을 연동했습니다. 다음 훈련부터 리플레이가 자동으로 저장됩니다.',
 denied:'구글 드라이브 저장 권한을 허용하지 않아 연동하지 않았습니다.',
 expired:'연동 시간이 지났습니다. 다시 연동하세요.',
 failed:'구글 계정을 연동하지 못했습니다. 잠시 뒤 다시 시도하세요.',
};
export class AccountError extends Error {constructor(readonly code:string){super(ACCOUNT_MESSAGES[code]??ACCOUNT_MESSAGES.google);}}
export const accountMessage=(error:unknown)=>error instanceof AccountError||error instanceof ReplayError?error.message:ACCOUNT_MESSAGES.google;

async function api(path:string,init?:RequestInit){
 let response:Response;try{response=await fetch(path,{credentials:'same-origin',cache:'no-store',...init});}catch{throw new AccountError('offline');}
 if(response.ok)return response;
 let code='google';try{code=String((await response.json() as {code?:unknown}).code??'google');}catch{/* no reason given */}
 if(code==='relink')forget();
 throw new AccountError(code);
}
/** Remembers in this browser that an account is linked, so a finished session knows to save without asking the server first. */
const hint={
 get(){try{return localStorage.getItem(LINK_HINT)==='1';}catch{return false;}},
 set(on:boolean){try{if(on)localStorage.setItem(LINK_HINT,'1');else localStorage.removeItem(LINK_HINT);}catch{/* the panel still asks the server */}},
};
interface AccountState {status:AccountStatus;email:string|null;replays:AccountReplay[]|null;next:string|null;saves:Record<string,SaveState>;}
const EMPTY:AccountState={status:'unknown',email:null,replays:null,next:null,saves:{}};
export const useReplayAccount=create<AccountState>(()=>({...EMPTY}));
const {setState,getState}=useReplayAccount;
function forget(){hint.set(false);setState({status:'unlinked',email:null,replays:null,next:null});}
const setSave=(session:string,state:SaveState)=>setState(s=>({saves:{...s.saves,[session]:state}}));

let asking:Promise<void>|null=null,unanswered=false;
/** Asks whether an account is linked, once it has an answer never again unless `again`. A failed request is no answer. */
export function loadAccount(again=false){
 if(!again&&!unanswered&&getState().status!=='unknown')return Promise.resolve();
 return asking??=(async()=>{
  try{
   const body=await (await api('/api/account')).json() as {available?:unknown;linked?:unknown;email?:unknown};
   unanswered=false;
   if(body.linked===true){hint.set(true);setState({status:'linked',email:typeof body.email==='string'?body.email:null});}
   else if(body.available===true)forget();
   else setState({status:'unavailable'});
  }catch{unanswered=true;setState({status:'unavailable'});}
  finally{asking=null;}
 })();
}
interface ReplayPage {replays:AccountReplay[];next:string|null;}
export async function loadReplays(more=false){
 const page=more?getState().next:null;
 const body=await (await api('/api/replays'+(page?'?page='+encodeURIComponent(page):''))).json() as ReplayPage;
 setState(s=>{const before=more?s.replays??[]:[],known=new Set(before.map(r=>r.id));
  return{replays:[...before,...body.replays.filter(r=>!known.has(r.id))],next:body.next};});
}
const base64url=(text:string)=>{let binary='';for(const byte of new TextEncoder().encode(text))binary+=String.fromCharCode(byte);
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
export function replayDetails(recording:ReplayRecording,at:number){
 const {mode,settings,options}=recording.header.initial;
 return{title:[...trainingTitle(mode,settings,options)].slice(0,60).join('')||'VALOPRAC',literal:scenarioTitleIsLiteral(options),
  at:Math.round(at),seconds:Math.round(recording.duration*10)/10,kills:recording.final.score};
}
/** One key per recording: the session's own id, or for a file opened by hand a digest of what it recorded. */
export async function replayKey(recording:ReplayRecording,session?:Pick<SessionData,'id'>){
 if(session&&/^[A-Za-z0-9_-]{8,64}$/.test(session.id))return session.id;
 const text=JSON.stringify([session?.id??null,recording.header.seed,recording.ticks,recording.final]);
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
 return'file-'+[...digest.slice(0,16)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function saveReplay(recording:ReplayRecording,key:string,at:number){
 const state=getState().saves[key];if(state==='saving'||state==='saved')return;
 setSave(key,'saving');
 try{
  // The codec brings the simulation and Three.js along: fetched only when there is something to save.
  const {encodeReplay}=await import('../engine/replay/codec');
  const bytes=await encodeReplay(recording);
  const saved=await (await api('/api/replays',{method:'POST',body:new Uint8Array(bytes).buffer,
   headers:{'Content-Type':'application/gzip','X-Replay-Session':key,'X-Replay-Meta':base64url(JSON.stringify(replayDetails(recording,at)))}})).json() as AccountReplay;
  setSave(key,'saved');
  setState(s=>s.replays&&!s.replays.some(r=>r.id===saved.id)?{replays:[saved,...s.replays]}:{});
 }catch(error){setSave(key,{error:accountMessage(error)});}
}
/** After a session: saved without being asked, once an account is linked in this browser. */
export async function autoSaveReplay(session:SessionData){
 if(!session.replay||!hint.get())return;
 await saveReplay(session.replay,await replayKey(session.replay,session),session.createdAt);
}
export async function openAccountReplay(id:string){return new Uint8Array(await (await api('/api/replays/'+encodeURIComponent(id))).arrayBuffer());}
export async function deleteAccountReplay(id:string){
 await api('/api/replays/'+encodeURIComponent(id),{method:'DELETE'});
 setState(s=>{const gone=s.replays?.find(r=>r.id===id)?.session,saves={...s.saves};if(gone)delete saves[gone];
  return{saves,replays:s.replays?.filter(r=>r.id!==id)??null};});
}
export async function unlinkAccount(){await api('/api/account',{method:'DELETE'});forget();setState({saves:{}});}
export function resetReplayAccount(){asking=null;unanswered=false;setState({...EMPTY,saves:{}},true);}

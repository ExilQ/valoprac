import type { SessionData } from '../engine/types';
import {clearMatches} from '../versus/replay/storage';
/** Results kept in this browser. Up to 13.29 it was 40. */
export const MAX_SESSIONS=3000;
/** The newest sessions that keep every shot and their replay (about 0.6 MB a minute, against some 10 KB for a result). */
export const MAX_DETAILED_SESSIONS=20;
export interface Retention {sessions:number;detailed:number;}
export const RETENTION:Retention={sessions:MAX_SESSIONS,detailed:MAX_DETAILED_SESSIONS};
/** `account`: this session is also in the linked Google account. Only the store and the sync know the mark. */
type StoredSession=SessionData&{account?:true};
let database:Promise<IDBDatabase>|null=null;
function open(){
  if(database)return database;
  const pending=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('tactical-aim-v1',1);
    request.onupgradeneeded=()=>{const store=request.result.createObjectStore('sessions',{keyPath:'id'});store.createIndex('createdAt','createdAt');};
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();if(database===pending)database=null;};resolve(db);};
    request.onerror=()=>reject(request.error);
  });
  database=pending;
  // Both asynchronous open errors and synchronous browser security failures
  // must allow a later retry after storage access becomes available again.
  void pending.catch(()=>{if(database===pending)database=null;});
  return pending;
}
const aborted=(tx:IDBTransaction)=>tx.error??new DOMException('History transaction aborted','AbortError');
const detailed=(s:SessionData)=>!!s.replay||s.shots.length>0||s.kills.length>0||s.reactions.length>0;
/** The result without the parts that grow with every shot and step. What the result page shows of an old session stays. */
export function summaryOnly<T extends SessionData>(session:T):T{
  const {replay:_replay,...rest}=session;
  return{...rest,shots:[],kills:[],reactions:[],
    ...(session.footsteps?{footsteps:{...session.footsteps,recent:[]}}:{}),
    ...(session.landings?{landings:{...session.landings,recent:[]}}:{}),
    ...(session.peeking?{peeking:{...session.peeking,path:[],episodes:session.peeking.episodes.slice(-12)}}:{})} as unknown as T;
}
/** One readwrite transaction for the whole change, so tabs saving at the same time cannot undo each other. */
async function rewrite(change:(store:IDBObjectStore)=>void){
  const db=await open();
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('sessions','readwrite');
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(aborted(tx));tx.onabort=()=>reject(aborted(tx));
    change(tx.objectStore('sessions'));
  });
}
/** Applies both limits after something was added. Reads keys and the newest records only: a full history is some 30 MB. */
function prune(store:IDBObjectStore,keep:Retention){
  const byTime=store.index('createdAt'),keys=byTime.getAllKeys();
  keys.onsuccess=()=>{for(const key of keys.result.slice(0,Math.max(0,keys.result.length-keep.sessions)))store.delete(key);};
  const newest=byTime.openCursor(null,'prev');let full=0;
  newest.onsuccess=()=>{const cursor=newest.result;if(!cursor)return;const record=cursor.value as StoredSession;
    // One session is saved at a time, so at most one lies beyond the limit.
    if(detailed(record)&&++full>keep.detailed){cursor.update(summaryOnly(record));return;}
    cursor.continue();};
}
async function readAll():Promise<StoredSession[]>{const db=await open();return new Promise((resolve,reject)=>{
  const tx=db.transaction('sessions','readonly'),request=tx.objectStore('sessions').getAll();let records:StoredSession[]=[];
  request.onsuccess=()=>{records=request.result as StoredSession[];};
  tx.oncomplete=()=>resolve(records.sort((a,b)=>b.createdAt-a.createdAt));tx.onerror=()=>reject(aborted(tx));tx.onabort=()=>reject(aborted(tx));
});}
/**
 * 13.67: the list as loadHistory would read it after saveSession(session), worked out from the list in memory, so a
 * finished training does not read the whole history again (up to 3,000 results, some 30 MB).
 */
export function withSession(history:readonly SessionData[],session:SessionData,keep:Retention=RETENTION):SessionData[]{
  const list=[session,...history.filter(s=>s.id!==session.id)].sort((a,b)=>b.createdAt-a.createdAt).slice(0,keep.sessions);
  let full=0;
  return list.map(s=>detailed(s)&&++full>keep.detailed?summaryOnly(s):s);
}
export async function loadHistory():Promise<SessionData[]>{return(await readAll()).map(({account:_account,...session})=>session);}
export function saveSession(session:SessionData,keep:Retention=RETENTION){
  return rewrite(store=>{store.put(session);prune(store,keep);});
}
/** Also the recorded 1:1 matches, which belong to these results. */
export async function clearHistory(){await clearMatches();const db=await open();return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction('sessions','readwrite');tx.objectStore('sessions').clear();tx.oncomplete=()=>resolve();tx.onerror=()=>reject(aborted(tx));tx.onabort=()=>reject(aborted(tx));
});}

/* 13.32 account sync: which sessions the account holds, and taking in those another browser saved there. */
export async function sessionsToUpload():Promise<SessionData[]>{return(await readAll()).filter(s=>!s.account);}
/** Adds what this browser lacks and marks what it has; returns how many were new. A stored session is never replaced. */
export async function mergeAccountSessions(sessions:readonly SessionData[],keep:Retention=RETENTION){
  let added=0;
  await rewrite(store=>{
    const keys=store.getAllKeys(),oldest=store.index('createdAt').openCursor();
    oldest.onsuccess=()=>{
      const known=new Set(keys.result),limit=known.size>=keep.sessions?(oldest.result?.value as StoredSession|undefined)?.createdAt??0:-Infinity;
      for(const session of sessions){
        if(known.has(session.id))mark(store,session.id);
        else if(session.createdAt>limit){store.put({...session,account:true});known.add(session.id);added++;}
      }
      if(added)prune(store,keep);
    };
  });
  return added;
}
function mark(store:IDBObjectStore,id:string){
  const request=store.get(id);
  request.onsuccess=()=>{const s=request.result as StoredSession|undefined;if(s&&!s.account)store.put({...s,account:true});};
}
export function markUploaded(ids:Iterable<string>){return rewrite(store=>{for(const id of ids)mark(store,id);});}
/** Changes or deletes (`null`) every stored session. */
function forEachStored(change:(session:StoredSession)=>StoredSession|null|undefined){
  return rewrite(store=>{const request=store.openCursor();request.onsuccess=()=>{const cursor=request.result;if(!cursor)return;
    const next=change(cursor.value as StoredSession);if(next)cursor.update(next);else if(next===null)cursor.delete();cursor.continue();};});
}
/** Another account, or an emptied one: every session counts as not uploaded again. */
export function forgetAccountMarks(){return forEachStored(({account,...session})=>account?session:undefined);}
/** The history was cleared in another browser at `time`. Returns whether anything was removed here. */
export async function dropSessionsUntil(time:number){
  let dropped=0;await clearMatches(time);await forEachStored(s=>{if(s.createdAt>time)return undefined;dropped++;return null;});
  return dropped>0;
}

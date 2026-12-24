/**
 * The last MAX_MATCHES match recordings, on this device only. They have a database of their own: the account
 * sync and the replay upload read the history database, so a recording that shows another person never leaves
 * this browser unless the player saves it as a file.
 */
import type {VersusMap} from '../rules';

export const MAX_MATCHES=10;
export interface StoredMatch {/** The id of the saved result. */id:string;createdAt:number;seconds:number;wins:number;losses:number;map:VersusMap;bytes:Uint8Array;}

let database:Promise<IDBDatabase>|null=null;
function open(){
  if(database)return database;
  const pending=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('valoprac-matches-v1',1);
    request.onupgradeneeded=()=>{request.result.createObjectStore('matches',{keyPath:'id'}).createIndex('createdAt','createdAt');};
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();if(database===pending)database=null;};resolve(db);};
    request.onerror=()=>reject(request.error);
  });
  database=pending;void pending.catch(()=>{if(database===pending)database=null;});return pending;
}
async function run<T>(mode:IDBTransactionMode,work:(store:IDBObjectStore)=>IDBRequest<T>|void){
  const db=await open();
  return new Promise<T|undefined>((resolve,reject)=>{
    const tx=db.transaction('matches',mode),request=work(tx.objectStore('matches'));
    tx.oncomplete=()=>resolve(request?.result);tx.onerror=tx.onabort=()=>reject(tx.error??new DOMException('Match storage aborted','AbortError'));
  });
}
/** Newest first. */
export async function loadMatches(){return ((await run('readonly',s=>s.getAll() as IDBRequest<StoredMatch[]>))??[]).sort((a,b)=>b.createdAt-a.createdAt);}
export async function saveMatch(match:StoredMatch){
  await run('readwrite',store=>{
    store.put(match);const keys=store.index('createdAt').getAllKeys();
    keys.onsuccess=()=>{for(const key of keys.result.slice(0,Math.max(0,keys.result.length-MAX_MATCHES)))store.delete(key);};
  });
}
export async function clearMatches(until=Infinity){
  await run('readwrite',store=>{
    if(until===Infinity){store.clear();return;}
    const old=store.index('createdAt').openCursor(IDBKeyRange.upperBound(until));old.onsuccess=()=>{const c=old.result;if(c){c.delete();c.continue();}};
  });
}

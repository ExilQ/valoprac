// 13.56: a counted run that is still being sent is kept in this browser until it arrives, so a reload, a closed tab or
// a crash while the service is away does not lose it. It can only be sent while its ticket lasts (ten minutes).
import type {ChallengeRun} from './useRanking';

export interface PendingRun {session:string;key:string;run:ChallengeRun;file:Uint8Array}
export interface PendingStore {save(job:PendingRun):Promise<void>;remove(session:string):Promise<void>;all():Promise<PendingRun[]>}

const NAME='valoprac-ranking-pending-v1',TABLE='runs';
/** Null where the browser has no IndexedDB; then a run lasts as long as the page. */
export function indexedPending(factory:IDBFactory|undefined=globalThis.indexedDB):PendingStore|null{
 if(!factory)return null;
 let database:Promise<IDBDatabase>|null=null;
 const open=()=>database??=new Promise<IDBDatabase>((resolve,reject)=>{
  const request=factory.open(NAME,1);
  request.onupgradeneeded=()=>{request.result.createObjectStore(TABLE,{keyPath:'session'});};
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();database=null;};resolve(db);};
  request.onerror=()=>{database=null;reject(request.error);};
 });
 const run=async<T>(mode:IDBTransactionMode,work:(store:IDBObjectStore)=>IDBRequest<T>)=>{
  const db=await open();
  return new Promise<T>((resolve,reject)=>{const tx=db.transaction(TABLE,mode),request=work(tx.objectStore(TABLE));
   tx.oncomplete=()=>resolve(request.result);tx.onerror=tx.onabort=()=>reject(tx.error??new DOMException('Ranking storage aborted','AbortError'));});
 };
 return {
  save:async job=>{await run('readwrite',s=>s.put(job));},
  remove:async session=>{await run('readwrite',s=>s.delete(session));},
  all:async()=>(await run('readonly',s=>s.getAll() as IDBRequest<PendingRun[]>))??[],
 };
}

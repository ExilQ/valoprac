import {parseScene,serializeScene,type Scene} from '@vwe/physics';

/** Scenes in this browser. A database of its own, so a large map never crowds out settings or records. */
export interface SavedScene {id:string;name:string;updatedAt:number;objects:number;}
interface Row extends SavedScene {text:string;}
const DATABASE='valoprac-engine',STORE='scenes',LAST='valoprac-engine-last-v1';
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
 const r=indexedDB.open(DATABASE,1);r.onupgradeneeded=()=>{r.result.createObjectStore(STORE,{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  r.onblocked=()=>reject(new Error('blocked'));});}
async function run<T>(mode:IDBTransactionMode,work:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await open();try{return await new Promise<T>((resolve,reject)=>
  {const t=db.transaction(STORE,mode),q=work(t.objectStore(STORE));t.oncomplete=()=>resolve(q.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}finally{db.close();}
}
export const newSceneId=()=>`s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
export async function saveScene(id:string,scene:Scene):Promise<void>{
 await run('readwrite',s=>s.put({id,name:scene.name,updatedAt:Date.now(),objects:scene.objects.length+scene.zones.length,text:serializeScene(scene)} satisfies Row));
 try{localStorage.setItem(LAST,id);}catch{/* Opening the last scene again is only a convenience. */}
}
export async function listScenes():Promise<SavedScene[]>{
 const rows=await run<Row[]>('readonly',s=>s.getAll());return rows.map(({id,name,updatedAt,objects})=>({id,name,updatedAt,objects})).sort((a,b)=>b.updatedAt-a.updatedAt);
}
/** Null when it is gone or no longer readable. */
export async function loadScene(id:string):Promise<Scene|null>{const row=await run<Row|undefined>('readonly',s=>s.get(id));if(!row)return null;const r=parseScene(row.text);return r.ok?r.scene:null;}
export async function deleteScene(id:string):Promise<void>{await run('readwrite',s=>s.delete(id));}
export function lastSceneId():string|null{try{return localStorage.getItem(LAST);}catch{return null;}}
/** A file name every system accepts, with letters of any language kept. */
export const fileName=(name:string)=>`${name.replace(/[^\p{L}\p{N} _-]+/gu,'').trim().replace(/\s+/g,'-').slice(0,50)||'scene'}.vwe.json`;

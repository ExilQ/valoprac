import {afterEach,describe,expect,it,vi} from 'vitest';
import {IDBFactory,IDBObjectStore} from 'fake-indexeddb';
import {deleteAudioAsset,readAudioAssets,saveAudioAsset} from '../storage/audioAssets';
class ContextMock{async decodeAudioData(){return{duration:1};}async close(){}}
// A commit-time failure (quota exceeded, disk error) aborts the transaction after
// every request succeeded, so only an `abort` event fires, never `error`.
function abortAfterSuccess(method:'put'|'delete'){
 const original=IDBObjectStore.prototype[method] as (...a:unknown[])=>IDBRequest;
 return vi.spyOn(IDBObjectStore.prototype,method).mockImplementation(function(this:IDBObjectStore,...args:unknown[]){
  const request=original.apply(this,args);
  request.addEventListener('success',()=>this.transaction.abort());
  return request;} as never);
}
const settle=<T>(p:Promise<T>)=>Promise.race([p.then(()=>'resolved',()=>'rejected'),new Promise(r=>setTimeout(()=>r('hung'),500))]);
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('IndexedDB commit failures settle instead of hanging',()=>{
 it('rejects a custom sound save that aborts at commit',async()=>{
  vi.stubGlobal('indexedDB',new IDBFactory());vi.stubGlobal('AudioContext',ContextMock);
  abortAfterSuccess('put');
  const file=new File([new Uint8Array([1,2,3])],'shot.wav',{type:'audio/wav'});
  expect(await settle(saveAudioAsset('sheriff','fire',file,true))).toBe('rejected');
  vi.restoreAllMocks();
  expect(await readAudioAssets()).toEqual([]);
 });
 it('rejects a custom sound delete that aborts at commit',async()=>{
  vi.stubGlobal('indexedDB',new IDBFactory());
  abortAfterSuccess('delete');
  expect(await settle(deleteAudioAsset('sheriff:fire'))).toBe('rejected');
 });
});

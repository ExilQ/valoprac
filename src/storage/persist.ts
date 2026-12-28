/**
 * 13.55: training records live in this browser's storage, which a browser may
 * clear under storage pressure (Safari after a week without a visit). After the
 * first saved session the page asks once to keep it, and says when the space is
 * nearly full.
 */
export const PERSIST_ASKED_KEY='valoprac:storage-persist-asked';
/** Above this share of the quota the player is told (records are kept until then). */
export const NEARLY_FULL=.9;
type StorageApi=Pick<StorageManager,'persist'|'persisted'|'estimate'>;
type Flags=Pick<Storage,'getItem'|'setItem'>;
/** Asks once (per browser) to keep storage; returns whether it is kept, or null when it could not tell. */
export async function keepStorage(api:StorageApi|undefined=globalThis.navigator?.storage,flags:Flags|undefined=globalThis.localStorage):Promise<boolean|null>{
  if(!api?.persist||!api.persisted)return null;
  try{
    if(await api.persisted())return true;
    if(flags?.getItem(PERSIST_ASKED_KEY)==='1')return false;
    flags?.setItem(PERSIST_ASKED_KEY,'1');
    return await api.persist();
  }catch{return null;}
}
/** True when the browser says this site has used most of its space. */
export async function nearlyFull(api:Pick<StorageManager,'estimate'>|undefined=globalThis.navigator?.storage):Promise<boolean>{
  try{const e=await api?.estimate?.();return !!e?.quota&&(e.usage??0)/e.quota>=NEARLY_FULL;}catch{return false;}
}
export const NEARLY_FULL_NOTICE='브라우저 저장 공간이 거의 찼습니다. 오래된 기록이 지워지지 않게 구글 계정 동기화를 켜거나 기록을 내보내 두세요.';

import type {Settings} from '../engine/types';

/**
 * 13.11: the inspect key. Inspecting is display only, so the key is stored
 * apart from Settings (like the enemy highlight) and replay headers and their
 * integrity checksums stay unchanged.
 */
const KEY='valoprac-inspect-key-v1';
export const DEFAULT_INSPECT_KEY='KeyF';
const LETTERS=Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>`Key${c}`);
type KeyOwners=Pick<Settings,'bindings'|'operatorZoomBinding'>&Partial<Pick<Settings,'movementTools'>>;
let stored:string|null|undefined;
function usedKeys(s:KeyOwners){
 return new Set([...Object.values(s.bindings),s.operatorZoomBinding,...Object.values(s.movementTools?.bindings??{})]);
}
/** Why a key cannot inspect, or null when it can. */
export function inspectKeyProblem(code:string,s:KeyOwners):string|null{
 if(!/^Key[A-Z]$/.test(code))return '총 살펴보기에는 영문 문자 키 하나를 지정하세요.';
 if(usedKeys(s).has(code))return '다른 조작에 이미 사용 중인 키입니다.';
 return null;
}
/** The chosen key, or F, or the first letter no other control uses. */
export function resolveInspectKey(choice:string|null|undefined,s:KeyOwners):string{
 const used=usedKeys(s);
 return [choice,DEFAULT_INSPECT_KEY,'KeyG','KeyH','KeyI','KeyJ',...LETTERS].find((k):k is string=>!!k&&/^Key[A-Z]$/.test(k)&&!used.has(k))??DEFAULT_INSPECT_KEY;
}
export function loadInspectKey():string|null{
 if(stored!==undefined)return stored;
 try{stored=localStorage.getItem(KEY);}catch{stored=null;}
 return stored;
}
export function storeInspectKey(code:string){
 stored=code;
 try{localStorage.setItem(KEY,code);}catch{/* The current page still uses it without storage. */}
}

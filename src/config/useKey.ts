import type {Settings} from '../engine/types';
import {loadAimKey,resolveAimKey} from './aimKey';
import {loadInspectKey,resolveInspectKey} from './inspectKey';

/**
 * 13.46: the key held to switch the beacon off in site rounds. E and F already aim and inspect. Stored apart from
 * Settings, like those two, so replay headers stay the same; the recorded input says whether it was down.
 */
const KEY='valoprac-use-key-v1';
export const DEFAULT_USE_KEY='KeyG';
const LETTERS=Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>`Key${c}`);
type KeyOwners=Pick<Settings,'bindings'|'operatorZoomBinding'>&Partial<Pick<Settings,'movementTools'>>;
let stored:string|null|undefined;
/** C also crouches and Y also inspects the knife while no other control has them. */
function usedKeys(s:KeyOwners){
 return new Set(['KeyC','KeyY',...Object.values(s.bindings),s.operatorZoomBinding,...Object.values(s.movementTools?.bindings??{}),resolveInspectKey(loadInspectKey(),s),resolveAimKey(loadAimKey(),s)]);
}
/** Why a key cannot switch the beacon off, or null when it can. */
export function useKeyProblem(code:string,s:KeyOwners):string|null{
 if(!/^Key[A-Z]$/.test(code))return '해제 키에는 영문 문자 키 하나를 지정하세요.';
 return usedKeys(s).has(code)?'다른 조작에 이미 사용 중인 키입니다.':null;
}
/** The chosen key, or G, or the first letter no other control uses. */
export function resolveUseKey(choice:string|null|undefined,s:KeyOwners):string|null{
 const used=usedKeys(s);
 return [choice,DEFAULT_USE_KEY,'KeyH','KeyQ','KeyX','KeyZ',...LETTERS].find((k):k is string=>!!k&&/^Key[A-Z]$/.test(k)&&!used.has(k))??null;
}
export function loadUseKey():string|null{
 if(stored!==undefined)return stored;
 try{stored=localStorage.getItem(KEY);}catch{stored=null;}
 return stored;
}
export function storeUseKey(code:string){
 stored=code;
 try{localStorage.setItem(KEY,code);}catch{/* The current page still uses it without storage. */}
}

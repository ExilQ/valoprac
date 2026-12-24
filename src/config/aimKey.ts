import type {Settings} from '../engine/types';
import {loadInspectKey,resolveInspectKey} from './inspectKey';

/**
 * 13.25: a keyboard key that does what right-click does (aim, scope, alternate fire). Many touchpads ignore clicks
 * while a key is held, and some browsers keep right-click with Shift or a drag for themselves, so aiming while moving
 * needs a way that is not the mouse. Stored apart from Settings, like the inspect key, so replay headers stay the same.
 */
const KEY='valoprac-aim-key-v1';
export const DEFAULT_AIM_KEY='KeyE';
const LETTERS=Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>`Key${c}`);
type KeyOwners=Pick<Settings,'bindings'|'operatorZoomBinding'>&Partial<Pick<Settings,'movementTools'>>;
let stored:string|null|undefined;
/** C also crouches whenever no other control has it (BrowserInput.isCrouch), so it can never aim. */
function usedKeys(s:KeyOwners){
 return new Set(['KeyC',...Object.values(s.bindings),s.operatorZoomBinding,...Object.values(s.movementTools?.bindings??{}),resolveInspectKey(loadInspectKey(),s)]);
}
/** Why a key cannot aim, or null when it can. */
export function aimKeyProblem(code:string,s:KeyOwners):string|null{
 if(!/^Key[A-Z]$/.test(code))return '조준 키에는 영문 문자 키 하나를 지정하세요.';
 return usedKeys(s).has(code)?'다른 조작에 이미 사용 중인 키입니다.':null;
}
/** The chosen key, or E, or the first letter no other control uses. */
export function resolveAimKey(choice:string|null|undefined,s:KeyOwners):string|null{
 const used=usedKeys(s);
 return [choice,DEFAULT_AIM_KEY,'KeyQ','KeyX','KeyZ',...LETTERS].find((k):k is string=>!!k&&/^Key[A-Z]$/.test(k)&&!used.has(k))??null;
}
export function loadAimKey():string|null{
 if(stored!==undefined)return stored;
 try{stored=localStorage.getItem(KEY);}catch{stored=null;}
 return stored;
}
export function storeAimKey(code:string){
 stored=code;
 try{localStorage.setItem(KEY,code);}catch{/* The current page still uses it without storage. */}
}

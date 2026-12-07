import {describe,expect,it} from 'vitest';
import {DEFAULT_SETTINGS,isBindableKey,sanitizeSettings} from '../config/settings';
import {bindingKeyProblem} from '../ui/AdvancedSettings';
import {scopeBindingError} from '../ui/OperatorScopeControls';
import {BINDING_ACTIONS} from '../engine/types';

// KeyboardEvent.code values a player can press on common layouts.
const letters=Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>`Key${c}`);
const digits=Array.from({length:10},(_,i)=>`Digit${i}`);
const others=['Space','ShiftLeft','ShiftRight','ControlLeft','ControlRight','AltLeft','AltRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
 'CapsLock','Backquote','Minus','Equal','BracketLeft','BracketRight','Backslash','Semicolon','Quote','Comma','Period','Slash','Enter','Backspace',
 'Insert','Delete','Home','End','PageUp','PageDown','MetaLeft','MetaRight','ContextMenu','IntlBackslash','Numpad0','Numpad5','NumpadAdd','NumpadEnter',
 'F1','F5','F12','Lang1','Lang2','KanaMode'];
const codes=[...letters,...digits,...others];

describe('key binding contract',()=>{
 it('only lets the settings panel accept keys that survive sanitizing',()=>{
  let accepted=0;
  for(const action of BINDING_ACTIONS)for(const code of codes){
   const s=sanitizeSettings(DEFAULT_SETTINGS);
   if(bindingKeyProblem(code,action,s)!==null)continue;
   accepted++;
   const next=sanitizeSettings({...s,bindings:{...s.bindings,[action]:code}});
   expect(next.bindings[action],`${action} <- ${code}`).toBe(code);
  }
  expect(accepted).toBeGreaterThan(200);
 });
 it('explains keys the sanitizer would drop instead of ignoring them',()=>{
  for(const code of ['CapsLock','Semicolon','Enter','Numpad5','F5','MetaLeft','Backquote'])expect(isBindableKey(code)).toBe(false);
  expect(bindingKeyProblem('CapsLock','crouch',DEFAULT_SETTINGS)).toMatch('지정할 수 없습니다');
  expect(bindingKeyProblem('Digit2','jump',DEFAULT_SETTINGS)).toMatch('무기 전환');
  expect(bindingKeyProblem('KeyV','jump',DEFAULT_SETTINGS)).toMatch('오퍼레이터');
  expect(bindingKeyProblem('KeyW','jump',DEFAULT_SETTINGS)).toMatch('이미 사용 중');
  expect(bindingKeyProblem('KeyW','forward',DEFAULT_SETTINGS)).toBeNull();
  expect(bindingKeyProblem('KeyQ','crouch',DEFAULT_SETTINGS)).toBeNull();
 });
 it('moves only the movement tool whose key an action takes',()=>{
  const s=sanitizeSettings(DEFAULT_SETTINGS),tools=s.movementTools.bindings;
  expect(tools).toEqual({save:'KeyK',restore:'KeyL',takeoff:'KeyT',reset:'KeyY'});
  const jump=sanitizeSettings({...s,bindings:{...s.bindings,jump:'KeyK'}}).movementTools.bindings;
  expect(jump.restore).toBe('KeyL');expect(jump.takeoff).toBe('KeyT');expect(jump.reset).toBe('KeyY');
  expect(['KeyK','KeyL','KeyT','KeyY',...Object.values(s.bindings)]).not.toContain(jump.save);
  const zoom=sanitizeSettings({...s,operatorZoomBinding:'KeyT'});
  expect(zoom.operatorZoomBinding).toBe('KeyT');
  expect({...zoom.movementTools.bindings,takeoff:'-'}).toEqual({...tools,takeoff:'-'});
  expect(new Set(Object.values(zoom.movementTools.bindings)).size).toBe(4);
 });
 it('refuses keys owned by enabled movement tools',()=>{
  const on=sanitizeSettings({...DEFAULT_SETTINGS,movementTools:{...DEFAULT_SETTINGS.movementTools,enabled:true}});
  expect(bindingKeyProblem('KeyK','jump',on)).toMatch('이동 도구');
  expect(scopeBindingError('KeyL',on)).toMatch('이동 도구');
  expect(bindingKeyProblem('KeyK','jump',DEFAULT_SETTINGS)).toBeNull();
  expect(scopeBindingError('KeyP',on)).toBeNull();
 });
});

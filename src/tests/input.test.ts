import { describe,it,expect,vi,afterEach } from 'vitest';
import { BrowserInput } from '../engine/input/Input';
import { Simulation } from '../engine/simulation/Simulation';
import { DEFAULT_SETTINGS } from '../config/settings';
class Surface extends EventTarget {
 added=0;removed=0;override addEventListener(...args:Parameters<EventTarget['addEventListener']>){this.added++;super.addEventListener(...args);}override removeEventListener(...args:Parameters<EventTarget['removeEventListener']>){this.removed++;super.removeEventListener(...args);}
}
class DocumentMock extends Surface {pointerLockElement:unknown=null;hidden=false;exitPointerLock(){this.pointerLockElement=null;this.dispatchEvent(new Event('pointerlockchange'));}}
function event(type:string,values:Record<string,unknown>){const e=new Event(type,{cancelable:true});for(const [k,v] of Object.entries(values))Object.defineProperty(e,k,{value:v});return e;}
function setup(){const doc=new DocumentMock(),win=new Surface(),canvas=new Surface();vi.stubGlobal('document',doc);vi.stubGlobal('window',win);const s=new Simulation('free','sheriff',DEFAULT_SETTINGS);s.running=true;const locked=vi.fn(),error=vi.fn(),weapons=vi.fn(),choose=vi.fn();const c=canvas as unknown as HTMLCanvasElement;const input=new BrowserInput(c,s,locked,error,weapons,choose);doc.pointerLockElement=c;return {doc,win,canvas,c,s,input,locked,error,weapons,choose};}
afterEach(()=>vi.unstubAllGlobals());
describe('Browser input event contracts (mock events, real pointer lock still requires desktop QA)',()=>{
 it('preserves short clicks and clears held keys/ADS/presses on blur and cleanup',()=>{const {doc,win,canvas,input}=setup();doc.dispatchEvent(event('keydown',{code:'KeyW',repeat:false}));doc.dispatchEvent(event('mousedown',{button:0}));doc.dispatchEvent(event('mouseup',{button:0}));doc.dispatchEvent(event('mousedown',{button:2}));expect(input.state.forward).toBe(1);expect(input.state.fire).toBe(false);expect(input.state.firePresses).toBe(1);expect(input.state.ads).toBe(true);win.dispatchEvent(new Event('blur'));expect(input.state.forward).toBe(0);expect(input.state.ads).toBe(false);expect(input.state.firePresses).toBe(0);input.dispose();expect(doc.removed).toBe(doc.added);expect(win.removed).toBe(win.added);expect(canvas.removed).toBe(canvas.added);});
 it('releases held movement keys when Command is pressed (macOS drops their keyup)',()=>{const {doc,input}=setup();doc.dispatchEvent(event('keydown',{code:'KeyW',repeat:false}));doc.dispatchEvent(event('keydown',{code:'KeyA',repeat:false}));expect(input.state.forward).toBe(1);expect(input.state.strafe).not.toBe(0);
  doc.dispatchEvent(event('keydown',{code:'MetaLeft',repeat:false}));expect(input.state.forward).toBe(0);expect(input.state.strafe).toBe(0);
  doc.dispatchEvent(event('keydown',{code:'KeyW',repeat:true}));expect(input.state.forward).toBe(1);input.dispose();});
 it('supports toggle ADS, custom movement keys and the weapon menu',()=>{const {doc,s,input,weapons}=setup();s.settings.adsMode='toggle';s.settings.bindings.forward='ArrowUp';doc.dispatchEvent(event('keydown',{code:'ArrowUp',repeat:false}));expect(input.state.forward).toBe(1);doc.dispatchEvent(event('mousedown',{button:2}));doc.dispatchEvent(event('mouseup',{button:2}));expect(input.state.ads).toBe(true);doc.dispatchEvent(event('mousedown',{button:2}));expect(input.state.ads).toBe(false);doc.dispatchEvent(event('keydown',{code:'KeyB',repeat:false}));expect(weapons).toHaveBeenCalledOnce();expect(input.state.forward).toBe(0);input.dispose();});
 it('uses reserved numeric shortcuts for weapon switching and clears firing state',()=>{const {doc,input,choose}=setup();doc.dispatchEvent(event('mousedown',{button:0}));doc.dispatchEvent(event('keydown',{code:'Digit3',repeat:false}));expect(choose).toHaveBeenCalledWith(3);expect(input.state.fire).toBe(false);expect(input.state.firePresses).toBe(0);input.dispose();});
 it('keeps a held movement key through a weapon swap (browsers stop auto-repeat on the new key)',()=>{const {doc,input,choose}=setup();
  doc.dispatchEvent(event('keydown',{code:'KeyW',repeat:false}));expect(input.state.forward).toBe(1);
  doc.dispatchEvent(event('keydown',{code:'Digit2',repeat:false}));expect(choose).toHaveBeenCalledWith(2);expect(input.state.forward).toBe(1);
  doc.dispatchEvent(event('keydown',{code:'Digit2',repeat:true}));expect(choose).toHaveBeenCalledTimes(1);expect(input.state.forward).toBe(1);
  doc.dispatchEvent(event('keyup',{code:'KeyW'}));expect(input.state.forward).toBe(0);input.dispose();});
 it('rejects malformed relative motion before it poisons camera state or diagnostics',()=>{const {doc,s,input}=setup();const observer=vi.fn();input.observer={sample:observer};
  for(const [movementX,movementY]of [[NaN,0],[0,Infinity],[-Infinity,1]])doc.dispatchEvent(event('mousemove',{movementX,movementY}));
  expect([s.viewYaw,s.viewPitch]).toEqual([0,0]);expect(input.diagnostics.events).toBe(0);expect(observer).not.toHaveBeenCalled();
  doc.dispatchEvent(event('mousemove',{movementX:100,movementY:0}));expect(Number.isFinite(s.viewYaw)).toBe(true);expect(s.viewYaw).not.toBe(0);expect(input.diagnostics.events).toBe(1);expect(observer).toHaveBeenCalledOnce();input.dispose();
 });
 it('requests unadjusted relative input and retries the standard API when unsupported',async()=>{const {doc,c,input}=setup();doc.pointerLockElement=null;const request=vi.fn().mockRejectedValueOnce(new DOMException('unsupported','NotSupportedError')).mockResolvedValueOnce(undefined);c.requestPointerLock=request;await input.lock();expect(request).toHaveBeenNthCalledWith(1,{unadjustedMovement:true});expect(request).toHaveBeenNthCalledWith(2);input.dispose();});
 it('reports missing pointer-lock support in Korean without throwing',async()=>{const {doc,input,error}=setup();doc.pointerLockElement=null;await input.lock();expect(error).toHaveBeenCalledWith(expect.stringContaining('마우스 잠금'));input.dispose();});
});

import {afterEach,describe,expect,it,vi} from 'vitest';
import {FramePacer} from '../engine/rendering/FramePacer';
import {GPU_BUDGET_SHARE,GPU_RESOLUTION_FLOORS,RefreshEstimate,gpuBudgetMs} from '../engine/rendering/GpuResolution';
import {DynamicResolution} from '../engine/rendering/DynamicResolution';
import {BrowserInput} from '../engine/input/Input';
import {Simulation} from '../engine/simulation/Simulation';
import {simulationChecksum} from '../engine/replay/integrity';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput,type Settings} from '../engine/types';

/** A WebGL2 context that only knows fences; `signal` marks the newest fence as passed. */
function fenceContext(){
  let next=1,signaled=new Set<number>();const deleted:number[]=[];let flushes=0;
  const gl={SYNC_GPU_COMMANDS_COMPLETE:0x9117,ALREADY_SIGNALED:0x911a,TIMEOUT_EXPIRED:0x911b,CONDITION_SATISFIED:0x911c,WAIT_FAILED:0x911d,
    fenceSync:()=>({id:next++}),deleteSync:(f:{id:number})=>{deleted.push(f.id);},flush:()=>{flushes++;},
    clientWaitSync:(f:{id:number},_flags:number,timeout:number)=>{if(timeout!==0)throw new Error('must not block');return signaled.has(f.id)?0x911a:0x911b;}};
  return {gl,deleted,signal:()=>{signaled=new Set([next-1]);},flushes:()=>flushes};
}

describe('VWE 1 phase 2 frame pacer',()=>{
  it('draws freely until a fence exists, then waits for it without blocking the thread',()=>{
    const {gl,signal,deleted,flushes}=fenceContext();const pacer=new FramePacer(gl as never);
    expect(pacer.blocked()).toBe(false);
    pacer.submitted();expect(flushes()).toBe(1);
    expect(pacer.blocked()).toBe(true);expect(pacer.skipped).toBe(1);
    signal();expect(pacer.blocked()).toBe(false);expect(deleted).toEqual([1]);
  });
  it('never skips more than one frame in a row, so a late fence cannot stop the picture',()=>{
    const {gl}=fenceContext();const pacer=new FramePacer(gl as never);
    pacer.submitted();expect(pacer.blocked()).toBe(true);expect(pacer.blocked()).toBe(false);
    pacer.submitted();expect(pacer.blocked()).toBe(true);expect(pacer.skipped).toBe(2);
  });
  it('replaces the previous fence on each submit and frees it on reset',()=>{
    const {gl,deleted}=fenceContext();const pacer=new FramePacer(gl as never);
    pacer.submitted();pacer.submitted();expect(deleted).toEqual([1]);
    pacer.blocked();pacer.reset();expect(deleted).toEqual([1,2]);expect(pacer.skipped).toBe(0);expect(pacer.blocked()).toBe(false);
  });
  it('does nothing without WebGL2',()=>{const pacer=new FramePacer(null);pacer.submitted();expect(pacer.blocked()).toBe(false);expect(pacer.supported).toBe(false);});
});

describe('VWE 1 phase 2 GPU-time dynamic resolution',()=>{
  it('estimates the display interval from the fastest second of frames',()=>{
    const r=new RefreshEstimate();expect(r.ms).toBeCloseTo(1000/60,6);
    for(let i=0;i<150;i++)r.sample(1000/144);expect(r.ms).toBeCloseTo(1000/144,6);
    for(let i=0;i<60;i++)r.sample(1000/50);expect(r.ms).toBeCloseTo(1000/144,6);
    r.sample(900);r.sample(NaN);r.sample(-1);expect(r.ms).toBeCloseTo(1000/144,6);
  });
  it('budgets a share of the display interval, or of a slower frame limit',()=>{
    expect(gpuBudgetMs(1000/144,0)).toBeCloseTo(1000/144*GPU_BUDGET_SHARE,9);
    expect(gpuBudgetMs(1000/144,60)).toBeCloseTo(1000/60*GPU_BUDGET_SHARE,9);
    expect(gpuBudgetMs(1000/60,240)).toBeCloseTo(1000/60*GPU_BUDGET_SHARE,9);
  });
  it('lowers resolution only when GPU time cannot keep up with the display, and recovers',()=>{
    const floor=GPU_RESOLUTION_FLOORS.high!,d=new DynamicResolution({floor,budgetMs:gpuBudgetMs(1000/60,0)});
    for(let i=0;i<600;i++)d.sample(12);expect(d.factor).toBe(1);
    d.setBudget(gpuBudgetMs(1000/144,0));
    for(let i=0;i<1200;i++)d.sample(12);expect(d.factor).toBe(floor);
    for(let i=0;i<3000;i++)d.sample(3);expect(d.factor).toBe(1);
  });
  it('keeps Minimum on its own controller and covers Low to Ultra',()=>{
    expect(GPU_RESOLUTION_FLOORS.minimum).toBeUndefined();
    expect(Object.keys(GPU_RESOLUTION_FLOORS).sort()).toEqual(['high','low','medium','ultra']);
  });
});

class Surface extends EventTarget {}
class DocumentMock extends Surface {pointerLockElement:unknown=null;hidden=false;exitPointerLock(){this.pointerLockElement=null;}}
function motion(type:string,movementX:number,movementY=0){const e=new Event(type);Object.defineProperty(e,'movementX',{value:movementX});
  Object.defineProperty(e,'movementY',{value:movementY});Object.defineProperty(e,'timeStamp',{value:performance.now()});return e;}
function setup(raw:boolean){const doc=new DocumentMock(),win=new Surface(),canvas=new Surface();
  if(raw)Object.defineProperty(win,'onpointerrawupdate',{value:null});
  vi.stubGlobal('document',doc);vi.stubGlobal('window',win);
  const s=new Simulation('free','sheriff',DEFAULT_SETTINGS);s.running=true;const c=canvas as unknown as HTMLCanvasElement;
  const input=new BrowserInput(c,s,()=>{},()=>{});doc.pointerLockElement=c;return {doc,s,input};}
afterEach(()=>vi.unstubAllGlobals());

describe('VWE 1 phase 2 raw pointer input',()=>{
  it('switches to pointerrawupdate once it carries movement and applies each motion once',()=>{
    const {doc,s,input}=setup(true);
    doc.dispatchEvent(motion('pointerrawupdate',0));doc.dispatchEvent(motion('mousemove',40));
    const afterMouse=s.viewYaw;expect(afterMouse).not.toBe(0);
    doc.dispatchEvent(motion('pointerrawupdate',40));const afterRaw=s.viewYaw;expect(afterRaw).not.toBe(afterMouse);
    doc.dispatchEvent(motion('mousemove',40));expect(s.viewYaw).toBe(afterRaw);
    doc.dispatchEvent(motion('pointerrawupdate',-80));expect(s.viewYaw).toBeCloseTo(afterMouse-(afterRaw-afterMouse),9);
    input.dispose();
  });
  it('keeps mousemove where the browser has no raw pointer events',()=>{
    const {doc,s,input}=setup(false);
    doc.dispatchEvent(motion('pointerrawupdate',40));expect(s.viewYaw).toBe(0);
    doc.dispatchEvent(motion('mousemove',40));expect(s.viewYaw).not.toBe(0);input.dispose();
  });
});

describe('VWE 1 phase 2 settings',()=>{
  it('are on by default, survive sanitizing and never change the simulation checksum',()=>{
    expect(DEFAULT_SETTINGS.framePacing).toBe(true);expect(DEFAULT_SETTINGS.dynamicResolution).toBe(true);
    const off=sanitizeSettings({...DEFAULT_SETTINGS,framePacing:false,dynamicResolution:false} as Settings);
    expect(off.framePacing).toBe(false);expect(off.dynamicResolution).toBe(false);
    const run=(patch:Partial<Settings>)=>{const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,...patch} as Settings));
      sim.running=true;const input=emptyInput();
      for(let i=0;i<240;i++){input.strafe=(i>>5)%2?1:-1;input.fire=i%37<3;input.firePresses=i%37===0?1:0;sim.step(1/120,input);}
      return simulationChecksum(sim);};
    expect(run({framePacing:false,dynamicResolution:false})).toBe(run({}));
  });
});

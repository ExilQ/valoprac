/**
 * VWE 1 phase 1: per-frame engine timing (design doc section 9, step 1).
 * Since phase 2 the renderer owns the GPU timer (dynamic resolution uses it
 * too) and hands finished GPU times to the profiler.
 *
 * The profiler is off by default. While it is off every method returns at
 * once, so the game pays nothing for it. When the player turns on the engine
 * overlay it records three CPU phases of each drawn frame and, where the
 * browser exposes EXT_disjoint_timer_query_webgl2, the GPU time of the frame.
 *
 * - simulation: fixed 120 Hz ticks run for this animation frame
 * - prepare: the renderer's CPU work before it issues draw calls
 * - submit: issuing the draw calls (three.js render, composer passes)
 *
 * Nothing here touches simulation state, so replay checksums are unchanged.
 */
export type ProfilePhase='simulation'|'prepare'|'submit';
export interface PhaseStat{mean:number;p95:number}
export interface EngineProfile{
  frames:number;
  simulation:PhaseStat;prepare:PhaseStat;submit:PhaseStat;cpu:PhaseStat;
  /** Null until the first GPU result arrives, or when the browser has no timer queries. */
  gpu:PhaseStat|null;
  gpuSupported:boolean;
  calls:number;triangles:number;
  /** Drawing buffer size in device pixels and the pixel ratio that produced it. */
  width:number;height:number;pixelRatio:number;
  /** Frames the frame pacer skipped because the GPU was still busy (phase 2). */
  skipped:number;
  /** Dynamic resolution factor applied to the render scale (1 = full). */
  resolution:number;
}
export type FrameStats=Pick<EngineProfile,'calls'|'triangles'|'width'|'height'|'pixelRatio'|'skipped'|'resolution'>;
export const PROFILE_WINDOW=240;

/** Fixed-size ring of samples in milliseconds; no allocation per sample. */
export class SampleRing {
  private readonly values:Float64Array;private index=0;count=0;
  private readonly scratch:Float64Array;
  constructor(size=PROFILE_WINDOW){this.values=new Float64Array(size);this.scratch=new Float64Array(size);}
  push(value:number){if(!Number.isFinite(value)||value<0)return;
    this.values[this.index]=value;this.index=(this.index+1)%this.values.length;
    this.count=Math.min(this.count+1,this.values.length);}
  clear(){this.index=0;this.count=0;}
  stat():PhaseStat{if(!this.count)return {mean:0,p95:0};
    const n=this.count,sorted=this.scratch.subarray(0,n);sorted.set(this.values.subarray(0,n));sorted.sort();
    let sum=0;for(let i=0;i<n;i++)sum+=sorted[i];
    return {mean:sum/n,p95:sorted[Math.min(n-1,Math.floor(n*0.95))]};}
}

interface TimerExtension{TIME_ELAPSED_EXT:number;GPU_DISJOINT_EXT:number}
type TimerContext=Pick<WebGL2RenderingContext,'createQuery'|'deleteQuery'|'beginQuery'|'endQuery'|'getQueryParameter'|'getParameter'
  |'getExtension'|'QUERY_RESULT'|'QUERY_RESULT_AVAILABLE'>;

/**
 * GPU frame time through EXT_disjoint_timer_query_webgl2. Results arrive one
 * or more frames late; a small pool keeps a few frames in flight and a frame
 * is simply not measured when every query is still pending. A disjoint event
 * (power state change, context switch) discards the pending results.
 */
export class GpuTimer {
  readonly supported:boolean;
  private readonly ext:TimerExtension|null;
  private readonly free:WebGLQuery[]=[];private readonly pending:WebGLQuery[]=[];
  private active:WebGLQuery|null=null;
  constructor(private readonly gl:TimerContext|null,pool=4){
    this.ext=(gl?.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension|null)??null;
    this.supported=!!this.ext;
    if(this.ext&&gl)for(let i=0;i<pool;i++){const q=gl.createQuery();if(q)this.free.push(q);}
  }
  begin(){if(!this.ext||!this.gl||this.active)return;const q=this.free.pop();if(!q)return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT,q);this.active=q;}
  end(){if(!this.ext||!this.gl||!this.active)return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);this.pending.push(this.active);this.active=null;}
  /** Hands finished results (milliseconds, oldest first) to `sink`. */
  poll(sink:(ms:number)=>void){if(!this.ext||!this.gl||!this.pending.length)return;
    const gl=this.gl,disjoint=!!gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while(this.pending.length){const q=this.pending[0];
      if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))break;
      this.pending.shift();
      if(!disjoint)sink(Number(gl.getQueryParameter(q,gl.QUERY_RESULT))/1e6);
      this.free.push(q);}
    if(disjoint){for(const q of this.pending)this.free.push(q);this.pending.length=0;}
  }
  dispose(){if(!this.gl)return;if(this.active){try{this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);}catch{/* context gone */}}
    for(const q of [...this.free,...this.pending,...(this.active?[this.active]:[])])this.gl.deleteQuery(q);
    this.free.length=this.pending.length=0;this.active=null;}
}

export class FrameProfiler {
  private on=false;private frames=0;
  private readonly rings:Record<ProfilePhase|'cpu'|'gpu',SampleRing>={simulation:new SampleRing(),prepare:new SampleRing(),
    submit:new SampleRing(),cpu:new SampleRing(),gpu:new SampleRing()};
  private frame={simulation:0,prepare:0,submit:0};
  private gpuAvailable=false;
  private last:FrameStats={calls:0,triangles:0,width:0,height:0,pixelRatio:1,skipped:0,resolution:1};
  constructor(private readonly clock:()=>number=()=>performance.now()){}
  get enabled(){return this.on;}
  setEnabled(on:boolean){if(on===this.on)return;this.on=on;this.reset();}
  reset(){for(const ring of Object.values(this.rings))ring.clear();this.frames=0;this.frame={simulation:0,prepare:0,submit:0};}
  now(){return this.on?this.clock():0;}
  /** Adds `ms` to the phase of the frame being built. */
  add(phase:ProfilePhase,ms:number){if(this.on)this.frame[phase]+=ms;}
  /** Whether the renderer can time the GPU (it owns the timer queries since phase 2). */
  set gpuSupported(value:boolean){this.gpuAvailable=value;}
  /** One finished GPU frame time from the renderer's timer queries. */
  recordGpu(ms:number){if(this.on)this.rings.gpu.push(ms);}
  /** Drops what was timed for a frame that is not a running frame (a still refresh). */
  discardFrame(){const f=this.frame;f.simulation=f.prepare=f.submit=0;}
  /** Closes a drawn frame. Frames that were not drawn are not recorded. */
  endFrame(stats:FrameStats){
    if(!this.on)return;const f=this.frame;
    this.rings.simulation.push(f.simulation);this.rings.prepare.push(f.prepare);this.rings.submit.push(f.submit);
    this.rings.cpu.push(f.simulation+f.prepare+f.submit);
    f.simulation=f.prepare=f.submit=0;this.frames++;this.last=stats;}
  /** Simulation time of animation frames that drew nothing is carried into the next drawn frame. */
  snapshot():EngineProfile|null{if(!this.on)return null;const r=this.rings;
    return {frames:this.frames,simulation:r.simulation.stat(),prepare:r.prepare.stat(),submit:r.submit.stat(),cpu:r.cpu.stat(),
      gpu:r.gpu.count?r.gpu.stat():null,gpuSupported:this.gpuAvailable,...this.last};}
}

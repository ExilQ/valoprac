import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {FrameProfiler,GpuTimer,SampleRing} from '../engine/profiling/FrameProfiler';
import {EngineProfileHud} from '../ui/EngineProfileHud';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {simulationChecksum} from '../engine/replay/integrity';
import {emptyInput,type Settings} from '../engine/types';

const STATS={calls:42,triangles:61000,width:1920,height:1080,pixelRatio:1};

/** A WebGL2 context that only knows timer queries; `ready` controls which results are available. */
function fakeTimerContext(opts:{disjoint?:boolean;supported?:boolean}={}){
  let next=1;const results=new Map<number,number>(),ready=new Set<number>(),deleted:number[]=[];let active:number|null=null;
  const gl={QUERY_RESULT:0x8866,QUERY_RESULT_AVAILABLE:0x8867,disjoint:opts.disjoint??false,
    getExtension:(name:string)=>opts.supported===false||name!=='EXT_disjoint_timer_query_webgl2'?null:{TIME_ELAPSED_EXT:0x88bf,GPU_DISJOINT_EXT:0x8fbb},
    createQuery:()=>({id:next++}),deleteQuery:(q:{id:number})=>{deleted.push(q.id);},
    beginQuery:(_t:number,q:{id:number})=>{if(active!==null)throw new Error('nested query');active=q.id;},
    endQuery:()=>{if(active===null)throw new Error('no active query');active=null;},
    getQueryParameter:(q:{id:number},p:number)=>p===0x8867?ready.has(q.id):results.get(q.id)??0,
    getParameter:()=>gl.disjoint};
  return {gl,finish:(id:number,ns:number)=>{results.set(id,ns);ready.add(id);},deleted};
}

describe('VWE 1 frame profiler',()=>{
  it('costs nothing and records nothing while off',()=>{
    let reads=0;const p=new FrameProfiler(()=>{reads++;return 5;});
    expect(p.enabled).toBe(false);expect(p.now()).toBe(0);p.add('simulation',3);p.gpuBegin();p.gpuEnd();p.endFrame(STATS);
    expect(p.snapshot()).toBeNull();expect(reads).toBe(0);
  });
  it('reports mean and 95th percentile per phase over drawn frames',()=>{
    const p=new FrameProfiler(()=>0);p.setEnabled(true);
    for(let i=1;i<=100;i++){p.add('simulation',0.1);p.add('prepare',i/100);p.add('submit',0.5);p.endFrame(STATS);}
    const s=p.snapshot()!;
    expect(s.frames).toBe(100);expect(s.simulation.mean).toBeCloseTo(0.1);expect(s.prepare.mean).toBeCloseTo(0.505);
    expect(s.prepare.p95).toBeCloseTo(0.96);expect(s.cpu.mean).toBeCloseTo(1.105);expect(s.calls).toBe(42);expect(s.gpu).toBeNull();
  });
  it('drops still refreshes and resets when turned off',()=>{
    const p=new FrameProfiler(()=>0);p.setEnabled(true);p.add('prepare',9);p.discardFrame();p.add('prepare',1);p.endFrame(STATS);
    expect(p.snapshot()!.prepare.mean).toBe(1);p.setEnabled(false);p.setEnabled(true);expect(p.snapshot()!.frames).toBe(0);
  });
  it('keeps a fixed window of samples',()=>{
    const r=new SampleRing(4);for(const v of [100,1,1,1,1])r.push(v);expect(r.stat()).toEqual({mean:1,p95:1});
    r.push(Number.NaN);r.push(-1);expect(r.count).toBe(4);
  });
});

describe('VWE 1 GPU timer',()=>{
  it('reads results late, in order, and reuses its queries',()=>{
    const {gl,finish}=fakeTimerContext();const t=new GpuTimer(gl as never,2),out:number[]=[];
    t.begin();t.end();t.begin();t.end();t.begin();t.end();// third frame: pool empty, not measured
    t.poll(ms=>out.push(ms));expect(out).toEqual([]);
    // The pool hands out query 2, then query 1; a later frame's result never jumps ahead of an earlier one.
    finish(1,1_500_000);t.poll(ms=>out.push(ms));expect(out).toEqual([]);
    finish(2,3_000_000);t.poll(ms=>out.push(ms));expect(out).toEqual([3,1.5]);
    t.begin();t.end();expect(()=>t.poll(()=>{})).not.toThrow();
  });
  it('discards results across a disjoint event',()=>{
    const {gl,finish}=fakeTimerContext({disjoint:true});const t=new GpuTimer(gl as never,2),out:number[]=[];
    t.begin();t.end();finish(2,1e6);t.poll(ms=>out.push(ms));expect(out).toEqual([]);
    gl.disjoint=false;t.begin();t.end();finish(2,2e6);t.poll(ms=>out.push(ms));expect(out).toEqual([2]);
  });
  it('does nothing where timer queries are missing',()=>{
    const {gl}=fakeTimerContext({supported:false});const t=new GpuTimer(gl as never);
    expect(t.supported).toBe(false);t.begin();t.end();t.poll(()=>{throw new Error('no results expected');});
    expect(new GpuTimer(null).supported).toBe(false);
  });
  it('frees every query on dispose',()=>{
    const {gl,deleted}=fakeTimerContext();const t=new GpuTimer(gl as never,3);t.begin();t.dispose();expect(deleted.sort()).toEqual([1,2,3]);
  });
  it('feeds GPU times into the profile through the profiler',()=>{
    const {gl,finish}=fakeTimerContext();const p=new FrameProfiler(()=>0);p.attach(gl as never);p.setEnabled(true);
    p.gpuBegin();p.gpuEnd();p.endFrame(STATS);finish(4,2_500_000);p.gpuBegin();p.gpuEnd();p.endFrame(STATS);
    const s=p.snapshot()!;expect(s.gpuSupported).toBe(true);expect(s.gpu?.mean).toBe(2.5);
  });
});

describe('VWE 1 engine overlay setting',()=>{
  it('is off by default and survives sanitizing',()=>{
    expect(DEFAULT_SETTINGS.engineProfiler).toBe(false);
    expect(sanitizeSettings({...DEFAULT_SETTINGS,engineProfiler:true}).engineProfiler).toBe(true);
    expect(sanitizeSettings({...DEFAULT_SETTINGS,engineProfiler:'yes'} as never).engineProfiler).toBe(false);
  });
  it('shows every phase, the draw statistics and an honest GPU state',()=>{
    const p=new FrameProfiler(()=>0);p.setEnabled(true);p.add('submit',0.25);p.endFrame(STATS);
    const html=renderToStaticMarkup(<EngineProfileHud profile={p.snapshot()!}/>);
    for(const text of ['물리','준비','제출','CPU 합계','GPU 측정 불가','그리기 호출 42','삼각형 61k','1920×1080'])expect(html.replace(/<!-- -->/g,'')).toContain(text);
  });
  it('leaves the simulation checksum the same whether the overlay is on or off',()=>{
    const run=(engineProfiler:boolean)=>{
      const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,engineProfiler} as Settings));
      sim.running=true;const input=emptyInput();
      for(let i=0;i<240;i++){input.strafe=(i>>5)%2?1:-1;input.fire=i%37<3;input.firePresses=i%37===0?1:0;sim.step(1/120,input);}
      return simulationChecksum(sim);
    };
    expect(run(true)).toBe(run(false));
  });
});

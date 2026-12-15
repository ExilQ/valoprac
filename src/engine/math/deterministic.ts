import {PORTABLE_MATH,pow as portablePow,type PortableMathName} from './portable';

/**
 * 12.61 math modes for the simulation.
 *  - 'native': the browser's own Math (every replay recorded before 12.61).
 *  - 'portable-1': portable.ts (fdlibm ports, identical on every engine).
 *    The ports match V8 (Chrome, Edge, Whale) bit for bit for every function
 *    except pow, so Chromium sessions behave exactly as before.
 *
 * Simulation code and the three.js math it calls during a tick both read the
 * global `Math`, so a portable simulation swaps the global functions while
 * one of its methods runs (re-entrant, restored in `finally`). Nothing else
 * runs during that synchronous window; rendering, audio and UI always see the
 * browser's own Math.
 */
/** 'chromium' (never recorded) = portable functions with the engine's own `**`: how pre-12.61 Chromium files are re-checked in other browsers. */
export type MathMode='native'|'portable-1'|'chromium';
export const CURRENT_MATH_MODE:MathMode='portable-1';

const NAMES=Object.keys(PORTABLE_MATH) as PortableMathName[];
const globalMath=Math as unknown as Record<string,unknown>;
/** Whatever `Math` held when the outermost portable scope opened, put back when it closes. */
// 12.64: the swapped-out natives live in a fixed array indexed like NAMES. The
// old record gained and lost keys on every outermost call (delete), which kept
// it in V8's slow dictionary mode on a path taken thousands of times a second.
const savedFns:(unknown|undefined)[]=NAMES.map(()=>undefined);
let depth=0,nativePow=false;

export function enterPortableMath(enginePow=false){
  if(depth++===0){nativePow=enginePow;
    for(let i=0;i<NAMES.length;i++){const name=NAMES[i];if(enginePow&&name==='pow')continue;savedFns[i]=globalMath[name];globalMath[name]=PORTABLE_MATH[name];}}
}
export function exitPortableMath(){
  if(depth===0)return;
  if(--depth===0){
    for(let i=0;i<NAMES.length;i++){const fn=savedFns[i];if(fn!==undefined){globalMath[NAMES[i]]=fn;savedFns[i]=undefined;}}
    nativePow=false;}
}
export function inPortableMath(){return depth>0;}
export function withMath<T>(mode:MathMode,run:()=>T):T{
  if(mode==='native')return run();
  enterPortableMath(mode==='chromium');
  try{return run();}finally{exitPortableMath();}
}
/** `x ** y` for simulation code: the `**` operator cannot be swapped, so call this instead. */
export function simPow(x:number,y:number){return depth>0&&!nativePow?portablePow(x,y):x**y;}

/**
 * Runs every prototype method of `cls` under its instance's math mode
 * (read from `modeOf`). Getters are wrapped too.
 */
export function bindMathMode<T extends object>(cls:{prototype:T},modeOf:(instance:T)=>MathMode){
  const proto=cls.prototype as Record<string,unknown>;
  for(const name of Object.getOwnPropertyNames(proto)){
    if(name==='constructor')continue;
    const d=Object.getOwnPropertyDescriptor(proto,name)!;
    // 12.64 fast path: inside an outer simulation call the portable functions
    // are already installed (nested calls never switched modes), so nested
    // calls and getters go straight through without a closure or a swap.
    // VWE 4.3: `arguments` passed straight to apply is not built as an object by V8; the old rest
    // parameter made an array on every wrapped call (about 1.2 KB per tick in the free mode).
    const wrap=<F extends (...a:unknown[])=>unknown>(f:F)=>function(this:T){
      const args=arguments as unknown as unknown[];
      if(depth>0)return f.apply(this,args);
      const mode=modeOf(this);if(mode==='native')return f.apply(this,args);
      enterPortableMath(mode==='chromium');
      try{return f.apply(this,args);}finally{exitPortableMath();}
    };
    if(typeof d.value==='function')Object.defineProperty(proto,name,{...d,value:wrap(d.value)});
    else if(d.get||d.set)Object.defineProperty(proto,name,{...d,get:d.get&&wrap(d.get),set:d.set&&wrap(d.set)});
  }
}
/** x·x: what every engine returns for x ** 2 (checked bit for bit), without the pow call. */
export function square(x:number){return x*x;}

let engineCheck:boolean|undefined;
/** True when this browser's Math already returns the portable bits (V8 does), probed once on awkward inputs. */
export function engineMatchesPortableMath(){
  if(engineCheck!==undefined)return engineCheck;
  const probes=[1,-1,.5,2.5,1e-7,3.9,48.7,-27.3,1e5+.3];
  const native:Record<string,unknown>=depth>0?Object.fromEntries(NAMES.map((name,i)=>[name,savedFns[i]??globalMath[name]])):Math as unknown as Record<string,unknown>;
  engineCheck=probes.every(x=>(['sin','cos','tan','atan','exp'] as const).every(n=>Object.is((native[n] as (v:number)=>number)(x),PORTABLE_MATH[n](x)))&&
    Object.is((native.asin as (v:number)=>number)(x/1e6),PORTABLE_MATH.asin(x/1e6))&&Object.is((native.acos as (v:number)=>number)(x/1e6),PORTABLE_MATH.acos(x/1e6))&&
    Object.is((native.log as (v:number)=>number)(Math.abs(x)),PORTABLE_MATH.log(Math.abs(x)))&&Object.is((native.atan2 as (a:number,b:number)=>number)(x,-x/3),PORTABLE_MATH.atan2(x,-x/3))&&
    Object.is((native.hypot as (...v:number[])=>number)(x,x*.7,3),PORTABLE_MATH.hypot(x,x*.7,3)));
  return engineCheck;
}
/** Test hook: forget the probe result. */
export function resetEngineMathCheck(){engineCheck=undefined;}

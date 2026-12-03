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
const saved:Record<string,unknown>={};
let depth=0,nativePow=false;

export function enterPortableMath(enginePow=false){
  if(depth++===0){nativePow=enginePow;for(const name of NAMES){if(enginePow&&name==='pow')continue;saved[name]=globalMath[name];globalMath[name]=PORTABLE_MATH[name];}}
}
export function exitPortableMath(){
  if(depth===0)return;
  if(--depth===0){for(const name of NAMES)if(name in saved)globalMath[name]=saved[name];for(const name of NAMES)delete saved[name];nativePow=false;}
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
    const wrap=<F extends (...a:unknown[])=>unknown>(f:F)=>function(this:T,...args:unknown[]){const mode=modeOf(this);return mode==='native'?f.apply(this,args):withMath(mode,()=>f.apply(this,args));};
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
  const native=depth>0?saved:Math as unknown as Record<string,unknown>;
  engineCheck=probes.every(x=>(['sin','cos','tan','atan','exp'] as const).every(n=>Object.is((native[n] as (v:number)=>number)(x),PORTABLE_MATH[n](x)))&&
    Object.is((native.asin as (v:number)=>number)(x/1e6),PORTABLE_MATH.asin(x/1e6))&&Object.is((native.acos as (v:number)=>number)(x/1e6),PORTABLE_MATH.acos(x/1e6))&&
    Object.is((native.log as (v:number)=>number)(Math.abs(x)),PORTABLE_MATH.log(Math.abs(x)))&&Object.is((native.atan2 as (a:number,b:number)=>number)(x,-x/3),PORTABLE_MATH.atan2(x,-x/3))&&
    Object.is((native.hypot as (...v:number[])=>number)(x,x*.7,3),PORTABLE_MATH.hypot(x,x*.7,3)));
  return engineCheck;
}
/** Test hook: forget the probe result. */
export function resetEngineMathCheck(){engineCheck=undefined;}

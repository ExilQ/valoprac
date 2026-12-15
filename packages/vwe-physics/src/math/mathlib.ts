import {PORTABLE_MATH} from './portable';
/**
 * The transcendental functions the simulation uses. ECMAScript only
 * approximates them, so browsers can disagree in the last bit. The engine never
 * reads the global `Math` for these: each world carries a MathLib.
 *  - PORTABLE_MATH_LIB: fdlibm ports (portable.ts), identical on every engine.
 *    This is the default and matches valoprac's 'portable-1' math mode.
 *  - NATIVE_MATH_LIB: the engine's own Math, for recordings made with it.
 *  - HOST_MATH_LIB: reads the global `Math` at call time, for a host that swaps
 *    the global functions itself (valoprac's math modes do).
 * +, -, *, /, sqrt, abs, min, max, floor, ceil, trunc and sign are exact
 * everywhere and are used directly.
 */
export interface MathLib {
 readonly id:'portable-1'|'native'|'host';
 sin(x:number):number;cos(x:number):number;atan2(y:number,x:number):number;exp(x:number):number;
 /** Two-argument hypot. The portable version is portable.hypot(a,b) unrolled (same operations, no rest array). */
 hypot2(a:number,b:number):number;
}
function portableHypot2(a:number,b:number){
 const x=Math.abs(a),y=Math.abs(b);
 if(x===Infinity||y===Infinity)return Infinity;
 if(x!==x||y!==y)return NaN;
 const max=x>y?x:y;
 if(max===0)return 0;
 // Kahan-compensated sum in the same order as portable.hypot.
 const n0=x/max,s0=n0*n0,p0=0+s0,c0=(p0-0)-s0;
 const n1=y/max,s1=n1*n1-c0,p1=p0+s1;
 return Math.sqrt(p1)*max;
}
export const PORTABLE_MATH_LIB:MathLib=Object.freeze({id:'portable-1',sin:PORTABLE_MATH.sin,cos:PORTABLE_MATH.cos,atan2:PORTABLE_MATH.atan2,exp:PORTABLE_MATH.exp,hypot2:portableHypot2});
export const NATIVE_MATH_LIB:MathLib=Object.freeze({id:'native',sin:Math.sin,cos:Math.cos,atan2:Math.atan2,exp:Math.exp,hypot2:(a:number,b:number)=>Math.hypot(a,b)});
export const HOST_MATH_LIB:MathLib=Object.freeze({id:'host',sin:(x:number)=>Math.sin(x),cos:(x:number)=>Math.cos(x),atan2:(y:number,x:number)=>Math.atan2(y,x),exp:(x:number)=>Math.exp(x),hypot2:(a:number,b:number)=>Math.hypot(a,b)});

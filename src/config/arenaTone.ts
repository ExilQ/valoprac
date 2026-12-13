/**
 * 13.11 background tone (display only, stored apart from Settings like arena
 * patterns, so replay headers and integrity checksums are unchanged).
 *
 * 'comfort' (default) keeps each map's hues but lowers their saturation, keeps
 * walls a little below the old near-white, brings the dark lower wall band and
 * cover blocks closer to the wall, and mutes the sky. Targets (dark bots with
 * orange and yellow trim), the crosshair and the enemy highlight then stand out
 * against a quieter background. 'vivid' is the 12.57–13.10 look.
 */
export const ARENA_TONES=[
 ['comfort','편안하게 (기본)'],
 ['vivid','선명하게 (이전)'],
] as const;
export type ArenaTone=typeof ARENA_TONES[number][0];
const KEY='valoprac-arena-tone-v1';
export const DEFAULT_ARENA_TONE:ArenaTone='comfort';
const TONES=new Set<string>(ARENA_TONES.map(([value])=>value));
let cached:ArenaTone|null=null;

export function loadArenaTone():ArenaTone{
 if(cached)return cached;
 try{const raw=localStorage.getItem(KEY);cached=raw&&TONES.has(raw)?raw as ArenaTone:DEFAULT_ARENA_TONE;}
 catch{cached=DEFAULT_ARENA_TONE;}
 return cached;
}
/** Applies the tone for this visit and saves it; returns false when the browser refused to save it. */
export function storeArenaTone(tone:ArenaTone){
 if(!TONES.has(tone))return false;
 cached=tone;
 try{localStorage.setItem(KEY,tone);return true;}
 catch{return false;}
}
/** Tests only: forget the cached choice so the next load reads storage again. */
export function resetArenaToneCache(){cached=null;}

/* OKLab (Björn Ottosson, 2020): perceptual lightness L and chroma C. */
const toLinear=(v:number)=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const toSrgb=(v:number)=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055;
export interface OkLch {l:number;c:number;h:number}
export function hexToOklch(hex:number):OkLch{
 const r=toLinear((hex>>16&255)/255),g=toLinear((hex>>8&255)/255),b=toLinear((hex&255)/255);
 const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),
  s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 const L=.2104542553*l+.793617785*m-.0040720468*s,A=1.9779984951*l-2.428592205*m+.4505937099*s,B=.0259040371*l+.7827717662*m-.808675766*s;
 return {l:L,c:Math.hypot(A,B),h:Math.atan2(B,A)};
}
export function oklchToHex({l:L,c,h}:OkLch):number{
 const A=c*Math.cos(h),B=c*Math.sin(h);
 const l=(L+.3963377774*A+.2158037573*B)**3,m=(L-.1055613458*A-.0638541728*B)**3,s=(L-.0894841775*A-1.291485548*B)**3;
 const channel=(v:number)=>Math.round(255*Math.min(1,Math.max(0,toSrgb(Math.min(1,Math.max(0,v))))));
 return channel(4.0767416621*l-3.3077115913*m+.2309699292*s)<<16|channel(-1.2684380046*l+2.6097574011*m-.3413193965*s)<<8|channel(-.0041960771*l-.7034186147*m+1.707614701*s);
}
/** Relative luminance (WCAG) of an sRGB hex colour. */
export function relativeLuminance(hex:number){
 return .2126*toLinear((hex>>16&255)/255)+.7152*toLinear((hex>>8&255)/255)+.0722*toLinear((hex&255)/255);
}
/**
 * Map a colour's lightness from the range its role spans across all maps
 * into a target band (map-to-map order is kept), and cap its chroma. The hue
 * never changes, so every map keeps its identity.
 */
export function toneColor(hex:number,source:readonly [number,number],band:readonly [number,number],maxChroma:number){
 const c=hexToOklch(hex),span=source[1]-source[0];
 const t=span>1e-6?Math.min(1,Math.max(0,(c.l-source[0])/span)):.5;
 return oklchToHex({l:band[0]+(band[1]-band[0])*t,c:Math.min(c.c,maxChroma),h:c.h});
}

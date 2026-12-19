import * as T from 'three';
import type {Quality} from '../types';

/**
 * 13.13 baked surface maps (public/models/surfaces, written by tools/map-textures/bake_surfaces.py).
 * High and Ultra swap the 256px procedural maps for 1024px (High, and patterned sets) or 2048px (Ultra)
 * WebP sets of the same families and tile layouts. Visual only: collisions, replays and the simulation
 * never read them, and a missing or failed set keeps the procedural maps.
 */
/** `height`: the normal map's alpha holds the height field (VWE 8.4, parallax on Ultra). */
export interface BakedSurfaceSet {family:string;pattern:string|null;size:number;base:string;normal:string;rough:string;height?:boolean;}
export interface BakedSurfaceManifest {version:1;sets:BakedSurfaceSet[];bytes:number;}
export const BAKED_SURFACE_ROOT='/models/surfaces/';
/** Decoded RGBA bytes with mips the baked maps may hold on the GPU at once, per texture quality. */
export const BAKED_SURFACE_GPU_BUDGET:Readonly<Record<Quality,number>>={low:0,medium:0,high:160*1024*1024,ultra:512*1024*1024};
/** Share of the budget 2048px sets may take, so later families still get 1024px instead of procedural maps. */
export const BAKED_LARGE_SET_SHARE=.6;
export const bakedSetGpuBytes=(size:number)=>Math.ceil(size*size*4*3*4/3);
export const bakedSize=(quality:Quality,pattern?:string|null)=>quality==='ultra'&&!pattern?2048:quality==='high'||quality==='ultra'?1024:0;

export function isBakedSurfaceManifest(value:unknown):value is BakedSurfaceManifest {
  if(!value||typeof value!=='object')return false;
  const v=value as Partial<BakedSurfaceManifest>,file=(s:unknown)=>typeof s==='string'&&/^[a-z0-9-]+\.webp$/.test(s);
  return v.version===1&&typeof v.bytes==='number'&&Array.isArray(v.sets)&&v.sets.every(s=>s&&typeof s.family==='string'&&(s.pattern===null||typeof s.pattern==='string')
    &&Number.isInteger(s.size)&&file(s.base)&&file(s.normal)&&file(s.rough));
}
/** The set a material uses at this quality: exact size first, then the largest smaller one. */
export function pickBakedSet(manifest:BakedSurfaceManifest,family:string,pattern:string|undefined,quality:Quality):BakedSurfaceSet|undefined {
  const size=bakedSize(quality,pattern);if(!size)return undefined;
  return manifest.sets.filter(s=>s.family===family&&(s.pattern??undefined)===pattern&&s.size<=size).sort((a,b)=>b.size-a.size)[0];
}
export async function fetchBakedSurfaceManifest(root=BAKED_SURFACE_ROOT):Promise<BakedSurfaceManifest|null>{
  try{const r=await fetch(`${root}manifest.json`,{cache:'no-cache'});if(!r.ok)return null;const m:unknown=await r.json();return isBakedSurfaceManifest(m)?m:null;}
  catch{return null;}
}
export type BakedTextureLoader=(url:string)=>Promise<T.Texture>;
export const loadBakedTexture:BakedTextureLoader=url=>new Promise((resolve,reject)=>{new T.TextureLoader().load(url,resolve,undefined,reject);});

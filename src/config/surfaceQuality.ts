import type {Quality} from '../engine/types';
import type {VisualMaterialId} from './materials';
/** Procedural material map size, maps and anisotropic filtering per texture quality. */
export const SURFACE_QUALITY:Readonly<Record<Quality,{size:number;normal:boolean;roughness:boolean;anisotropy:number}>>={
  low:{size:32,normal:false,roughness:false,anisotropy:1},
  medium:{size:64,normal:false,roughness:true,anisotropy:2},
  // 12.21: High gains Ultra's 256px maps so joints and trims stay crisp at arm's
  // length; the complete library stays inside the 16 MiB budget. Ultra adds
  // sharper oblique filtering instead of larger maps.
  high:{size:256,normal:true,roughness:true,anisotropy:8},
  ultra:{size:256,normal:true,roughness:true,anisotropy:16},
};
/**
 * VWE 7.3: Low and Medium map sizes when material detail is on (every preset above Minimum).
 * Larger maps hold the weathering (stains, joint dirt, chipped edges, scuffs, speckle). The
 * shader and the number of texture reads stay the same; Minimum keeps the 32px maps.
 */
export const SURFACE_DETAIL_SIZE:Readonly<Partial<Record<Quality,number>>>={low:128,medium:256};
/**
 * VWE 9.3: Medium draws a real normal map (256 px, the same as High's) on the surfaces with the
 * deepest relief: brick courses, stone blocks and board-formed concrete. Plaster, paint and the
 * rest keep the relief baked into their colour (VWE 8.2), so most Medium materials are unchanged.
 */
export const MEDIUM_NORMAL_MATERIALS:ReadonlySet<VisualMaterialId>=new Set<VisualMaterialId>(['brick','stone','raw-concrete']);
export const surfaceHasNormal=(quality:Quality,id:VisualMaterialId)=>SURFACE_QUALITY[quality].normal||quality==='medium'&&MEDIUM_NORMAL_MATERIALS.has(id);

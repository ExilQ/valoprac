import type {GraphicsPreset} from '../engine/types';

/** Unreal Engine 5 style look per preset (see src/engine/rendering/UnrealLook.ts).
 *  12.51 gave it to High/Ultra only. VWE 7.1 moves the parts that cost nothing
 *  per pixel beyond the tone curve down to Low and Medium:
 *  - filmic: the UE Filmic tone curve replaces Neutral in the existing shaders
 *    (no extra pass; about a dozen more ALU per pixel than Neutral).
 *  - exposure: .885 (.85 before VWE 8.3) where the arena capture brightens indirect light; Low has no
 *    capture, so it keeps 1 (at .85 the walls and floor read darker than before).
 *  - captureSize: arena reflection capture, rendered once at load (0 = studio probe).
 *  - skyOcclusion / contactShadows / vignette stay High/Ultra until their own stages (VWE 9.3: contact shadows on Medium).
 *  - sunScale / skyScale (VWE 8.3): key against sky. Above Minimum the sun is a
 *    little stronger and the sky light (hemisphere and reflection capture) weaker,
 *    so faces turned from the sun fall into cool shade instead of reading as
 *    bright as the lit ones. Same lights, same shaders: no cost.
 *  Minimum keeps nothing. Kept free of Three.js for the settings UI. */
export interface UnrealLook {
  /** True when any part of the look is on. */
  enabled:boolean;filmic:boolean;
  /** Exposure multiplier that goes with the filmic curve (1 without it). */
  exposure:number;captureSize:number;skyOcclusion:boolean;contactShadows:boolean;vignette:number;
  /** Multipliers on the map's sun, its sky light (hemisphere and environment) and its cool fill. */
  sunScale:number;skyScale:number;fillScale:number;
}
/** VWE 8.3 sun and sky balance above Minimum (see sunScale / skyScale). Low has no
 *  reflection capture adding to its sky light, so it keeps more of the hemisphere. */
export const LIGHT_BALANCE={sunScale:1.2,skyScale:.7,fillScale:1.2} as const;
export const LOW_LIGHT_BALANCE={...LIGHT_BALANCE,skyScale:.82} as const;
/** Exposure on the presets with a reflection capture: .85 before VWE 8.3; ×1.04 keeps their mean brightness with the sky light lowered. */
export const CAPTURE_EXPOSURE=.885;
const OFF:UnrealLook={enabled:false,filmic:false,exposure:1,captureSize:0,skyOcclusion:false,contactShadows:false,vignette:0,sunScale:1,skyScale:1,fillScale:1};
export function unrealLookFor(preset:GraphicsPreset):UnrealLook{
  const full=(captureSize:number):UnrealLook=>({...OFF,...LIGHT_BALANCE,enabled:true,filmic:true,exposure:CAPTURE_EXPOSURE,captureSize,skyOcclusion:true,contactShadows:true,vignette:.25});
  if(preset==='ultra')return full(256);
  if(preset==='high')return full(128);
  // VWE 7.2: the baked sky light (wall-base shade, bounce, soft sun on Low) is one texture read.
  // VWE 9.3: Medium also gets the contact shadows (front-face shadow casting, tighter bias): no extra pass.
  if(preset==='medium')return {...OFF,...LIGHT_BALANCE,enabled:true,filmic:true,exposure:CAPTURE_EXPOSURE,captureSize:64,skyOcclusion:true,contactShadows:true};
  if(preset==='low')return {...OFF,...LOW_LIGHT_BALANCE,enabled:true,filmic:true,skyOcclusion:true};
  return OFF;
}

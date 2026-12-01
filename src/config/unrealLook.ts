import type {GraphicsPreset} from '../engine/types';

/** 12.51 Unreal Engine 5 style lighting, High and Ultra only (see
 *  src/engine/rendering/UnrealLook.ts). Kept free of Three.js for the settings UI. */
export interface UnrealLook {enabled:boolean;captureSize:number;vignette:number}
export function unrealLookFor(preset:GraphicsPreset):UnrealLook{
  if(preset==='ultra')return {enabled:true,captureSize:256,vignette:.25};
  if(preset==='high')return {enabled:true,captureSize:128,vignette:.25};
  return {enabled:false,captureSize:0,vignette:0};
}


import type {Settings,WeaponId} from '../engine/types';

/**
 * 12.50 Unreal native client handoff. The browser writes this file; the
 * Windows client reads it from `-profile=<path>` or Saved/valoprac-profile.json
 * (see unreal/VALOPRAC/Source/VALOPRAC/Private/ValopracNative.cpp).
 * Only values the native port understands are included.
 */
export interface NativeProfile {
  schema:1;
  map:string;
  weapon:'rifleA'|'rifleB'|'sheriff';
  quality:'high'|'ultra';
  sensitivity:number;
  adsSensitivity:number;
  fieldOfView:number;
  frameRateLimit:number;
  source:{app:'valoprac-web';version:string};
}

/** Weapons the native staging port implements; others fall back to the Vandal-style rifle. */
const NATIVE_WEAPONS=new Set(['rifleA','rifleB','sheriff']);
/** Maps exported to unreal/VALOPRAC/Content/Data/maps.json. */
export function nativeProfile(settings:Settings,weapon:WeaponId,version:string):NativeProfile{
  return {
    schema:1,
    map:settings.practiceMap,
    weapon:NATIVE_WEAPONS.has(weapon)?weapon as NativeProfile['weapon']:'rifleA',
    quality:settings.graphicsPreset==='ultra'?'ultra':'high',
    sensitivity:settings.sensitivity,
    adsSensitivity:settings.adsSensitivity,
    fieldOfView:settings.fov,
    frameRateLimit:settings.frameLimit>0?settings.frameLimit:0,
    source:{app:'valoprac-web',version},
  };
}

/** Saves the profile next to the downloaded client (Downloads by default). */
export function downloadNativeProfile(profile:NativeProfile){
  const blob=new Blob([JSON.stringify(profile,null,2)+'\n'],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='valoprac-profile.json';document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

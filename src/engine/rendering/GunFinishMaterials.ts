import * as T from 'three';
import {GUN_FINISHES,type GunFinishId} from '../../config/gunFinishes';
import {wearFrameFor,writeWearFrame} from './GunWear';
import type {SurfaceMaterialLibrary} from './SurfaceMaterials';

/** 13.11: the library material for a real gun finish, with its clear coat and worn edges. */
export function gunMaterial(surfaces:SurfaceMaterialLibrary,id:GunFinishId,tint?:number):T.MeshStandardMaterial {
  const f=GUN_FINISHES[id];
  const m=surfaces.material(f.family,{tint:tint??f.color,metersPerTile:f.tile,roughness:f.roughness,metalness:f.metalness,clearcoat:f.clearcoat,clearcoatRoughness:f.clearcoatRoughness,
    wear:f.wear.amount>0?f.wear:undefined});
  // 13.12: the HD export and HD models pick their finish textures by this.
  m.userData.gunFinish=id;return m;
}
/** Gives a part its edge-wear frame (see GunWear) before it is placed or merged. */
export const partGeometry=(g:T.BufferGeometry)=>writeWearFrame(g,wearFrameFor(g));

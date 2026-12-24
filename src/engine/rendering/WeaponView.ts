import type { WeaponSurfaceFinish } from '../../config/weaponFinishes';
import {REVOLVER_GAP_Z,REVOLVER_MUZZLE,buildRevolver} from './SidearmView';
import {buildServiceRifle} from './RifleFormView';
import {createOperatorVisual} from './OperatorVisual';
import {createArms} from './ViewmodelArms';
import * as T from 'three';
import type { WeaponId } from '../types';
import {mergeStaticArchitecture} from './StaticGeometry';
import {GUN_FINISHES,type GunFinishId} from '../../config/gunFinishes';
import {gunMaterial} from './GunFinishMaterials';
import {tagGunPart} from './GunDetail';
import type {EdgeWear} from './GunWear';
import {SurfaceMaterialLibrary} from './SurfaceMaterials';
import type {VisualMaterialId} from '../../config/materials';
import {createMuzzleEffect,type MuzzleEffect,type MuzzleEffectSpec} from './MuzzleEffects';
import {createFormStudyVisual,formStudyTemplate} from './FormStudyModels';
import {createGunInspectRig,type GunInspectPose} from './GunInspectRig';
/** 13.11: height of each original rifle's sight line above the weapon origin (see viewmodel ADS). */
export const ORIGINAL_SIGHT_LINE={rifleA:.096,rifleB:.104} as const;
export interface WeaponVisual {
  root:T.Group;sights:T.Group;magazine:T.Group;cylinder:T.Group;hammer:T.Group;muzzle:T.Mesh;accent:T.MeshStandardMaterial;
  /** 13.11: flash, smoke and heat glow on `muzzle` (see MuzzleEffects). */
  muzzleEffect?:MuzzleEffect;
  animate?:(time:number,speed:number,reload:number,kick:number,ads:number)=>void;
  animateBolt?:(phase:number)=>void;
  /** Moving action travel 0..1 (draw rack and pump or bolt cycling). */
  animateAction?:(amount:number)=>void;
  /** 13.11: turn the gun alone (an inspect) while the shoulders stay put; null returns it to rest.
   * 13.22: every gun has one, posed by a gun inspect frame (gunInspect.ts, GunInspectRig.ts). */
  inspect?:(pose:GunInspectPose|null)=>void;
  /** 13.10: trigger press 0..1 (1 at the back of its travel); the index pad follows the blade. */
  animateTrigger?:(amount:number)=>void;
  /** VWE 9.2: true swaps in the lighter model (Minimum and Low); only the FORM STUDY rifles have one. */
  lite?:(on:boolean)=>void;
  dispose?:()=>void;
}
// Independently authored, meter-scale weapon artwork. No downloaded game assets.
// Receivers, stocks, magazines and grips use their own side-profile topology, not scaled cubes.
export function createWeaponView(id:WeaponId,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,material:(m:T.Material)=>T.Material,surfaceLibrary?:SurfaceMaterialLibrary,finish?:WeaponSurfaceFinish):WeaponVisual {
  if(id==='operator')return createOperatorVisual(geometry,material,createArms,surfaceLibrary,finish);
  // 13.11: once eXiL's FORM STUDY rifles are loaded, the Vandal and Phantom in their original finish use them.
  const study=finish?null:formStudyTemplate(id);
  if(study)return createFormStudyVisual(study,geometry,material,surfaceLibrary);
  const surfaces=surfaceLibrary??new SurfaceMaterialLibrary();
  const root=new T.Group(),sights=new T.Group(),magazine=new T.Group(),cylinder=new T.Group(),hammer=new T.Group();
  root.name=`VALOPRAC ${id} original viewmodel`;
  sights.name="open sight posts";
  magazine.name="magazine";
  cylinder.name="revolver cylinder";
  hammer.name="hammer";
  root.add(sights,magazine,cylinder,hammer);
  const sheriff=id==='sheriff',phantom=id==='rifleB';
  // 13.11: real finishes. Out of the box the Sheriff is a blued revolver with walnut grips and the rifles
  // are phosphated or anodized with wood or polymer furniture; a skin keeps its colours and gains worn edges.
  const bare=GUN_FINISHES.blued.wear;
  const mat=(family:VisualMaterialId,color:number,roughness?:number,metalness?:number,wear?:EdgeWear)=>material(surfaces.material(family,{tint:color,roughness,metalness,wear})) as T.MeshStandardMaterial;
  const gm=(id:GunFinishId,tint?:number)=>material(gunMaterial(surfaces,id,tint)) as T.MeshStandardMaterial;
  const steel=finish?mat('steel',finish.steel,finish.roughness??.34,undefined,bare):gm(sheriff?'blued':phantom?'anodized':'parkerized'),
    edge=finish?mat('brushed-metal',finish.edge??0x8d999b,.31):gm('bright'),dark=finish?mat('painted-metal',finish.dark??0x1c282f,.51,undefined,{...bare,amount:.45}):gm('oxide'),
    polymer=finish?mat('plastic',finish.polymer??0x303e44,.83,undefined,GUN_FINISHES.polymer.wear):gm(sheriff?'walnut':phantom?'polymer':'birch'),
    rubber=!finish&&sheriff?gm('walnut',0x3a2214):gm('rubber'),brass=gm('brass');
  // Kept for existing theme API; no decorative emissive stripes are used.
  const accent=mat('painted-metal',phantom?0x6e8c90:0xa79570,.49,.6);accent.emissive.set(0x000000);
  if(sheriff){
    // 13.25: a large-frame double-action .44 with a 6.5 inch barrel, built in SidearmView.
    buildRevolver({steel,cylinder:finish?mat('steel',finish.steel,.32,undefined,bare):steel,edge,dark,wood:polymer,inlay:finish?accent:gm('oxide',0xb4552f),brass},{root,cylinder,hammer},geometry);
  }else{
    // 13.29: the skinned rifles (and the originals while the FORM STUDY models load) in RifleFormView.
    buildServiceRifle(phantom?'phantom':'vandal',{metal:steel,frame:polymer,dark,bright:edge,rubber,panel:polymer,brass,pin:dark,accent},
      {root,action:hammer,magazine,sights},geometry,phantom?ORIGINAL_SIGHT_LINE.rifleB:ORIGINAL_SIGHT_LINE.rifleA);
  }
  const arms=createArms(root,id as 'rifleA'|'rifleB'|'sheriff',geometry,material,surfaces);
  // 13.11: revolver flash with cylinder-gap jets, the suppressor's faint glow, the AK slant
  // compensator's flash thrown up and to the right. Placed at the front of each muzzle.
  const effectSpec:MuzzleEffectSpec=sheriff?{device:'revolver',caliber:'magnum',hotRadius:.0145,hotLength:.06,cylinderGap:REVOLVER_GAP_Z-REVOLVER_MUZZLE[2]}
    :phantom?{device:'suppressor',caliber:'rifle',hotRadius:.0195,hotLength:.19}:{device:'slant',caliber:'rifle',hotRadius:.0115,hotLength:.06};
  const effect=createMuzzleEffect(effectSpec,geometry,material),muzzle=effect.mesh;root.add(muzzle);
  if(sheriff)muzzle.position.set(...REVOLVER_MUZZLE);else muzzle.position.set(0,phantom?.014:.005,phantom?-.615:-.612);
  // Batch static details within their existing articulated parent. Local-space
  // transforms keep magazines, sights, cylinder and hammer independently animated.
  // Named major forms stay inspectable; skinned arms and muzzle stay separate.
  for(const parent of [root,sights,magazine,cylinder,hammer]){
    const groups=new Map<T.MeshStandardMaterial,T.Mesh[]>();
    for(const child of parent.children){
      if(!(child instanceof T.Mesh)||child instanceof T.SkinnedMesh||child.name||!(child.material instanceof T.MeshStandardMaterial))continue;
      const list=groups.get(child.material)??[];list.push(child);groups.set(child.material,list);
    }
    for(const [surface,list] of groups){
      if(list.length<2)continue;
      const merged=mergeStaticArchitecture(list,'local');if(!merged)continue;
      const batch=tagGunPart(new T.Mesh(geometry(merged),surface));batch.name='batched static detail';parent.add(batch);
      for(const part of list){parent.remove(part);part.geometry.dispose();}
    }
  }
  const rig=createGunInspectRig(root,arms);
  return {root,sights,magazine,cylinder,hammer,muzzle,muzzleEffect:effect,accent,animate(time,speed,reload,kick,ads){arms.animate(time,speed,reload,kick,ads);},
    animateTrigger:arms.animateTrigger,inspect:rig.apply,dispose(){arms.dispose();
    if(!surfaceLibrary)surfaces.dispose();}};
}

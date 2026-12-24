import type { WeaponSurfaceFinish } from '../../config/weaponFinishes';
import {REVOLVER_GAP_Z,REVOLVER_MUZZLE,buildRevolver} from './SidearmView';
import {createOperatorVisual} from './OperatorVisual';
import {createArms} from './ViewmodelArms';
import * as T from 'three';
import type { WeaponId } from '../types';
import {mergeStaticArchitecture} from './StaticGeometry';
import {GUN_FINISHES,type GunFinishId} from '../../config/gunFinishes';
import {gunMaterial,partGeometry} from './GunFinishMaterials';
import {bevelSegments,curveSegments,cylinderGeometry,filletOutline,filletRadius,tagGunPart,torusGeometry,tubeGeometry} from './GunDetail';
import type {EdgeWear} from './GunWear';
import {SurfaceMaterialLibrary,writeWorldScaleUV} from './SurfaceMaterials';
import {VISUAL_MATERIALS,type VisualMaterialId} from '../../config/materials';
import {createMuzzleEffect,type MuzzleEffect,type MuzzleEffectSpec} from './MuzzleEffects';
import {createFormStudyVisual,formStudyTemplate} from './FormStudyModels';
import {createGunInspectRig,type GunInspectPose} from './GunInspectRig';
/** 13.11: height of each original rifle's sight line above the weapon origin (see viewmodel ADS). */
export const ORIGINAL_SIGHT_LINE={rifleA:.096,rifleB:.104} as const;
const PHANTOM_SIGHT=ORIGINAL_SIGHT_LINE.rifleB;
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
  const mesh=(g:T.BufferGeometry,m:T.Material,parent:T.Group=root)=>{const family=m.userData.visualMaterialId as VisualMaterialId|undefined;
    if(family)writeWorldScaleUV(g,m.userData.surfaceMetersPerTile??VISUAL_MATERIALS[family].metersPerTile);
    const o=tagGunPart(new T.Mesh(geometry(partGeometry(g)),m));
    o.castShadow=false;
    o.receiveShadow=false;
    parent.add(o);
    return o;};
  // 12.63: 3.2 mm two-step bevels (was 2 mm, one step). The rounded edges catch
  // the key and rim lights as thin highlights, which is most of what makes a
  // hard-surface prop read as machined rather than cut from card.
  const profile=(points:[number,number][],width:number,m:T.Material,parent:T.Group=root,offset=0,bevel=.0032,holes:[number,number][][]=[])=>{
    const r=filletRadius(m),s=new T.Shape();filletOutline(points,r).forEach(([z,y],i)=>i?s.lineTo(-z,y):s.moveTo(-z,y));s.closePath();
    for(const loop of holes){const hole=new T.Path();filletOutline(loop,r).forEach(([z,y],i)=>i?hole.lineTo(-z,y):hole.moveTo(-z,y));hole.closePath();s.holes.push(hole);}
    const b=Math.min(bevel,width*.18);
    const g=new T.ExtrudeGeometry(s,{depth:width-b*2,bevelEnabled:b>0,bevelSize:b,bevelThickness:b,bevelSegments:bevelSegments(b>.0012?2:1),curveSegments:curveSegments(2),steps:1});
    g.translate(0,0,-(width-b*2)/2);g.rotateY(Math.PI/2);const o=mesh(g,m,parent);o.position.x=offset;return o;
  };
  const plate=(w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material,parent:T.Group=root)=>{const o=profile([[z-d/2,y-h/2],[z+d/2,y-h/2],[z+d/2,y+h/2],[z-d/2,y+h/2]],w,m,parent,x);
    return o;};
  const tube=(r:number,l:number,x:number,y:number,z:number,m:T.Material,parent:T.Group=root,n=16)=>{const o=mesh(cylinderGeometry(r,r,l,n,1),m,parent);
    o.rotation.x=Math.PI/2;
    o.position.set(x,y,z);
    return o;};
  const fastener=(x:number,y:number,z:number,r=.003)=>{const o=mesh(cylinderGeometry(r,r,.002,8),dark);o.rotation.z=Math.PI/2;o.position.set(x,y,z);};
  const triggerGuard=(z:number,y:number,width:number)=>{
    const curve=new T.CatmullRomCurve3([new T.Vector3(0,y+.017,z+.027),new T.Vector3(0,y-.016,z+.015),new T.Vector3(0,y-.021,z-.029),new T.Vector3(0,y+.009,z-.042)]);
    mesh(tubeGeometry(curve,10,width,6,false),steel);
    const trigger=profile([[z+.002,y+.019],[z-.004,y+.003],[z-.001,y-.008],[z-.009,y-.005],[z-.012,y+.005],[z-.009,y+.021]],.008,dark);trigger.name='curved trigger';
  };
  if(sheriff){
    // 13.25: a large-frame double-action .44 with a 6.5 inch barrel, built in SidearmView.
    buildRevolver({steel,cylinder:finish?mat('steel',finish.steel,.32,undefined,bare):steel,edge,dark,wood:polymer,inlay:finish?accent:gm('oxide',0xb4552f),brass},{root,cylinder,hammer},geometry);
  }else if(phantom){
    // 13.11: suppressed AR-15-pattern carbine. Flat-top upper with a continuous Picatinny
    // rail, forward assist and ejection port on the right, flared magwell lower, free-float
    // handguard with M-LOK slots, buffer tube and collapsible stock, slim can on a mount.
    profile([[-.142,.044],[.08,.044],[.08,.006],[.096,.004],[.096,-.032],[.086,-.052],[.006,-.052],[-.002,-.062],[-.08,-.062],[-.086,-.04],[-.108,-.016],[-.142,-.006]],.05,steel).name="receiver";
    // Upper/lower parting line and pivot pin on the visible side.
    plate(.0506,.0016,.21,0,.0042,-.03,dark);fastener(-.0253,-.006,-.1,.0035);fastener(-.0253,-.004,.062,.0035);
    profile([[-.142,.04],[-.394,.04],[-.396,.03],[-.396,-.012],[-.384,-.024],[-.152,-.024],[-.142,-.012]],.054,polymer);
    for(const x of [-.0272,.0272])for(let z=-.37;z<-.17;z+=.034)plate(.0022,.008,.022,x,.006,z,dark);
    // Top rail over the upper and the rear of the handguard, and a short front section for the
    // front sight; the handguard top under the support hand stays smooth.
    plate(.022,.006,.316,0,.047,-.078,dark);plate(.022,.006,.05,0,.047,-.371,dark);
    for(let z=-.229;z<.076;z+=.0105)plate(.0222,.0024,.0052,0,.0506,z,steel);
    for(let z=-.39;z<-.35;z+=.0105)plate(.0222,.0024,.0052,0,.0506,z,steel);
    tube(.0105,.27,0,.014,-.27,steel).name="barrel";
    tube(.016,.016,0,.014,-.414,steel,root,20);
    tube(.0195,.19,0,.014,-.516,dark,root,24).name="suppressor";
    for(const z of [-.43,-.6])tube(.0201,.006,0,.014,z,steel,root,24);
    tube(.0175,.004,0,.014,-.6125,edge,root,24);tube(.006,.003,0,.014,-.615,dark,root,10);
    // Buffer tube, castle nut and collapsible stock.
    tube(.0145,.21,0,.014,.2,steel,root,16);tube(.0175,.008,0,.014,.1,edge,root,8);
    profile([[.165,.033],[.31,.033],[.318,.024],[.322,-.086],[.306,-.096],[.286,-.05],[.214,-.018],[.165,-.006]],.044,polymer).name="stock";
    plate(.034,.0065,.1,0,.0325,.255,rubber).name='cheek riser';
    for(const x of [-.0222,.0222])profile([[.2,.012],[.29,.012],[.302,-.06],[.286,-.068],[.268,-.04],[.205,-.012]],.0024,dark,root,x,.0008);
    plate(.048,.124,.016,0,-.031,.33,rubber);
    // Charging handle, forward assist, ejection port, brass deflector, bolt catch, selector, release.
    plate(.044,.008,.013,0,.038,.0875,dark);
    tube(.0055,.03,.0285,.026,.058,steel,root,10);
    plate(.002,.018,.062,.0252,.022,-.02,dark);plate(.008,.012,.016,.028,.03,.05,steel);
    plate(.003,.016,.012,-.0255,-.012,-.006,edge);
    plate(.004,.008,.028,-.0265,.006,.068,edge);fastener(-.0265,.006,.054,.005);
    fastener(.0262,-.024,-.012,.0055);
    profile([[.071,-.042],[.119,-.045],[.151,-.146],[.128,-.158],[.089,-.145],[.063,-.079]],.043,polymer);
    // 30-round STANAG-type magazine, slight forward curve at the bottom.
    magazine.position.set(0,-.06,-.01);
    profile([[-.071,.019],[-.004,.019],[-.004,-.062],[-.01,-.118],[-.019,-.164],[-.089,-.166],[-.084,-.118],[-.075,-.062]],.026,steel,magazine);
    plate(.031,.009,.074,0,-.167,-.054,dark,magazine);
    for(const x of [-.0132,.0132])plate(.0016,.09,.004,x,-.065,-.046,dark,magazine);
    triggerGuard(.033,-.069,.003);
  }else{
    // 13.11: AKM-pattern rifle. Stamped receiver with riveted trunnions and a ribbed dust
    // cover, rear sight block at the front of the receiver, upper handguard over the gas tube,
    // palm-swell lower handguard, angled gas block, front sight base with protective ears,
    // cleaning rod, bayonet lug, slant compensator and a curved 30-round magazine.
    profile([[-.152,.03],[-.142,.038],[.09,.038],[.104,.034],[.114,.022],[.118,-.006],[.116,-.05],[.032,-.05],[.024,-.036],[-.11,-.036],[-.142,-.03],[-.152,-.016]],.046,steel).name="receiver";
    profile([[-.112,.036],[.09,.036],[.102,.041],[.098,.0495],[.084,.0525],[-.112,.0525]],.04,steel);
    for(const x of [-.0105,.0105])plate(.005,.0018,.17,x,.0528,-.02,edge);
    plate(.012,.006,.012,0,.044,.104,edge);
    profile([[-.172,.026],[-.108,.026],[-.108,.04],[-.12,.056],[-.172,.056]],.032,dark);
    profile([[-.172,.025],[-.334,.025],[-.336,.034],[-.326,.04],[-.18,.04],[-.172,.038]],.046,polymer);
    for(const x of [-.0226,.0226])for(const z of [-.2,-.235])plate(.0012,.005,.014,x,.033,z,dark);
    profile([[-.162,.026],[-.338,.026],[-.344,.012],[-.338,-.018],[-.31,-.025],[-.2,-.025],[-.17,-.021],[-.162,-.008]],.048,polymer);
    for(const x of [-.0236,.0236])for(const y of [-.01,.006])plate(.0012,.004,.14,x,y,-.262,dark);
    plate(.05,.072,.012,0,.0075,-.35,steel);
    tube(.0075,.04,0,.03,-.374,dark,root,12);
    profile([[-.39,.046],[-.42,.046],[-.42,.024],[-.412,-.008],[-.39,-.008]],.03,steel);
    tube(.0115,.43,0,.005,-.37,steel).name="barrel";
    tube(.003,.2,0,-.011,-.47,edge,root,8);
    profile([[-.528,.02],[-.572,.02],[-.572,-.01],[-.562,-.02],[-.538,-.02],[-.528,-.008]],.026,steel);
    profile([[-.538,.02],[-.562,.02],[-.558,.042],[-.542,.042]],.036,steel);
    plate(.012,.008,.02,0,-.023,-.55,steel);
    profile([[-.572,.0155],[-.598,.0155],[-.612,-.0055],[-.572,-.0055]],.021,dark);
    // Fixed stock with drop at the heel and a steel buttplate.
    profile([[.118,.026],[.2,.017],[.33,-.004],[.33,-.112],[.31,-.112],[.2,-.07],[.122,-.05]],.044,polymer).name="stock";
    plate(.048,.11,.008,0,-.058,.334,steel);
    plate(.046,.0016,.2,0,-.03,.225,dark);
    profile([[.067,-.046],[.112,-.047],[.144,-.147],[.119,-.16],[.081,-.15],[.055,-.08]],.042,polymer);
    // Charging handle on the carrier and the long selector lever, both on the right.
    plate(.012,.01,.014,.028,.024,-.09,edge);plate(.003,.008,.11,.0245,.018,.02,edge);
    plate(.002,.016,.07,.0232,.022,-.04,dark);
    for(const [y,z] of [[-.02,-.135],[-.02,-.12],[.0,-.135],[-.01,.1],[.012,.1],[-.03,.04],[-.03,.062]])fastener(-.0232,y,z,.0028);
    plate(.012,.016,.006,0,-.058,.017,edge);
    magazine.position.set(0,-.06,-.01);
    profile([[-.058,.024],[.012,.024],[.012,.0],[-.004,-.06],[-.03,-.12],[-.066,-.176],[-.076,-.19],[-.144,-.172],[-.138,-.158],[-.1,-.104],[-.074,-.046],[-.064,0]],.026,dark,magazine);
    for(const x of [-.0132,.0132])profile([[-.05,-.02],[-.018,-.02],[-.04,-.1],[-.07,-.15],[-.11,-.15],[-.08,-.1]],.0016,steel,magazine,x,.0004);
    profile([[-.076,-.186],[-.144,-.168],[-.148,-.176],[-.08,-.196]],.03,steel,magazine);
    triggerGuard(.028,-.069,.003);
  }
  // 13.11: sights are placed by their beveled outlines (a plate's bevel adds up to 3.2 mm
  // above its nominal top). The ADS ray grid reaches 0.024 rad off centre plus the kick pitch,
  // so the front post tip sits about 1.6 degrees under the sight line, the shooter's
  // centre hold, and nothing crosses the centred target.
  if(phantom){
    // Flip-up ghost-ring rear on the rail and a winged post front sight on the front rail section.
    plate(.058,.005,.02,0,.057,.06,dark,sights).name='sight base';
    for(const x of [-.0285,.0285])plate(.005,.0418,.008,x,.0831,.06,dark,sights);
    const ring=mesh(torusGeometry(.0285,.0025,8,28),dark,sights);ring.position.set(0,PHANTOM_SIGHT,.06);
    plate(.042,.005,.018,0,.057,-.37,dark,sights).name='sight base';
    plate(.0034,.0092,.004,0,.0668,-.37,dark,sights);
    for(const x of [-.017,.017])plate(.006,.0318,.01,x,.0781,-.37,dark,sights);
  }else if(!sheriff){
    // Rear tangent leaf (U notch between tall ears) on the sight block; front post between protective ears.
    plate(.0106,.0116,.006,0,.0638,-.135,dark,sights);
    for(const x of [-.0125,.0125])plate(.011,.028,.006,x,.072,-.135,dark,sights);
    plate(.024,.004,.008,0,.06,-.1225,edge,sights);
    plate(.0035,.012,.004,0,.052,-.55,dark,sights);
    for(const x of [-.0145,.0145])plate(.005,.035,.012,x,.0635,-.55,dark,sights);
    plate(.014,.002,.008,0,.0475,-.55,edge,sights);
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

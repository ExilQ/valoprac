import * as T from 'three';
import type {ArsenalId} from '../../config/arsenal';
import type {GunFinishId} from '../../config/gunFinishes';
import {gunMaterial} from './GunFinishMaterials';
import {tagGunPart} from './GunDetail';
import {SurfaceMaterialLibrary} from './SurfaceMaterials';
import {mergeStaticArchitecture} from './StaticGeometry';
import {createArms,SUPPORT_THUMB_LIE,type GripSpec,type HandAction} from './ViewmodelArms';
import type {WeaponVisual} from './WeaponView';
import {createMuzzleEffect,type MuzzleCaliber,type MuzzleEffectSpec} from './MuzzleEffects';
import {createGunInspectRig} from './GunInspectRig';
import {buildSidearm,type SidearmId} from './SidearmView';
import {buildLongGun,type LongId} from './LongGunView';

/**
 * First-person models for the arsenal (13.01). Every layout
 * is an original design assembled from generic firearm parts; weapons are told
 * apart by function: the action (slide, break-open, pump, bolt, belt feed),
 * the muzzle device, the handguard, the stock and the magazine. Nothing copies
 * any game's artwork.
 * Coordinates match WeaponView: metres, -z toward the muzzle, origin near the
 * trigger. Hand grips, the hip pose and the sight line are derived from the
 * same numbers, so the hands, the parts and aim-down-sights stay in agreement.
 */
type Sight='iron'|'ring'|'scope';
type Muzzle='crown'|'hider'|'brake'|'comp'|'choke';
interface LongLayout {
 type:'long';
 receiver:[front:number,back:number,top:number,bottom:number,width:number];
 foreEnd:[front:number,back:number,top:number,bottom:number,width:number];
 /** 13.07: z of the support hand's centre, where it is not the fore-end's middle. */
 support?:number;
 /** Muzzle end, radius there and bore height; `heat` is the length of a suppressor sleeve that heats. */
 barrel:{end:number;r:number;y?:number;heat?:number};
 muzzle:Muzzle;
 sight:Sight;
 /** Height the sights stand on over the receiver's top, and the sight line over that; by sight kind if left out. */
 base?:number;line?:number;
 pump?:boolean;
 grip:number;
}
interface PistolLayout {
 type:'pistol';
 action:'slide'|'machine'|'break';
 /** Slide (or barrel block) front and back, height and width. */
 slide:[front:number,back:number,height:number,width:number];
 suppressor?:number;comp?:boolean;ported?:boolean;hammer?:boolean;
 magazineDrop?:number;
 grip:number;
}
/** 13.11: real finishes (see gunFinishes): metal parts, the frame and furniture, small dark parts,
 * an optional grip panel (wood on a 1911) and the colour of sight dots and small markings. */
interface Palette {metal:GunFinishId;frame:GunFinishId;dark:GunFinishId;panel?:GunFinishId;accent:number;}
const LAYOUTS:Record<ArsenalId,{layout:LongLayout|PistolLayout;palette:Palette}>={
 // Sidearms: compact service pistol, sawn-off double, machine pistol, suppressed
 // long-slide, and a hammer-fired pistol with an integral compensator.
 classic:{layout:{type:'pistol',action:'slide',slide:[-.124,.096,.028,.0288],magazineDrop:.018,grip:.06},palette:{metal:'nitride',frame:'polymer',dark:'oxide',accent:0xe9e4d6}},
 shorty:{layout:{type:'pistol',action:'break',slide:[-.225,.076,.044,.05],hammer:true,magazineDrop:.018,grip:.06},palette:{metal:'blued',frame:'walnut',dark:'blued',accent:0xb99a62}},
 frenzy:{layout:{type:'pistol',action:'machine',slide:[-.12,.092,.028,.0284],ported:true,magazineDrop:.085,grip:.056},palette:{metal:'nitride',frame:'polymer',dark:'oxide',accent:0xe9e4d6}},
 ghost:{layout:{type:'pistol',action:'slide',slide:[-.132,.096,.0305,.0292],suppressor:.15,magazineDrop:.018,grip:.06},palette:{metal:'nitride',frame:'polymerFde',dark:'oxide',accent:0xe9e4d6}},
 bandit:{layout:{type:'pistol',action:'slide',slide:[-.122,.1,.0285,.028],comp:true,hammer:true,magazineDrop:.018,grip:.062},
   palette:{metal:'stainless',frame:'blued',dark:'oxide',panel:'walnut',accent:0xd9c79a}},
 // Submachine guns: compact polymer 9 mm; integrally suppressed 9 mm.
 stinger:{layout:{type:'long',receiver:[-.12,.1,.038,-.036,.05],foreEnd:[-.26,-.12,.024,-.022,.042],support:-.17,barrel:{end:-.32,r:.0095},
   muzzle:'hider',sight:'iron',grip:.05},palette:{metal:'parkerized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
 spectre:{layout:{type:'long',receiver:[-.13,.11,.04,-.04,.052],foreEnd:[-.24,-.13,.026,-.026,.046],barrel:{end:-.26,r:.0192,heat:.2},
   muzzle:'crown',sight:'ring',grip:.05},palette:{metal:'parkerized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
 // Shotguns: pump-action with a tube magazine; drum-fed automatic.
 bucky:{layout:{type:'long',receiver:[-.1,.12,.036,-.036,.043],foreEnd:[-.37,-.18,.004,-.048,.05],pump:true,base:0,line:.013,barrel:{end:-.6,r:.0125},
   muzzle:'choke',sight:'iron',grip:.06},palette:{metal:'blued',frame:'walnut',dark:'oxide',accent:0xe9e4d6}},
 judge:{layout:{type:'long',receiver:[-.14,.12,.046,-.05,.054],foreEnd:[-.3,-.14,.032,-.03,.054],barrel:{end:-.44,r:.015},
   muzzle:'brake',sight:'iron',grip:.06},palette:{metal:'parkerized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
 // Rifles: burst carbine, marksman rifle, battle rifle.
 bulldog:{layout:{type:'long',receiver:[-.15,.12,.042,-.046,.046],foreEnd:[-.33,-.15,.03,-.028,.05],barrel:{end:-.5,r:.0095},
   muzzle:'hider',sight:'iron',grip:.07},palette:{metal:'cerakoteFde',frame:'polymerFde',dark:'anodized',accent:0xe2dccb}},
 guardian:{layout:{type:'long',receiver:[-.16,.13,.04,-.044,.048],foreEnd:[-.42,-.16,.028,-.026,.046],barrel:{end:-.66,r:.0102},
   muzzle:'brake',sight:'iron',grip:.07},palette:{metal:'anodized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
 warden:{layout:{type:'long',receiver:[-.16,.12,.044,-.048,.048],foreEnd:[-.38,-.16,.03,-.03,.048],base:.007,line:.0335,barrel:{end:-.58,r:.0095},
   muzzle:'comp',sight:'ring',grip:.07},palette:{metal:'blued',frame:'birch',dark:'oxide',accent:0xc9a564}},
 // Sniper rifles: bolt action; break-open double rifle.
 marshal:{layout:{type:'long',receiver:[-.14,.12,.032,-.036,.046],foreEnd:[-.4,-.14,.02,-.03,.044],base:0,line:.034,barrel:{end:-.74,r:.0096},
   muzzle:'brake',sight:'scope',grip:.07},palette:{metal:'parkerized',frame:'polymerOdg',dark:'oxide',accent:0xd9d4c4}},
 outlaw:{layout:{type:'long',receiver:[-.15,.13,.036,-.036,.056],foreEnd:[-.42,-.15,.026,-.034,.056],base:.004,line:.0335,barrel:{end:-.78,r:.0114,y:.01},
   muzzle:'crown',sight:'scope',grip:.07},palette:{metal:'caseHardened',frame:'walnut',dark:'blued',accent:0xd6b46a}},
 // Heavy weapons: drum-fed light machine gun; belt-fed machine gun.
 ares:{layout:{type:'long',receiver:[-.18,.14,.05,-.05,.056],foreEnd:[-.4,-.18,.034,-.034,.055],base:.009,line:.034,barrel:{end:-.62,r:.0112},
   muzzle:'hider',sight:'ring',grip:.08},palette:{metal:'parkerized',frame:'birch',dark:'oxide',accent:0xd9d4c4}},
 odin:{layout:{type:'long',receiver:[-.2,.15,.056,-.058,.056],foreEnd:[-.44,-.2,.04,-.036,.064],base:.0165,line:.0325,barrel:{end:-.7,r:.0132},
   muzzle:'brake',sight:'ring',grip:.09},palette:{metal:'parkerized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
};

/** 13.11: which flash each arsenal gun makes: its device, its cartridge class and the part that heats. */
const SHOTGUNS=new Set<ArsenalId>(['shorty','bucky','judge']);
function arsenalMuzzleSpec(id:ArsenalId,layout:LongLayout|PistolLayout):MuzzleEffectSpec{
 const caliber:MuzzleCaliber=SHOTGUNS.has(id)?'shotgun':layout.type==='pistol'?'pistol':id==='outlaw'?'magnum':'rifle';
 if(layout.type==='pistol'){
  if(layout.action==='break')return {device:'crown',caliber,hotRadius:.015,hotLength:.05};
  if(layout.suppressor)return {device:'suppressor',caliber,hotRadius:.0165,hotLength:layout.suppressor};
  return {device:layout.comp?'comp':'crown',caliber,hotRadius:.0075,hotLength:.02};
 }
 if(layout.barrel.heat)return {device:'suppressor',caliber,hotRadius:layout.barrel.r,hotLength:layout.barrel.heat};
 const r=layout.barrel.r;
 return {device:layout.muzzle,caliber,hotRadius:r*(layout.muzzle==='brake'?1.6:1.5),hotLength:layout.muzzle==='crown'?.06:.05};
}
const RAIL_HEIGHT=.009;
/** 13.13: slide top of every pistol. It sat 16 mm higher, which made the frame under the slide twice a real one's depth. */
const PISTOL_TOP=.04;
/** Height a long gun's sights stand on: its rail, or the bare receiver where `base` says so. */
const longBase=(l:LongLayout)=>l.receiver[2]+(l.base??RAIL_HEIGHT);
/** Height of the sight line above the bore origin (metres, weapon space). */
export function arsenalSightLine(id:ArsenalId){
 const l=LAYOUTS[id].layout;
 if(l.type==='pistol')return l.slide[2]>.04?PISTOL_TOP+.012:PISTOL_TOP+.007;
 return longBase(l)+(l.line??(l.sight==='ring'?.034:.02));
}
/** Aim-down-sights pose: the sight line sits on the camera axis. */
export const arsenalAds=(id:ArsenalId)=>({x:0,y:-arsenalSightLine(id),z:-.8});

export const isScopedArsenal=(id:ArsenalId)=>LAYOUTS[id].layout.type==='long'&&(LAYOUTS[id].layout as LongLayout).sight==='scope';

/** Hip framing by weapon type (see viewmodel.ts VIEWMODEL_HIP for the originals). */
export function arsenalHip(id:ArsenalId){
 const l=LAYOUTS[id].layout;
 // 13.06: framed like the Sheriff (see VIEWMODEL_HIP): both gloves on screen.
 if(l.type==='pistol')return {x:.1,y:-.075,z:-.64,yaw:.07,roll:.08};
 const heavy=id==='ares'||id==='odin'||id==='marshal'||id==='outlaw';
 return heavy?{x:.2,y:-.13,z:-.68,yaw:.09,roll:.1}:{x:.19,y:-.122,z:-.58,yaw:.1,roll:.1};
}

/** Hand placement derived from the layout (same conventions as ViewmodelArms GRIPS). */
/** 13.06: the firing hand sits lower on the grip (metres) where its web met the receiver's corner and the stock. */
const FIRING_HAND_DROP:Partial<Record<ArsenalId,number>>={odin:.008,judge:.008};
/** 13.06: the trigger pad sits at least this far (metres) below the receiver's underside, so on the
 * deepest receiver the fingertip rests on the blade instead of riding up into the receiver. */
const TRIGGER_BELOW_RECEIVER=.016;
/** 13.29: the long guns' grips are oval; see GripSpec.pad. */
const GRIP_PAD=.0006;
export function arsenalGrips(id:ArsenalId):[GripSpec,GripSpec]{
 const l=LAYOUTS[id].layout;
 if(l.type==='pistol'){const g=l.grip;
  return [
   {center:[0,-.1,g+.022],axis:[0,-.982,.19],side:[.7,.12,.7],toward:[0,0,-1],radius:.03,wrap:[58,228],wrist:[.04,-.155,g+.09],elbow:[.08,-.38,g+.36],trigger:[.009,-.034,g-.056],thumb:{along:-.052,
     turn:[-35,-150]}},
   {center:[0,-.118,g+.014],axis:[0,-.982,.19],side:[-.82,0,-.4],toward:[.3,0,-1],radius:.05,wrap:[40,175],wrist:[-.05,-.168,g+.052],elbow:[-.24,-.36,g+.34],thumb:{along:-.058,turn:[-60,-118]}},
  ];
 }
 const g=l.grip,[front,back,top,bottom]=l.foreEnd,mid=(front+back)/2,midY=(top+bottom)/2,half=(top-bottom)/2;
 const supportZ=l.support??(l.pump?mid+.02:mid);
 return [
  {center:[0,-.1,g+.034],axis:[0,-.963,.268],side:[.72,.18,.67],toward:[0,0,-1],radius:.027,pad:GRIP_PAD,drop:FIRING_HAND_DROP[id],wrap:[58,232],wrist:[.044,-.15,g+.102],elbow:[.11,-.36,g+.35],
   trigger:[.009,Math.min(-.066,l.receiver[3]-TRIGGER_BELOW_RECEIVER),g-.046],thumb:{along:-.05,
    turn:[-35,-150]}},
  {center:[0,midY,supportZ],axis:[0,0,1],side:[-.36,-.93,0],toward:[1,0,0],radius:half+.008,wrap:[52,205],wrist:[-.03,bottom-.045,supportZ+.072],elbow:[-.34,-.3,supportZ+.4],thumb:{along:-.03,
    turn:[-28,-118],lie:{...SUPPORT_THUMB_LIE,front:front-supportZ}}},
 ];
}

export function createArsenalView(id:ArsenalId,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,material:(m:T.Material)=>T.Material,surfaceLibrary?:SurfaceMaterialLibrary):WeaponVisual{
 const surfaces=surfaceLibrary??new SurfaceMaterialLibrary();
 const {layout,palette}=LAYOUTS[id];
 const root=new T.Group(),sights=new T.Group(),magazine=new T.Group(),cylinder=new T.Group(),hammer=new T.Group();
 root.name=`VALOPRAC ${id} original viewmodel`;sights.name='sights';magazine.name='magazine';
 // Moving action (slide, pump, bolt handle or charging handle) worked on draw and cycling.
 const action=new T.Group();action.name='action';root.add(sights,magazine,cylinder,hammer,action);
 let travel:[number,number,number]=[0,0,0];
 // The hand that works the action, when one does (pump slide, bolt knob).
 let handAction:HandAction|undefined;
 const finish=(id:GunFinishId)=>material(gunMaterial(surfaces,id)) as T.MeshStandardMaterial;
 // 13.11: every part takes a real finish (bluing, phosphate, anodizing, polymer, oiled wood) with worn edges.
 const metal=finish(palette.metal),edge=finish('bright'),dark=finish(palette.dark),polymer=finish(palette.frame),rubber=finish('rubber'),panel=finish(palette.panel??'rubber'),brass=finish('brass');
 const pinMat=finish('oxide');
 // Coated optics: a deep tint with a sharp reflection.
 const glass=material(surfaces.material('glass',{tint:0x1a2b3a,roughness:.04,metalness:.3})) as T.MeshStandardMaterial;
 const accent=material(surfaces.material('painted-metal',{tint:palette.accent,roughness:.5,metalness:.1})) as T.MeshStandardMaterial;accent.emissive.set(0x000000);
 const wood=(f:GunFinishId|undefined)=>f==='walnut'||f==='birch';
 // On wood furniture the grip and cheek panels are a darker checkered inlay of the same wood, not black plates.
 const inlay=wood(palette.frame)?material(gunMaterial(surfaces,palette.frame,palette.frame==='walnut'?0x3a2214:0x4a2412)) as T.MeshStandardMaterial:dark;
 let muzzleZ=-.4,muzzleY=.03,muzzleX=0;
 if(layout.type==='pistol'){
  // 13.25: the sidearms have their own builder (SidearmView).
  const [front,back,height,width]=layout.slide;
  const built=buildSidearm(id as SidearmId,{front,back,top:PISTOL_TOP,height,width,grip:layout.grip,drop:layout.magazineDrop??0,suppressor:layout.suppressor},
   {metal,frame:polymer,dark,bright:edge,rubber,panel,brass,pin:pinMat,accent},{root,action,magazine,sights},geometry);
  [muzzleX,muzzleY,muzzleZ]=built.muzzle;travel=built.travel;
 }else{
  // 13.29: the long guns have their own builder (LongGunView).
  const built=buildLongGun(id as LongId,{receiver:layout.receiver,foreEnd:layout.foreEnd,end:layout.barrel.end,r:layout.barrel.r,bore:layout.barrel.y??.008,
   grip:layout.grip,base:longBase(layout),line:arsenalSightLine(id)},{metal,frame:polymer,dark,bright:edge,rubber,panel:inlay,brass,pin:pinMat,accent,glass},{root,action,magazine,sights},
    geometry);
  [muzzleX,muzzleY,muzzleZ]=built.muzzle;travel=built.travel;handAction=built.hand;
 }
 const arms=createArms(root,'rifleA',geometry,material,surfaces,arsenalGrips(id),handAction,layout.type==='pistol');
 // 13.11: flash, smoke and heat glow shaped by the real muzzle device (see MuzzleEffects).
 const effectSpec=arsenalMuzzleSpec(id,layout),effect=createMuzzleEffect(effectSpec,geometry,material),muzzle=effect.mesh;
 root.add(muzzle);muzzle.position.set(muzzleX,muzzleY,muzzleZ);
 // Batch static detail per material (keeps draw calls in the WeaponView budget).
 for(const parent of [root,sights,magazine,action]){
  const groups=new Map<T.MeshStandardMaterial,T.Mesh[]>();
  for(const child of parent.children){if(!(child instanceof T.Mesh)||child instanceof T.SkinnedMesh||child.name||!(child.material instanceof T.MeshStandardMaterial))continue;
    const list=groups.get(child.material)??[];list.push(child);groups.set(child.material,list);}
  for(const [surface,list] of groups){if(list.length<2)continue;const merged=mergeStaticArchitecture(list,'local');if(!merged)continue;const batch=new T.Mesh(geometry(merged),surface);
    batch.name='batched static detail';tagGunPart(batch);parent.add(batch);for(const part of list){parent.remove(part);part.geometry.dispose();}}
 }
 const rig=createGunInspectRig(root,arms);
 return {root,sights,magazine,cylinder,hammer,muzzle,muzzleEffect:effect,accent,animate(time,speed,reload,kick,ads){arms.animate(time,speed,reload,kick,ads);},animateTrigger:arms.animateTrigger,
  inspect:rig.apply,
  animateAction(amount){const a=Math.max(0,Math.min(1,amount));
  arms.animateAction(a);
   action.position.set(travel[0]*a,travel[1]*a,travel[2]*a);},dispose(){arms.dispose();if(!surfaceLibrary)surfaces.dispose();}};
}

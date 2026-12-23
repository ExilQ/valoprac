import * as T from 'three';
import type {ArsenalId} from '../../config/arsenal';
import {VISUAL_MATERIALS,type VisualMaterialId} from '../../config/materials';
import type {GunFinishId} from '../../config/gunFinishes';
import {gunMaterial,partGeometry} from './GunFinishMaterials';
import {bevelSegments,boxGeometry,curveSegments,cylinderGeometry,filletOutline,filletRadius,isHdDetail,sphereGeometry,tagGunPart,torusGeometry,tubeGeometry} from './GunDetail';
import {SurfaceMaterialLibrary,writeWorldScaleUV} from './SurfaceMaterials';
import {mergeStaticArchitecture} from './StaticGeometry';
import {createArms,SUPPORT_THUMB_LIE,type GripSpec,type HandAction} from './ViewmodelArms';
import type {WeaponVisual} from './WeaponView';
import {createMuzzleEffect,type MuzzleCaliber,type MuzzleEffectSpec} from './MuzzleEffects';
import {createGunInspectRig} from './GunInspectRig';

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
type Mag='box'|'curved'|'drum'|'belt'|'tube'|'none';
type Muzzle='crown'|'hider'|'brake'|'comp'|'choke';
type Handguard='slotted'|'ribbed'|'tube'|'wood'|'shield'|'pump';
interface LongLayout {
 type:'long';
 receiver:[front:number,back:number,top:number,bottom:number,width:number];
 foreEnd:[front:number,back:number,top:number,bottom:number,width:number];
 handguard:Handguard;
 /** 13.07: z of the support hand's centre, where it is not the fore-end's middle. */
 support?:number;
 barrel:{end:number;r:number;double?:boolean;fluted?:boolean;y?:number};
 shroud?:{from:number;to:number;r:number;vented?:boolean};
 muzzle:Muzzle;
 stock:'solid'|'skeleton'|'wire'|'thumbhole';
 magazine:{kind:Mag;length:number;width:number;z?:number;depth?:number};
 sight:Sight;frontSight?:number;
 action:'gas'|'blowback'|'pump'|'bolt'|'break'|'belt';
 bipod?:boolean;carry?:boolean;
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
 classic:{layout:{type:'pistol',action:'slide',slide:[-.13,.078,.036,.026],magazineDrop:.018,grip:.06},palette:{metal:'nitride',frame:'polymer',dark:'oxide',accent:0xe9e4d6}},
 shorty:{layout:{type:'pistol',action:'break',slide:[-.22,.076,.044,.05],hammer:true,magazineDrop:.018,grip:.06},palette:{metal:'blued',frame:'walnut',dark:'blued',accent:0xb99a62}},
 frenzy:{layout:{type:'pistol',action:'machine',slide:[-.12,.072,.034,.026],ported:true,magazineDrop:.085,grip:.056},palette:{metal:'nitride',frame:'polymer',dark:'oxide',accent:0xe9e4d6}},
 ghost:{layout:{type:'pistol',action:'slide',slide:[-.145,.078,.034,.025],suppressor:.14,magazineDrop:.018,grip:.06},palette:{metal:'nitride',frame:'polymer',dark:'oxide',accent:0xe9e4d6}},
 bandit:{layout:{type:'pistol',action:'slide',slide:[-.16,.082,.038,.028],comp:true,hammer:true,magazineDrop:.018,grip:.062},
   palette:{metal:'stainless',frame:'stainless',dark:'oxide',panel:'walnut',accent:0xd9c79a}},
 // Submachine guns.
 stinger:{layout:{type:'long',receiver:[-.12,.1,.038,-.036,.05],foreEnd:[-.26,-.12,.024,-.022,.042],handguard:'slotted',support:-.17,
   barrel:{end:-.32,r:.01},muzzle:'hider',stock:'wire',magazine:{kind:'box',
   length:.14,width:.024,depth:.036},sight:'iron',action:'blowback',grip:.05},palette:{metal:'parkerized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
 spectre:{layout:{type:'long',receiver:[-.13,.11,.04,-.04,.052],foreEnd:[-.24,-.13,.026,-.026,.046],handguard:'tube',barrel:{end:-.26,r:.011},shroud:{from:-.24,to:-.44,r:.024},muzzle:'crown',
   stock:'skeleton',magazine:{kind:'curved',length:.15,width:.026,depth:.038},sight:'ring',action:'blowback',grip:.05},palette:{metal:'parkerized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
 // Shotguns: pump-action with a tube magazine; drum-fed automatic.
 bucky:{layout:{type:'long',receiver:[-.1,.12,.036,-.036,.05],foreEnd:[-.37,-.18,-.006,-.056,.052],handguard:'pump',barrel:{end:-.6,r:.016},muzzle:'choke',stock:'solid',magazine:{kind:'tube',
   length:.012,width:.012},sight:'iron',frontSight:-.57,action:'pump',grip:.06},palette:{metal:'blued',frame:'walnut',dark:'oxide',accent:0xc9a564}},
 judge:{layout:{type:'long',receiver:[-.14,.12,.046,-.05,.064],foreEnd:[-.3,-.14,.032,-.03,.056],handguard:'shield',barrel:{end:-.44,r:.017},shroud:{from:-.3,to:-.44,r:.028,vented:true},
   muzzle:'brake',stock:'thumbhole',magazine:{kind:'drum',length:.09,width:.05},sight:'iron',action:'gas',grip:.06},palette:{metal:'parkerized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
 // Rifles: burst carbine, marksman rifle, battle rifle.
 bulldog:{layout:{type:'long',receiver:[-.15,.12,.042,-.046,.058],foreEnd:[-.33,-.15,.03,-.028,.05],handguard:'ribbed',barrel:{end:-.5,r:.012},muzzle:'hider',stock:'solid',magazine:{kind:'box',
   length:.15,width:.034},sight:'iron',action:'gas',grip:.07},palette:{metal:'cerakoteFde',frame:'polymerFde',dark:'anodized',accent:0xe2dccb}},
 guardian:{layout:{type:'long',receiver:[-.16,.13,.04,-.044,.056],foreEnd:[-.42,-.16,.028,-.026,.046],handguard:'slotted',barrel:{end:-.66,r:.011,fluted:true},muzzle:'brake',stock:'skeleton',
   magazine:{kind:'box',length:.1,width:.032},sight:'iron',action:'gas',grip:.07},palette:{metal:'anodized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
 warden:{layout:{type:'long',receiver:[-.16,.12,.044,-.048,.06],foreEnd:[-.38,-.16,.03,-.03,.052],handguard:'wood',barrel:{end:-.58,r:.012},muzzle:'comp',stock:'solid',magazine:{kind:'curved',
   length:.12,width:.034},sight:'ring',action:'gas',grip:.07},palette:{metal:'blued',frame:'birch',dark:'oxide',accent:0xc9a564}},
 // Sniper rifles: bolt action; break-open double rifle.
 marshal:{layout:{type:'long',receiver:[-.14,.12,.032,-.034,.046],foreEnd:[-.4,-.14,.02,-.03,.044],handguard:'wood',barrel:{end:-.74,r:.01,fluted:true},muzzle:'brake',stock:'thumbhole',
   magazine:{kind:'none',length:0,width:0},sight:'scope',action:'bolt',grip:.07},palette:{metal:'parkerized',frame:'polymerOdg',dark:'oxide',accent:0xd9d4c4}},
 outlaw:{layout:{type:'long',receiver:[-.15,.13,.045,-.045,.062],foreEnd:[-.42,-.15,.026,-.034,.058],handguard:'wood',barrel:{end:-.78,r:.013,double:true},muzzle:'crown',stock:'solid',
   magazine:{kind:'none',length:0,width:0},sight:'scope',action:'break',grip:.07},palette:{metal:'caseHardened',frame:'walnut',dark:'blued',accent:0xd6b46a}},
 // Heavy weapons: drum-fed light machine gun; belt-fed machine gun.
 ares:{layout:{type:'long',receiver:[-.18,.14,.05,-.05,.068],foreEnd:[-.4,-.18,.034,-.034,.06],handguard:'shield',barrel:{end:-.62,r:.014},shroud:{from:-.4,to:-.56,r:.026,vented:true},muzzle:'hider',
   stock:'solid',magazine:{kind:'drum',length:.1,width:.06},sight:'ring',action:'gas',bipod:true,grip:.08},palette:{metal:'parkerized',frame:'birch',dark:'oxide',accent:0xd9d4c4}},
 odin:{layout:{type:'long',receiver:[-.2,.15,.056,-.058,.076],foreEnd:[-.44,-.2,.04,-.036,.066],handguard:'shield',barrel:{end:-.7,r:.016},shroud:{from:-.44,to:-.62,r:.03,vented:true},muzzle:'brake',
   stock:'solid',magazine:{kind:'belt',length:.12,width:.07},sight:'ring',action:'belt',carry:true,bipod:true,grip:.09},palette:{metal:'parkerized',frame:'polymer',dark:'oxide',accent:0xd9d4c4}},
};

/** 13.11: which flash each arsenal gun makes: its device, its cartridge class and the part that heats. */
const SHOTGUNS=new Set<ArsenalId>(['shorty','bucky','judge']);
const SUPPRESSED_LONG=new Set<ArsenalId>(['spectre']);
function arsenalMuzzleSpec(id:ArsenalId,layout:LongLayout|PistolLayout):MuzzleEffectSpec{
 const caliber:MuzzleCaliber=SHOTGUNS.has(id)?'shotgun':layout.type==='pistol'?'pistol':id==='outlaw'?'magnum':'rifle';
 if(layout.type==='pistol'){
  if(layout.action==='break')return {device:'crown',caliber,hotRadius:.015,hotLength:.05};
  if(layout.suppressor)return {device:'suppressor',caliber,hotRadius:.0165,hotLength:layout.suppressor};
  return {device:layout.comp?'comp':'crown',caliber,hotRadius:.0075,hotLength:.02};
 }
 if(SUPPRESSED_LONG.has(id)&&layout.shroud)return {device:'suppressor',caliber,hotRadius:layout.shroud.r,hotLength:layout.shroud.from-layout.shroud.to};
 const r=layout.barrel.r;
 return {device:layout.muzzle,caliber,hotRadius:r*(layout.muzzle==='brake'?1.6:1.5),hotLength:layout.muzzle==='crown'?.06:.05};
}
const RAIL_HEIGHT=.009;
/** 13.13: slide top of every pistol. It sat 16 mm higher, which made the frame under the slide twice a real one's depth. */
const PISTOL_TOP=.04;
const longTop=(l:LongLayout)=>l.receiver[2]+(l.action==='belt'?.008:0);
/** Height of the sight line above the bore origin (metres, weapon space). */
export function arsenalSightLine(id:ArsenalId){
 const l=LAYOUTS[id].layout;
 if(l.type==='pistol')return l.slide[2]>.04?PISTOL_TOP+.012:PISTOL_TOP+.007;
 const rail=longTop(l)+RAIL_HEIGHT;
 return rail+(l.sight==='iron'?.02:l.sight==='ring'?.036:.034);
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
/** Folded bipod leg radius and how far ahead of the fore-end its feet reach (metres). */
const BIPOD_LEG_R=.0042,BIPOD_REACH=.11;
/** Half length of the support palm along the fore-end plus a gap, and the shortest slotted strip drawn. */
const SUPPORT_PALM_REACH=.05,SLOTTED_STRIP_MIN=.02;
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
 const supportZ=l.support??(l.action==='pump'?mid+.02:mid);
 return [
  {center:[0,-.1,g+.034],axis:[0,-.963,.268],side:[.72,.18,.67],toward:[0,0,-1],radius:.027,drop:FIRING_HAND_DROP[id],wrap:[58,232],wrist:[.044,-.15,g+.102],elbow:[.11,-.36,g+.35],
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
 const mesh=(g:T.BufferGeometry,m:T.Material,parent:T.Group=root)=>{const family=m.userData.visualMaterialId as VisualMaterialId|undefined;if(family)writeWorldScaleUV(g,
   m.userData.surfaceMetersPerTile??VISUAL_MATERIALS[family].metersPerTile);
  const o=tagGunPart(new T.Mesh(geometry(partGeometry(g)),m));o.castShadow=false;o.receiveShadow=false;parent.add(o);return o;};
 /** Side outline (z,y) extruded across the width, with a small edge bevel. */
 const profile=(points:[number,number][],width:number,m:T.Material,parent:T.Group=root,offset=0,holes:[number,number][][]=[])=>{
  const s=new T.Shape();filletOutline(points,filletRadius(m)).forEach(([z,y],i)=>i?s.lineTo(-z,y):s.moveTo(-z,y));s.closePath();
  // 13.13: openings (trigger guard, skeleton and thumbhole stocks) cut through the same part, so nothing floats.
  for(const h of holes){const p=new T.Path();filletOutline(h,filletRadius(m)).forEach(([z,y],i)=>i?p.lineTo(-z,y):p.moveTo(-z,y));p.closePath();s.holes.push(p);}
  const b=Math.min(.002,width*.18),g=new T.ExtrudeGeometry(s,{depth:width-b*2,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:bevelSegments(1),curveSegments:curveSegments(2),steps:1});
  g.translate(0,0,-(width-b*2)/2);g.rotateY(Math.PI/2);const o=mesh(g,m,parent);o.position.x=offset;return o;
 };
 /** Cross-section (x,y) extruded along the bore between two z planes. */
 const prism=(section:[number,number][],front:number,back:number,m:T.Material,parent:T.Group=root,x=0)=>{
  // 13.12: in HD the section's corners are filleted and the ends get a small rounded bevel inside the same length.
  const hd=isHdDetail(),thin=Math.min(Math.max(...section.map(p=>p[0]))-Math.min(...section.map(p=>p[0])),Math.max(...section.map(p=>p[1]))-Math.min(...section.map(p=>p[1])));
  const e=hd?Math.min(.0005,Math.abs(back-front)*.2,thin*.2):0;
  const s=new T.Shape();filletOutline(section,filletRadius(m)*.6).forEach(([sx,sy],i)=>i?s.lineTo(sx,sy):s.moveTo(sx,sy));s.closePath();
  const g=new T.ExtrudeGeometry(s,{depth:Math.abs(back-front)-e*2,bevelEnabled:hd,bevelSize:e,bevelOffset:-e,bevelThickness:e,bevelSegments:bevelSegments(1),curveSegments:curveSegments(2),steps:1});
  g.translate(0,0,Math.min(front,back)+e);const o=mesh(g,m,parent);o.position.x=x;return o;
 };
 /** Chamfered block: top edges cut by `c`, bottom edges by half of it. */
 const block=(w:number,bottom:number,top:number,front:number,back:number,m:T.Material,parent:T.Group=root,c=.005,x=0)=>{
  const k=Math.min(c,w*.4,(top-bottom)*.4),kb=k*.5;
  return prism([[-w/2,bottom+kb],[-w/2+kb,bottom],[w/2-kb,bottom],[w/2,bottom+kb],[w/2,top-k],[w/2-k,top],[-w/2+k,top],[-w/2,top-k]],front,back,m,parent,x);
 };
 const box=(w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material,parent:T.Group=root)=>{const o=mesh(boxGeometry(w,h,d),m,parent);o.position.set(x,y,z);return o;};
 /** Round part along the bore; `rBack` may differ from `rFront` for bells and cones. */
 const tube=(r:number,from:number,to:number,y:number,m:T.Material,parent:T.Group=root,x=0,n=16,rFront=r)=>{const back=Math.max(from,to),front=Math.min(from,to);const o=mesh(cylinderGeometry(r,
   rFront,back-front,n,1),m,parent);o.rotation.x=Math.PI/2;o.position.set(x,y,(from+to)/2);return o;};
 const ring=(r:number,thick:number,x:number,y:number,z:number,m:T.Material,parent:T.Group=root)=>{const o=mesh(torusGeometry(r,thick,6,20),m,parent);o.position.set(x,y,z);return o;};
 /** 13.11: a pin, screw or rivet head across the gun (along x). */
 const pin=(r:number,len:number,x:number,y:number,z:number,m:T.Material=pinMat,parent:T.Group=root)=>{const o=mesh(cylinderGeometry(r,r,len,10,1),m,parent);o.rotation.z=Math.PI/2;
   o.position.set(x,y,z);return o;};
 const wood=(f:GunFinishId|undefined)=>f==='walnut'||f==='birch';
 // On wood furniture the grip and cheek panels are a darker checkered inlay of the same wood, not black plates.
 const inlay=wood(palette.frame)?material(gunMaterial(surfaces,palette.frame,palette.frame==='walnut'?0x3a2214:0x4a2412)) as T.MeshStandardMaterial:dark;
 const trigger=(z:number,y:number)=>{profile([[z+.002,y+.019],[z-.004,y+.003],[z-.001,y-.008],[z-.009,y-.005],[z-.012,y+.005],[z-.009,y+.021]],.008,
   dark).name='curved trigger';};
 const guard=(z:number,y:number)=>{const c=new T.CatmullRomCurve3([new T.Vector3(0,y+.017,z+.027),new T.Vector3(0,y-.016,z+.015),new T.Vector3(0,y-.021,z-.029),new T.Vector3(0,y+.009,z-.042)]);
   mesh(tubeGeometry(c,10,.0032,6,false),metal);trigger(z,y);};
 /** Muzzle device on the bore at (y, z); returns the new muzzle z. */
 const device=(kind:Muzzle,r:number,y:number,z:number,x=0)=>{
  if(kind==='crown'){tube(r*1.22,z,z-.01,y,edge,root,x,14);return z-.01;}
  if(kind==='choke'){tube(r*1.12,z,z-.032,y,dark,root,x,16);tube(r*1.2,z-.026,z-.034,y,edge,root,x,16);return z-.034;}
  // 13.13: a full-length birdcage (about 60 mm, like a real one) and a longer brake; both read as short stubs before.
  if(kind==='hider'){tube(r*1.45,z,z-.06,y,dark,root,x,12);for(const s of [-1,1])box(.0022,r*1.2,.036,x+s*r*1.42,y,z-.034,edge);box(r*1.2,.0022,.036,x,y+r*1.42,z-.034,edge);
    tube(r*1.5,z-.056,z-.062,y,edge,root,x,12);return z-.062;}
  if(kind==='comp'){tube(r*1.55,z,z-.044,y,metal,root,x,14);for(let i=0;i<3;i++)box(r*1.4,.004,.006,x,y+r*1.5,z-.01-i*.011,dark);return z-.044;}
  // Brake: flat-sided block with two side ports and a front baffle.
  block(r*3.2,y-r*1.25,y+r*1.25,z-.062,z,metal,root,.003,x);for(const p of [.016,.034,.05])box(r*3.4,r*1.5,.008,x,y,z-p,dark);box(r*3.3,r*2.6,.003,x,y,z-.06,edge);return z-.062;
 };
 let muzzleZ=-.4,muzzleY=.03,muzzleX=0;
 if(layout.type==='pistol'){
  const [front,back,height,width]=layout.slide,g=layout.grip,top=PISTOL_TOP,bottom=top-height,drop=layout.magazineDrop??0;
  if(layout.action==='break'){
   // Sawn-off double: two barrels over a short fore-end, a steel action body,
   // a top lever, twin hammers and a bird's-head grip.
   const by=top-.022;
   for(const x of [-.0125,.0125]){tube(.0125,.022,front,by,metal,root,x,18).name='barrel';tube(.0136,front+.012,front,by,edge,root,x,18);ring(.0105,.0018,x,by,front-.0005,dark);}
   block(.008,by+.008,by+.016,front+.004,.022,dark,root,.002);
   box(.004,.012,.24,0,by-.011,(front+.022)/2,dark);
   profile([[front+.1,by-.008],[.024,by-.008],[.024,by-.03],[front+.12,by-.026]],.044,polymer);
   for(const x of [-.023,.023])box(.002,.004,.08,x,by-.019,front+.15,dark);
   block(width,-.012,top,.018,back,metal,root,.008).name='receiver';
   for(const x of [-width/2-.0005,width/2+.0005]){box(.002,.003,.044,x,top-.026,(.018+back)/2,accent);box(.002,.003,.03,x,top-.052,(.018+back)/2+.006,dark);}
   block(.02,-.016,.006,g-.1,.022,dark,root,.003);
   tube(.007,.016,.024,by-.022,edge,root,0,10).rotation.set(0,0,Math.PI/2);
   box(.01,.005,.03,0,top+.002,back-.012,accent);
   if(layout.hammer)for(const x of [-.012,.012])profile([[back-.006,top-.012],[back+.006,top-.004],[back+.012,top+.006],[back+.005,top+.008],[back-.004,top-.002]],.006,dark,root,x);
   muzzleZ=front;muzzleY=by;muzzleX=.0125;
  }else{
   // Slide with chamfered top, cocking serrations, ejection port and sights.
   block(width,bottom,top,front,back,metal,action,.006).name='receiver';travel=[0,0,.024];
   for(let i=0;i<6;i++)box(width+.0016,height*.52,.0022,0,bottom+height*.48,back-.008-i*.0055,dark,action);
   for(let i=0;i<4;i++)box(width+.0016,height*.4,.0022,0,bottom+height*.52,front+.012+i*.0055,dark,action);
   box(.012,.0016,.032,.0035,top-.0004,back-.082,dark,action);box(.008,.0016,.026,.0035,top+.0002,back-.082,edge);
   tube(.0066,front,front-.004,top-.016,edge,root,0,12);
   if(layout.ported)for(let i=0;i<3;i++)box(.009,.0016,.012,0,top-.0002,front+.02+i*.019,dark,action);
   // Frame: dust cover with an accessory rail, then the grip and trigger guard.
   // 13.13: one polymer frame runs from the dust cover through a moulded trigger guard into the grip,
   // so the grip, guard and frame meet without seams; the dust cover is 18 mm deep like a real frame.
   const dust=bottom-.018;
   profile([[front+.006,bottom+.001],[back+.001,bottom+.001],[g+.036,bottom+.002],[g+.044,bottom-.006],[g+.046,-.026],[g+.056,-.112],[g+.002,-.118],
     [g-.004,-.1],[g-.014,-.05],[g-.019,-.032],[g-.022,-.05],[g-.036,-.057],[g-.074,-.057],[g-.09,-.05],[g-.097,-.03],[g-.098,dust],
     [front+.016,dust],[front+.006,dust+.006]],width-.002,polymer,root,0,
     [[[g-.09,-.02],[g-.026,-.02],[g-.024,-.034],[g-.032,-.05],[g-.07,-.051],[g-.084,-.045],[g-.09,-.032]]]);
   block(.018,dust-.007,dust+.002,front+.012,g-.1,dark,root,.002);for(let z=front+.016;z<g-.104;z+=.009)box(.02,.003,.004,0,dust-.0075,z,dark);
   box(.0022,.005,.032,-width/2-.0008,bottom-.006,g-.035,dark);
   if(layout.hammer)profile([[back-.004,bottom+.004],[back+.01,bottom+.012],[back+.016,bottom+.022],[back+.009,bottom+.025],[back-.002,bottom+.014]],.009,dark);
   if(layout.comp){block(width+.002,bottom+.004,top,front-.032,front,metal,root,.006);for(let i=0;i<3;i++)box(.012,.0018,.006,0,top+.0002,front-.007-i*.009,dark);muzzleZ=front-.032;}
   else muzzleZ=front-.004;
   muzzleY=top-.016;
   if(layout.suppressor){const s=layout.suppressor;tube(.0155,muzzleZ,muzzleZ-s,muzzleY,rubber,root,0,20);for(let z=muzzleZ-.02;z>muzzleZ-s+.012;z-=.018)tube(.0161,z,z-.004,muzzleY,dark,root,0,20);
     tube(.0165,muzzleZ-s+.008,muzzleZ-s,muzzleY,edge,root,0,20);tube(.009,muzzleZ+.004,muzzleZ,muzzleY,edge,root,0,12);muzzleZ-=s;}
   // Sights: notch rear and post front, low enough to stay under the crosshair at the hip.
   for(const x of [-.0062,.0062])box(.0066,.007,.011,x,top+.0035,back-.011,dark,sights);
   box(.0036,.0068,.008,0,top+.0034,front+.012,dark,sights);box(.0018,.0018,.001,0,top+.005,front+.0162,accent,sights);
  }
  // Grip along the firing hand's axis: finger swells in front, a beavertail
  // behind, a textured panel and the magazine baseplate below.
  // 13.13: the grip's top meets the slide's underside and its beavertail follows the frame (it stopped 8 mm
  // lower, leaving a ledge); an extended magazine shows below the grip instead of stretching the grip.
  const gt=layout.action==='break'?-.004:bottom-.002;
  profile([[g-.022,gt],[g+.026,gt],[g+.036,gt+.004],[g+.044,gt-.004],[g+.046,-.026],[g+.056,-.112],[g+.002,-.118],[g-.004,-.1],[g-.008,-.082],[g-.012,-.066],
    [g-.014,-.05],[g-.019,-.032]],.032,polymer);
  profile([[g-.004,-.028],[g+.034,-.026],[g+.044,-.094],[g+.008,-.098],[g,-.06]],.0334,panel);
  if(drop>0)block(.026,-.116-drop,-.11,g+.006,g+.052,dark,magazine,.003);
  block(.033,-.126-drop,-.114-drop,g-.002,g+.058,dark,magazine,.004);box(.0024,.004,.03,-.0172,-.12-drop,g+.028,accent,magazine);
  if(layout.action==='machine'){box(.004,.008,.012,-.0145,-.002,g+.012,accent);block(.016,-.03,-.012,layout.slide[0]+.02,layout.slide[0]+.034,polymer,root,.003);}
  // 13.11: small parts read on a real pistol: frame pins, magazine release and, on wood grips, the screws.
  pin(.0021,layout.slide[3]+.001,0,-.007,g-.058);pin(.0021,layout.slide[3]+.001,0,-.004,g-.02);
  box(.0034,.007,.008,-layout.slide[3]/2+.0002,-.013,g-.014,pinMat);
  if(wood(palette.panel)||wood(palette.frame))for(const y of [-.038,-.086])pin(.0032,.0362,0,y,g+.024+(y+.038)*-.12,edge);
  if(layout.action!=='break'){const [,back,,width]=layout.slide,top=PISTOL_TOP;
   box(.0012,.004,.022,width/2+.0004,top-.011,back-.062,pinMat,action);
   for(const x of [-.0062,.0062])box(.0018,.0018,.001,x,top+.0058,back-.0166,accent,sights);}
  if(layout.action==='break')guard(g-.048,-.03);else trigger(g-.048,-.03);
 }else{
  const [rf,rb,rt0,rbt,rw]=layout.receiver,[ff,fb,ft,fbt,fw]=layout.foreEnd,g=layout.grip;
  const rt=longTop(layout),mid=(rt0+rbt)/2,railTop=rt+RAIL_HEIGHT,sightY=arsenalSightLine(id),by=layout.barrel.y??.008;
  const woodFront=layout.handguard==='wood'||layout.handguard==='pump';
  // Receiver: chamfered steel upper over a two-tone lower with a sloped tail.
  block(rw,mid,rt0,rf,rb-.012,metal,root,.008).name='receiver';
  block(rw-.004,mid,rt0-.01,rb-.014,rb,metal,root,.004);
  profile([[rf+.006,mid+.002],[rb,mid+.002],[rb,rbt+.014],[rb-.026,rbt],[rf+.022,rbt],[rf+.006,rbt+.016]],rw-.004,polymer);
  // Ejection port and bolt on the right; charging slot, handle and selector on the left.
  box(.002,.016,.052,rw/2+.0004,mid+.013,(rf+rb)/2-.012,dark);box(.002,.009,.034,rw/2+.0011,mid+.013,(rf+rb)/2-.012,edge);
  if(layout.action==='gas'||layout.action==='blowback'||layout.action==='belt'){box(.002,.006,.09,-rw/2-.0004,mid+.017,rf+.075,dark);box(.012,.009,.014,-rw/2-.006,mid+.017,rf+.04,accent,action);
    travel=[0,0,.07];}
  // 13.09: the selector sits on the narrower lower receiver (it stood 2 mm off its side).
  box(.0024,.006,.018,-rw/2+.001,rbt+.018,g-.006,accent);
  // Top rail with cross slots over the receiver (and the handguard when it carries one).
  const railFront=woodFront?rf+.006:ff+.006;
  if(layout.action==='belt'){block(rw-.006,rt0-.004,rt,rf+.02,rb-.03,metal,root,.006);box(.016,.006,.012,-.012,rt+.002,rb-.038,accent);}
  block(.022,rt,rt+.005,railFront,rb-.016,dark,root,.002);
  for(let z=railFront+.006;z<rb-.02;z+=.011)box(.024,.004,.0048,0,rt+.0068,z,dark);
  // Handguard variants.
  const fMid=(ft+fbt)/2,fh=ft-fbt;
  if(!woodFront&&ft<rt)block(fw*.7,ft-.004,rt,ff+.004,fb,dark,root,.003);
  if(layout.handguard==='slotted'){block(fw,fbt,ft,ff,fb,polymer,root,.008);for(let z=ff+.02;z<fb-.012;z+=.028)for(const s of [-1,1])box(.002,fh*.32,.017,s*(fw/2+.0004),fMid+.003,z,dark);
   // 13.06: the strip under the front stops ahead of the support palm. On the Stinger's short
   // fore-end it ran under the whole palm and stood 4 mm inside it; a strip too short to read is left out.
   const stripEnd=Math.min(ff+.07,arsenalGrips(id)[1].center[2]-SUPPORT_PALM_REACH);
   if(stripEnd-(ff+.01)>=SLOTTED_STRIP_MIN)block(.014,fbt-.005,fbt+.001,ff+.01,stripEnd,dark,root,.002);}
  else if(layout.handguard==='ribbed'){block(fw,fbt,ft,ff,fb,polymer,root,.01);for(let z=ff+.012;z<fb-.006;z+=.016)box(fw+.003,fh*.72,.0045,0,fMid-.002,z,dark);}
  else if(layout.handguard==='tube'){tube(fh/2,ff,fb,fMid,polymer,root,0,14);for(let z=ff+.02;z<fb-.012;z+=.026)for(const s of [-1,1])box(.003,fh*.24,.012,s*fh/2,fMid,z,dark);}
  else if(layout.handguard==='shield'){block(fw,fbt,ft,ff,fb,polymer,root,.012);for(let z=ff+.026;z<fb-.02;z+=.05)for(const s of [-1,1])box(.002,fh*.42,.034,s*(fw/2+.0004),fMid,z,dark);}
  else if(layout.handguard==='wood'){profile([[ff,ft-.008],[fb,ft],[fb,fbt],[ff+.03,fbt+.002],[ff+.004,fbt+.012]],fw,polymer);for(const s of [-1,1])box(.002,.003,(fb-ff)*.62,s*(fw/2+.0002),fbt+fh*.42,
    (ff+fb)/2+.012,dark);}
  else{
   // Pump: grooved slide around the tube magazine, on its own named part.
   const pump=block(fw,fbt,ft,ff,fb,polymer,action,.012);pump.name='pump';travel=[0,0,.07];handAction={hand:1,travel};
   for(let z=ff+.016;z<fb-.01;z+=.017)box(fw+.003,.004,.006,0,fbt+fh*.36,z,dark,action);
  }
  // Barrel(s), gas block, shroud and muzzle device.
  const barrelFrom=layout.shroud?layout.shroud.from+.01:rf;
  if(layout.barrel.double){for(const x of [-.014,.014])tube(layout.barrel.r,rf,layout.barrel.end,by,dark,root,x).name='barrel';box(.006,.006,rf-layout.barrel.end,0,by+layout.barrel.r*.85,
    (rf+layout.barrel.end)/2,dark);}
  else{tube(layout.barrel.r,barrelFrom,layout.barrel.end,by,dark).name='barrel';if(layout.barrel.fluted)for(const a of [0,Math.PI/3,2*Math.PI/3]){const f=box(layout.barrel.r*2.08,.0018,
    (ff-layout.barrel.end)*.7,0,by,(ff+layout.barrel.end)/2-.02,edge);f.rotation.z=a;}}
  if(layout.action==='gas'&&!layout.shroud){block(.024,by-.012,by+.018,ff-.032,ff-.008,dark,root,.003);}
  muzzleZ=layout.barrel.end;muzzleY=by;
  if(layout.shroud){
   const s=layout.shroud;tube(s.r,s.from,s.to,by,metal,root,0,20);
   if(s.vented)for(let z=s.from-.022;z>s.to+.016;z-=.03){for(const x of [-1,1])box(.004,s.r*.7,.018,x*s.r*.96,by,z,dark);box(s.r*.7,.004,.018,0,by+s.r*.96,z,dark);}
   else{for(let z=s.from-.02;z>s.to+.01;z-=.024)tube(s.r+.0008,z,z-.004,by,dark,root,0,20);}
   tube(s.r*1.04,s.to+.008,s.to,by,edge,root,0,20);muzzleZ=Math.min(muzzleZ,s.to);
  }
  if(layout.barrel.double){let z=muzzleZ;for(const x of [-.014,.014])z=device(layout.muzzle,layout.barrel.r,by,muzzleZ,x);muzzleZ=z;muzzleX=.014;}
  else muzzleZ=device(layout.muzzle,layout.barrel.r,by,muzzleZ);
  // Shotgun rib and tube magazine.
  if(layout.action==='pump'){block(.008,by+layout.barrel.r-.002,by+layout.barrel.r+.004,layout.barrel.end+.012,rf,dark,root,.002);const ty=(ft+fbt)/2;tube(.0125,rf,layout.barrel.end+.04,ty,metal);
    tube(.0135,layout.barrel.end+.052,layout.barrel.end+.038,ty,edge);block(.02,ty-.006,by+.004,layout.barrel.end+.04,layout.barrel.end+.056,dark,root,.003);}
  // Action specifics.
  if(layout.action==='bolt'){
   tube(.014,rb-.012,rb+.012,mid+.008,metal,root,0,16);
   const handle=tube(.0042,0,.04,0,edge,action);handle.rotation.set(0,0,Math.PI/2-.45);handle.position.set(rw/2+.017,mid+.002,rb-.052);
   const knob=mesh(sphereGeometry(.0095,12,8),dark,action);knob.position.set(rw/2+.034,mid-.01,rb-.052);travel=[0,.008,.055];
   handAction={hand:0,travel,at:[rw/2+.034,mid-.01,rb-.052],clear:[.02,0,0]};
   block(rw*.9,rbt-.008,rbt+.002,g-.14,g-.06,dark,root,.003);
  }else if(layout.action==='break'){
   const pin=tube(.008,-rw/2-.001,rw/2+.001,0,edge,root,0,14);pin.rotation.set(0,0,Math.PI/2);pin.position.set(0,rbt+.016,rf+.012);
   box(.012,.005,.036,0,rt0+.003,rb-.03,accent);
   block(.014,mid-.018,mid+.018,rf+.026,rf+.11,dark,root,.003,-rw/2-.007);
   for(const y of [mid-.008,mid+.008]){tube(.0062,rf+.03,rf+.1,y,brass,root,-rw/2-.012,10);tube(.0068,rf+.1,rf+.106,y,brass,root,-rw/2-.012,10);}
  }else if(layout.action==='pump'){box(.002,.012,.05,rw/2+.0012,mid+.006,rf+.05,brass);}
  // Sights.
  if(layout.sight==='iron'){
   block(.024,railTop-.002,railTop+.006,rb-.052,rb-.02,dark,sights,.002);
   for(const x of [-.0088,.0088])box(.0048,.02,.012,x,railTop+.016,rb-.034,dark,sights);
   ring(.0056,.0018,0,sightY,rb-.034,dark,sights);box(.012,.004,.006,0,sightY-.008,rb-.034,dark,sights);
   const fz=layout.frontSight??ff+.022,base=layout.frontSight?by+layout.barrel.r:railTop-.002;
   // 13.09: the base is wide enough to carry the protective ears (they hung 1.4 mm beside it).
   block(.0156,base,sightY-.009,fz-.007,fz+.007,dark,sights,.002);
   for(const x of [-.0092,.0092])box(.0036,.018,.01,x,sightY-.003,fz,dark,sights);
   box(.0028,.012,.004,0,sightY-.004,fz,dark,sights);box(.0016,.0016,.001,0,sightY+.0002,fz+.0025,accent,sights);
  }else if(layout.sight==='ring'){
   const cz=(rf+rb)/2-.012;
   block(.03,railTop-.002,railTop+.008,cz-.026,cz+.026,dark,sights,.002);
   block(.026,railTop+.006,sightY-.017,cz-.022,cz+.018,metal,sights,.005);
   ring(.02,.0036,0,sightY,cz-.014,dark,sights);ring(.018,.0026,0,sightY,cz+.012,dark,sights);
   for(const x of [-.0185,.0185])box(.0034,.022,.026,x,sightY-.008,cz-.001,dark,sights);
   box(.004,.008,.01,.0158,railTop+.016,cz+.004,accent,sights);
  }else{
   const front=rf-.05,back=rb-.03;
   for(const z of [rf+.012,rb-.07]){block(.022,railTop-.002,sightY-.01,z-.009,z+.009,dark,sights,.003);ring(.0158,.0026,0,sightY,z,dark,sights);}
   tube(.0145,front,back,sightY,metal,sights,0,24);
   tube(.0145,front,front-.04,sightY,metal,sights,0,24,.024);tube(.025,front-.04,front-.075,sightY,dark,sights,0,24);ring(.023,.002,0,sightY,front-.075,edge,sights);
   for(const [r,z] of [[.0228,front-.072],[.0188,back+.043]]){const lens=mesh(cylinderGeometry(r,r,.0015,24),glass,sights);lens.rotation.x=Math.PI/2;lens.position.set(0,sightY,z);}
   tube(.0195,back+.025,back,sightY,metal,sights,0,20,.0145);tube(.0205,back+.025,back+.045,sightY,rubber,sights,0,20);
   const tz=(rf+rb)/2-.03;const elev=mesh(cylinderGeometry(.0092,.0092,.018,14),dark,sights);elev.position.set(0,sightY+.022,tz);
   const cap=mesh(cylinderGeometry(.0096,.0096,.004,14),accent,sights);cap.position.set(0,sightY+.031,tz);
   const wind=mesh(cylinderGeometry(.0092,.0092,.018,14),dark,sights);wind.rotation.z=Math.PI/2;wind.position.set(.022,sightY,tz);
   const park=mesh(cylinderGeometry(.0078,.0078,.014,12),dark,sights);park.rotation.z=Math.PI/2;park.position.set(-.02,sightY,tz);
  }
  if(layout.carry&&layout.shroud){const s=layout.shroud,ty=by+s.r;for(const z of [s.from-.03,s.from-.13])block(.01,ty-.004,ty+.03,z-.005,z+.005,dark,root,.002);tube(.0075,s.from-.024,s.from-.136,
    ty+.034,polymer,root,0,12);}
  // 13.06: the bipod folds forward under the barrel shroud. Folded back under the
  // fore-end, its legs ran through the support hand's palm and fingers (13.7 mm).
  if(layout.bipod){block(.032,fbt-.012,fbt+.002,ff+.006,ff+.036,dark,root,.003);
   const hinge=new T.Vector3(0,fbt-.008,ff+.026),foot=new T.Vector3(0,by-(layout.shroud?.r??.016)-BIPOD_LEG_R-.0008,ff-BIPOD_REACH);
   const leg=foot.clone().sub(hinge);
   for(const x of [-.012,.012]){const o=tube(BIPOD_LEG_R,hinge.z,foot.z,(hinge.y+foot.y)/2,metal,root,x,8);o.scale.y=leg.length()/(hinge.z-foot.z);
    o.rotation.x=Math.atan2(-leg.z,-leg.y);box(.012,.008,.014,x,foot.y,foot.z-.006,rubber);}}
  // Pistol grip with finger swells and a textured panel, then the trigger guard.
  profile([[g-.004,rbt+.012],[g+.046,rbt+.012],[g+.05,rbt-.02],[g+.074,rbt-.1],[g+.05,rbt-.114],[g+.014,rbt-.106],[g+.01,rbt-.09],[g+.002,rbt-.074],[g+.002,rbt-.058],[g-.006,rbt-.042],[g-.008,
    rbt-.026],[g-.012,rbt-.012]],.034,polymer);
  profile([[g+.004,rbt-.014],[g+.04,rbt-.014],[g+.062,rbt-.094],[g+.02,rbt-.098]],.0365,inlay);
  guard(g-.042,rbt-.022);
  // Stocks.
  const st=layout.stock;
  const butt=rt0-.104;
  /** 13.13: skeleton and thumbhole stocks are one moulding: comb, butt upright and lower strut around an opening
   * (they were three separate pieces that stopped short of each other). */
  const frameStock=(topF:number,topB:number,rearZ:number,strutZ:number,strutY:number,bar:number,w:number)=>{
   const top=(z:number)=>topF+(topB-topF)*(z-rb)/(rearZ-rb),low=(z:number)=>strutY+(butt-strutY)*(z-strutZ)/(rearZ-.03-strutZ);
   // A C-shaped moulding: the opening runs up to the receiver, whose back face closes it, as on a real stock.
   profile([[rb-.002,topF],[rearZ,topB],[rearZ,butt],[rearZ-.03,butt],[strutZ,strutY],[rb-.002,strutY+.008],[rb-.002,low(rb-.002)+.016],
     [rearZ-.03,butt+.016],[rearZ-.016,butt+.016],[rearZ-.016,top(rearZ-.016)-bar],[rb-.002,topF-bar]],w,polymer).name='stock';};
  if(st==='solid'){
   profile([[rb-.002,rt0-.006],[rb+.148,rt0-.014],[rb+.158,rt0-.016],[rb+.162,butt],[rb+.146,butt-.004],[rb+.07,Math.min(rbt-.01,butt+.03)],[rb+.02,rbt-.004],[rb-.002,rbt+.006]],.036,
     polymer).name='stock';
   profile([[rb+.05,rt0-.028],[rb+.12,rt0-.031],[rb+.12,butt+.02],[rb+.07,Math.min(rbt-.006,butt+.042)]],.0372,inlay);
   profile([[rb+.158,rt0-.016],[rb+.172,rt0-.016],[rb+.176,butt],[rb+.162,butt]],.04,rubber);
  }else if(st==='thumbhole'){
   frameStock(rt0-.004,rt0-.012,rb+.172,rb+.03,rbt-.02,.026,.03);
   block(.026,rt0-.004,rt0+.006,rb+.05,rb+.13,dark,root,.004);
   profile([[rb+.172,rt0-.012],[rb+.188,rt0-.012],[rb+.192,butt],[rb+.176,butt]],.04,rubber);
  }else if(st==='skeleton'){
   frameStock(rt0-.008,rt0-.014,rb+.158,rb+.02,rbt+.004,.02,.03);
   block(.024,rt0-.016,rt0-.002,rb+.05,rb+.12,dark,root,.004);
   profile([[rb+.155,rt0-.014],[rb+.176,rt0-.014],[rb+.18,butt],[rb+.155,butt]],.04,rubber);
  }else{
   for(const y of [rt0-.02,rbt+.014])tube(.0042,rb-.004,rb+.17,y,metal,root,-.0,8);
   block(.022,rbt+.004,rt0-.012,rb-.006,rb+.012,dark,root,.003);
   block(.04,rbt-.012,rt0-.004,rb+.164,rb+.178,rubber,root,.006).name='stock';
  }
  // 13.11: the pins, rivets, sling mounts and barrel bands a real long gun shows.
  for(const z of [g-.034,g-.008])pin(.0024,rw-.002,0,rbt+.012,z);
  for(const z of [rf+.018,rb-.02])pin(.0028,rw+.0016,0,mid-.006,z,edge);
  if(id==='ares'||id==='odin')for(const z of [rf+.03,rf+.06,rb-.05])for(const s of [-1,1])pin(.0024,.0014,s*(rw/2+.0004),mid+.012,z);
  if(st==='solid'){const z1=rb+.07,y1=Math.min(rbt-.01,butt+.03),z2=rb+.146,y2=butt-.004,z=rb+.122,y=y1+(y2-y1)*(z-z1)/(z2-z1);
   block(.008,y-.006,y+.006,z-.009,z+.009,pinMat,root,.002);const loop=mesh(torusGeometry(.0065,.0013,6,16),pinMat);loop.rotation.y=Math.PI/2;loop.position.set(0,y-.011,z);}
  if(!layout.bipod&&layout.handguard!=='pump'){block(.008,fbt-.006,fbt+.002,ff+.022,ff+.038,pinMat,root,.002);const loop=mesh(torusGeometry(.0065,.0013,6,16),pinMat);
   loop.rotation.y=Math.PI/2;loop.position.set(0,fbt-.011,ff+.03);}
  if(layout.handguard==='wood'&&wood(palette.frame))for(const z of [ff+.018,fb-.03])block(fw+.003,fbt-.0015,ft+.0015,z-.004,z+.004,metal,root,.002);
  if(layout.action==='gas'&&!layout.shroud)tube(.0028,ff-.024,ff+.04,by+.017,metal);
  // Magazines.
  const mg=layout.magazine,mz=mg.z??g-.125;
  if(mg.kind==='box'||mg.kind==='curved'){
   // 13.13: the body keeps its real front-to-back depth and curves forward (toward the muzzle) like a real
   // magazine; the well, the ribs and the base plate follow the same curve and depth.
   magazine.position.set(0,rbt,mz);const L=mg.length,D=mg.depth??.06,c=mg.kind==='curved'?.04:.008,bend=(t:number)=>-c*t*t;
   block(mg.width+.008,rbt-.016,rbt+.002,mz-D/2-.007,mz+D/2+.007,polymer,root,.004);
   const ts=[0,.2,.4,.6,.8,1];
   profile([...ts.map(t=>[D/2+bend(t),.004-(L+.004)*t] as [number,number]),...ts.reverse().map(t=>[-D/2+bend(t),.004-(L+.004)*t] as [number,number])],mg.width,dark,magazine);
   for(const t of [.32,.56,.8])box(mg.width+.0018,.004,D-.008,0,-L*t,bend(t),metal,magazine);
   block(mg.width+.006,-L-.01,-L+.001,bend(1)-D/2-.004,bend(1)+D/2+.004,polymer,magazine,.003);
   box(.003,.008,.008,(mg.width+.008)/2+.0012,rbt-.006,mz+D/2,pinMat);box(.0022,.004,.03,-(mg.width/2+.0032),-L-.005,bend(1),accent,magazine);
  }else if(mg.kind==='drum'){
   magazine.position.set(0,rbt-.01,mz);const R=mg.length*.55;
   const d=mesh(cylinderGeometry(R,R,mg.width,28),dark,magazine);d.rotation.z=Math.PI/2;d.position.y=-mg.length*.5;
   for(const s of [-1,1]){const rim=mesh(torusGeometry(R*.96,.0022,6,28),edge,magazine);rim.rotation.y=Math.PI/2;rim.position.set(s*mg.width/2,-mg.length*.5,0);}
   block(.03,-.02,.012,-.022,.022,dark,magazine,.003);
   const key=mesh(cylinderGeometry(.009,.009,.008,12),accent,magazine);key.rotation.z=Math.PI/2;key.position.set(-mg.width/2-.004,-mg.length*.5,0);
   box(.002,.006,.02,-mg.width/2-.009,-mg.length*.5,0,accent,magazine);
  }else if(mg.kind==='belt'){
   magazine.position.set(0,rbt,mz);const W=mg.width,L=mg.length;
   block(W,-L*.75,-.004,-L/2,L/2,dark,magazine,.006,-.008);block(W+.004,-.01,-.002,-L/2-.002,L/2+.002,metal,magazine,.003,-.008);
   box(.004,.01,.04,-.008-W/2-.002,-L*.35,0,accent,magazine);
   for(let i=0;i<6;i++){const t=i/5,x=-.008-W*.32-.006*Math.sin(t*Math.PI),y=-.004+t*(mid-rbt+.006);tube(.0058,-.03,.026,y,brass,magazine,x-.004*t,8);box(.014,.004,.008,x,y-.004,.0,dark,magazine);}
  }else if(mg.kind==='none'&&layout.action!=='bolt'){
   block(rw*.86,rbt-.006,rbt+.002,g-.13,g-.07,dark,root,.003);
  }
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

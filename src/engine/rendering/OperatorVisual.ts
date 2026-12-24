import * as T from 'three';
import type {WeaponSurfaceFinish} from '../../config/weaponFinishes';
import type {WeaponVisual} from './WeaponView';
import {createMuzzleEffect} from './MuzzleEffects';
import {createGunInspectRig} from './GunInspectRig';
import {mergeStaticArchitecture} from './StaticGeometry';
import {GUN_FINISHES,type GunFinishId} from '../../config/gunFinishes';
import {gunMaterial} from './GunFinishMaterials';
import {tagGunPart} from './GunDetail';
import {createLongGunTools,type Station} from './LongGunParts';
import {bend,gripRings} from './SidearmParts';
import {checkerGrip,gripAt} from './SidearmView';
import type {EdgeWear} from './GunWear';
import {SurfaceMaterialLibrary} from './SurfaceMaterials';
import type {VisualMaterialId} from '../../config/materials';
export function createOperatorVisual(geometry:(g:T.BufferGeometry)=>T.BufferGeometry,material:(m:T.Material)=>T.Material,armsFactory:(p:T.Group,s:'operator',g:typeof geometry,m:typeof material,surfaces:SurfaceMaterialLibrary)=>{animate:(...args:number[])=>void;animateBolt?:(phase:number)=>void;animateTrigger?:(amount:number)=>void;
  hold(m:T.Matrix4|null):void;release?(amount:number):void;holdPoint?(out?:T.Vector3):T.Vector3;dispose:()=>void},surfaceLibrary?:SurfaceMaterialLibrary,finish?:WeaponSurfaceFinish):WeaponVisual{
 const surfaces=surfaceLibrary??new SurfaceMaterialLibrary();
 const root=new T.Group(),sights=new T.Group(),magazine=new T.Group(),cylinder=new T.Group(),hammer=new T.Group(),bolt=new T.Group();
 root.add(sights,magazine,cylinder,hammer,bolt);
 root.name='original VALOPRAC precision bolt rifle';
 bolt.name='articulated bolt assembly';
 const mat=(family:VisualMaterialId,color:number,roughness?:number,metalness?:number,wear?:EdgeWear)=>material(surfaces.material(family,{tint:color,roughness,metalness,wear})) as T.MeshStandardMaterial;
 // 13.11: a precision rifle in real finishes: phosphated action and barrel, olive painted stock, coated optics.
 const bare=GUN_FINISHES.blued.wear,gm=(id:GunFinishId)=>material(gunMaterial(surfaces,id)) as T.MeshStandardMaterial;
 const steel=finish?mat('steel',finish.steel,finish.roughness??.32,undefined,bare):gm('parkerized'),edge=finish?mat('brushed-metal',finish.edge??0x869499,.28):gm('bright'),
   polymer=finish?mat('plastic',finish.polymer??0x30444b,.85,undefined,GUN_FINISHES.polymer.wear):gm('cerakoteOdg'),rubber=finish?mat('rubber',finish.dark??0x1c2c33,.96):gm('rubber'),
   glass=mat('glass',0x1a2b3a,.04,.3),accent=mat('painted-metal',0xa59575,.5,.5);
 // 13.29: a magnum chassis rifle built with the long-gun tools (LongGunParts): flat-sided action, fluted barrel with a
 // three-port brake, moulded side panels on an open chassis stock, large 34 mm scope, folded bipod.
 const small=finish?rubber:gm('oxide');
 const k=createLongGunTools(root,geometry,{metal:steel,frame:polymer,dark:small,bright:edge,rubber,panel:rubber,brass:edge,pin:small,accent,glass},{root,action:bolt,magazine,sights});
 const by=.009;
 k.shell([[-.208,-.014],[-.208,.024],[-.198,.034],[-.05,.0355],[.095,.0355],[.13,.028],[.156,.02],[.158,-.014]],.043,steel,small,[k.rect(-.062,.05,.0005,.0215,.004)],[],.003,
  .0026).name='receiver';
 k.trim(k.P(k.rect(-.054,.044,.003,.0185,.004),.0014,edge,.0193));
 for(const x of [-1,1]){k.trim(k.P([[-.196,.0235],[.088,.0255],[.118,.019],[.118,.0165],[-.196,.0165]],.0012,steel,x*.0214));
  k.pins(.0216,[[-.004,-.186,.0032],[-.004,.128,.0032],[-.0045,.074,.0024]]);}
 k.trim(k.P([[-.15,-.0045],[-.09,-.0045],[-.09,-.0025],[-.15,-.0025]],.0006,accent,-.0215));
 k.rail(-.17,.085,.0345,small,undefined,.0085);
 // Chassis: moulded side panels round the action, tapering into the fore-end.
 const fore:Station[]=[[-.462,.0085,-.017,.0135],[-.452,.0125,-.0225,.0185],[-.4,.0145,-.0255,.0212],[-.3,.015,-.0265,.0222],[-.215,.0135,-.029,.0238],[-.19,.008,-.0335,.0246],
  [-.17,-.003,-.0365,.0246]];
 k.hull(fore,3.4,polymer);
 for(const x of [-1,1])for(let i=0;i<4;i++)k.trim(k.P(k.rect(-.43+i*.052,-.396+i*.052,-.0075,.0005,.0038),.0016,small,x*(.0208+i*.0004)));
 k.shell([[-.19,-.006],[.162,-.006],[.17,-.012],[.168,-.034],[.15,-.042],[.012,-.042],[.008,-.05],[-.068,-.05],[-.073,-.04],[-.19,-.035]],.049,polymer,small,[],[],.003,.0036);
 for(const x of [-1,1]){k.trim(k.P([[-.165,-.0125],[.1,-.0125],[.112,-.02],[.1,-.0285],[-.165,-.0285]],.0014,polymer,x*.0244,undefined,[k.rect(-.155,-.085,-.0245,-.0165,.003)],.0005));
  for(const z of [-.178,-.076,.128])k.trim(k.screw(.0034,x*.0247,-.0215,z,small,edge,z*9));}
 // Barrel: straight taper with deep flutes and a brake with ports cut through.
 k.barrel([[-.205,.0165],[-.232,.0165],[-.262,.0142],[-.79,.0112],[-.796,.0112]],by,steel);
 for(let i=0;i<6;i++){const a=(i+.5)/6*Math.PI*2;const f=k.trim(k.box(.0014,.0034,.27,Math.cos(a)*.0122,by+Math.sin(a)*.0122,-.625,small));f.rotation.z=a;}
 const muzzleZ=k.brake(-.796,.0116,by,3,1.02);
 k.bipod([-.442,-.026],[-.61,-.03]);
 // Stock: thumbhole frame with a raised, adjustable cheek rest and spacers ahead of the pad.
 k.plateStock({points:[[.152,.014],[.2,.0175],[.318,.0165],[.346,.012],[.35,.008],[.35,-.088],[.332,-.09],[.3,-.062],[.262,-.046],[.166,-.043],[.152,-.036]],
  holes:[[[.186,.0035],[.334,.001],[.334,-.066],[.306,-.044],[.268,-.03],[.186,-.027]]],width:.031,pad:[.3565,.371,.0105,-.0925],padWidth:.037},polymer,.0045);
 k.box(.029,.09,.0035,0,-.0405,.3515,small);k.box(.031,.094,.0028,0,-.0405,.3552,edge);
 k.hull([[.196,.0175,.007,.0138],[.206,.0255,.006,.0162],[.296,.0245,.005,.0162],[.306,.0175,.006,.0142]],3.2,polymer);
 for(const x of [-1,1])for(const z of [.222,.282])k.pin(.0042,.0022,x*.0152,.0085,z,small,undefined,16);
 // Grip, trigger guard and the trigger the finger is fitted to.
 const shape=gripAt(.068,[[-.028,-.0185,.0335,.0128],[-.045,-.013,.0385,.0142],[-.066,-.0055,.0455,.0158],[-.096,.0065,.0575,.0166],[-.125,.0165,.0665,.0162],[-.1445,.0215,.0728,.0166]],2.8);
 k.loft(gripRings(shape),polymer).name='grip';checkerGrip(k,shape,[-.132,-.066],[-.95,.95],polymer,k.hd?11:8,k.hd?.00034:.0005);
 k.trim(k.hull([[.0895,-.1435,-.1478,.0135],[.094,-.1432,-.1482,.0162],[.136,-.1432,-.1482,.0162],[.1405,-.1435,-.1478,.0135]],3,small));
 k.plate([[-.0435,-.037],...bend([[-.0435,-.058],[-.0405,-.08],[-.031,-.092],[-.01,-.0955]]),...bend([[.024,-.0955],[.045,-.0905],[.0585,-.076],[.066,-.044]]),[.066,-.037]],.011,steel,undefined,0,
  [[[-.039,-.042],...bend([[-.039,-.058],[-.0362,-.0775],[-.0285,-.0878],[-.0095,-.0912]]),...bend([[.023,-.0912],[.0425,-.0866],[.054,-.0735],[.061,-.042]])]],.0012).name='trigger guard';
 k.plate([[-.005,-.044],[-.003,-.06],[.001,-.071],[.0035,-.0775],[.0105,-.0795],[.0125,-.0775],[.009,-.066],[.0065,-.056],[.006,-.044]],.0075,small,undefined,0,[],.0011).name='trigger';
 k.boxMagazine(-.04,-.03,{length:.105,width:.037,depth:.068,curve:.05,style:'steel'},small,small);k.trim(k.P([[.006,-.049],[.013,-.049],[.011,-.062],[.006,-.062]],.014,small));
 k.scope(.09,-.262,.136,[-.115,.035],.043,small,1.2);
 // Bolt: polished body in the action, shroud, turned-down handle and a ribbed knob the firing hand closes on.
 k.lathe([[.152,0],[.152,.0128],[-.03,.0128],[-.03,0]],by,edge,bolt,0,22);k.lathe([[.181,0],[.181,.0085],[.176,.0125],[.16,.0148],[.1515,.0148],[.1515,0]],by,small,bolt,0,22);
 {const from=new T.Vector3(.012,.004,.105),to=new T.Vector3(.075,-.02,.105),d=to.clone().sub(from),arm=k.mesh(new T.CylinderGeometry(.0044,.0062,d.length(),k.hd?40:12),steel,bolt);
  arm.position.copy(from).add(to).multiplyScalar(.5);arm.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());}
 k.ball(.012,.075,-.02,.105,small,bolt);k.sling(-.078,.325);
 const arms=armsFactory(root,'operator',geometry,material,surfaces);
 // 13.11: magnum-rifle flash through the muzzle brake, thrown out sideways (see MuzzleEffects).
 const effect=createMuzzleEffect({device:'brake',caliber:'magnum',hotRadius:.016,hotLength:.05},geometry,material),muzzle=effect.mesh;
 root.add(muzzle);muzzle.position.set(0,by,muzzleZ);
 // Keep the optic, detachable magazine and cycling bolt articulated. Every
 // other unlabelled detail can share one local-space submission per material.
 for(const parent of [root,sights,magazine,bolt]){
  const batches=new Map<T.Material,T.Mesh[]>();
  for(const child of parent.children){if(!(child instanceof T.Mesh)||child instanceof T.SkinnedMesh||child.name)continue;
    const surface=child.material;
    if(Array.isArray(surface)||!(surface instanceof T.MeshStandardMaterial))continue;
    const parts=batches.get(surface)??[];
    parts.push(child);
    batches.set(surface,parts);}
  for(const [surface,parts] of batches){if(parts.length<2)continue;
    const merged=mergeStaticArchitecture(parts,'local');
    if(!merged)continue;
    const batch=tagGunPart(new T.Mesh(geometry(merged),surface));
    batch.name='batched static detail';
    parent.add(batch);
    for(const part of parts){parent.remove(part);
    part.geometry.dispose();}}
 }
 const smooth=(a:number,b:number,p:number)=>{const t=T.MathUtils.clamp((p-a)/(b-a),0,1);return t*t*(3-2*t);};
 const rig=createGunInspectRig(root,arms);
 return {root,sights,magazine,cylinder,hammer,muzzle,muzzleEffect:effect,accent,inspect:rig.apply,animate:(...args)=>arms.animate(...args),animateTrigger:a=>arms.animateTrigger?.(a),animateBolt:(phase)=>{const p=T.MathUtils.clamp(phase,0,1),pull=smooth(.17,.42,p)*(1-smooth(.58,.85,p)),lift=smooth(.04,.17,p)*(1-smooth(.85,.98,p));
   bolt.position.z=pull*.075;
   bolt.rotation.z=lift*.6;
   arms.animateBolt?.(p);},dispose:()=>{arms.dispose();
   if(!surfaceLibrary)surfaces.dispose();}};
}

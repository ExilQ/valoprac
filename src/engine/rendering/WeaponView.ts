import type { WeaponSurfaceFinish } from '../../config/weaponFinishes';
import {createOperatorVisual} from './OperatorVisual';
import {createArms} from './ViewmodelArms';
import * as T from 'three';
import {addCylinderChambers,addEjectionPort,markChamberBrass,chamberBrass} from './shellEjection';
import type { WeaponId } from '../types';
import {mergeStaticArchitecture} from './StaticGeometry';
import {SurfaceMaterialLibrary,writeWorldScaleUV} from './SurfaceMaterials';
import {VISUAL_MATERIALS,type VisualMaterialId} from '../../config/materials';
export interface WeaponVisual {
  root:T.Group;sights:T.Group;magazine:T.Group;cylinder:T.Group;hammer:T.Group;muzzle:T.Mesh;accent:T.MeshStandardMaterial;
  /** 13.13 audit M79: the Sheriff's per-chamber brass heads, in chamber order (empty for other guns). */
  chamberBrass?:readonly T.Object3D[];
  animate?:(time:number,speed:number,reload:number,kick:number,ads:number)=>void;
  animateBolt?:(phase:number)=>void;
  /** Moving action travel 0..1 (draw rack and pump or bolt cycling). */
  animateAction?:(amount:number)=>void;
  /** 13.10: trigger press 0..1 (1 at the back of its travel); the index pad follows the blade. */
  animateTrigger?:(amount:number)=>void;
  dispose?:()=>void;
}
// Independently authored, meter-scale weapon artwork. No downloaded game assets.
// Receivers, stocks, magazines and grips use their own side-profile topology, not scaled cubes.
export function createWeaponView(id:WeaponId,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,material:(m:T.Material)=>T.Material,surfaceLibrary?:SurfaceMaterialLibrary,finish?:WeaponSurfaceFinish):WeaponVisual {
  if(id==='operator')return createOperatorVisual(geometry,material,createArms,surfaceLibrary,finish);
  const surfaces=surfaceLibrary??new SurfaceMaterialLibrary();
  const root=new T.Group(),sights=new T.Group(),magazine=new T.Group(),cylinder=new T.Group(),hammer=new T.Group();
  root.name=`VALOPRAC ${id} original viewmodel`;
  sights.name="open sight posts";
  magazine.name="magazine";
  cylinder.name="revolver cylinder";
  hammer.name="hammer";
  root.add(sights,magazine,cylinder,hammer);
  const sheriff=id==='sheriff',phantom=id==='rifleB';
  const mat=(family:VisualMaterialId,color:number,roughness?:number,metalness?:number)=>material(surfaces.material(family,{tint:color,roughness,metalness})) as T.MeshStandardMaterial;
  const steel=mat('steel',finish?.steel??(sheriff?0x5d6a70:phantom?0x344549:0x3e484d),finish?.roughness??.34),edge=mat('brushed-metal',finish?.edge??0x8d999b,.31),dark=mat('painted-metal',finish?.dark??0x1c282f,.51),polymer=mat('plastic',finish?.polymer??(phantom?0x2e4148:0x303e44),.83),rubber=mat('rubber',0x19252a,.95),brass=mat('steel',0x9c8863,.46,.82);
  // Kept for existing theme API; no decorative emissive stripes are used.
  const accent=mat('painted-metal',phantom?0x6e8c90:0xa79570,.49,.6);accent.emissive.set(0x000000);
  const mesh=(g:T.BufferGeometry,m:T.Material,parent:T.Group=root)=>{const family=m.userData.visualMaterialId as VisualMaterialId|undefined;
    if(family)writeWorldScaleUV(g,VISUAL_MATERIALS[family].metersPerTile);
    const o=new T.Mesh(geometry(g),m);
    o.castShadow=false;
    o.receiveShadow=false;
    parent.add(o);
    return o;};
  // 12.63: 3.2 mm two-step bevels (was 2 mm, one step). The rounded edges catch
  // the key and rim lights as thin highlights, which is most of what makes a
  // hard-surface prop read as machined rather than cut from card.
  const profile=(points:[number,number][],width:number,m:T.Material,parent:T.Group=root,offset=0,bevel=.0032,holes:[number,number][][]=[])=>{
    const s=new T.Shape();points.forEach(([z,y],i)=>i?s.lineTo(-z,y):s.moveTo(-z,y));s.closePath();
    for(const loop of holes){const hole=new T.Path();loop.forEach(([z,y],i)=>i?hole.lineTo(-z,y):hole.moveTo(-z,y));hole.closePath();s.holes.push(hole);}
    const b=Math.min(bevel,width*.18),g=new T.ExtrudeGeometry(s,{depth:width-b*2,bevelEnabled:b>0,bevelSize:b,bevelThickness:b,bevelSegments:b>.0012?2:1,curveSegments:2,steps:1});
    g.translate(0,0,-(width-b*2)/2);g.rotateY(Math.PI/2);const o=mesh(g,m,parent);o.position.x=offset;return o;
  };
  const plate=(w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material,parent:T.Group=root)=>{const o=profile([[z-d/2,y-h/2],[z+d/2,y-h/2],[z+d/2,y+h/2],[z-d/2,y+h/2]],w,m,parent,x);
    return o;};
  const tube=(r:number,l:number,x:number,y:number,z:number,m:T.Material,parent:T.Group=root,n=16)=>{const o=mesh(new T.CylinderGeometry(r,r,l,n,1),m,parent);
    o.rotation.x=Math.PI/2;
    o.position.set(x,y,z);
    return o;};
  const fastener=(x:number,y:number,z:number,r=.003)=>{const o=mesh(new T.CylinderGeometry(r,r,.002,8),dark);o.rotation.z=Math.PI/2;o.position.set(x,y,z);};
  const triggerGuard=(z:number,y:number,width:number)=>{
    const curve=new T.CatmullRomCurve3([new T.Vector3(0,y+.017,z+.027),new T.Vector3(0,y-.016,z+.015),new T.Vector3(0,y-.021,z-.029),new T.Vector3(0,y+.009,z-.042)]);
    mesh(new T.TubeGeometry(curve,10,width,6,false),steel);
    const trigger=profile([[z+.002,y+.019],[z-.004,y+.003],[z-.001,y-.008],[z-.009,y-.005],[z-.012,y+.005],[z-.009,y+.021]],.008,dark);trigger.name='curved trigger';
  };
  if(sheriff){
    // Open revolver frame, individual barrel, six-chamber fluted cylinder and swept grip.
    profile([[-.084,.053],[.075,.053],[.091,.024],[.061,-.051],[.016,-.057],[-.026,-.035],[-.073,-.025]],.052,steel,root,0,.002,[[[-.035,-.036],[.065,-.036],[.065,.041],[-.035,.041]]]).name="receiver";
    profile([[-.282,.047],[-.068,.047],[-.068,.015],[-.272,.014]],.038,steel);
    tube(.018,.208,0,.031,-.183,dark,root,8).name="barrel";tube(.021,.009,0,.031,-.29,edge,root,8);tube(.012,.011,0,.031,-.296,dark);
    profile([[-.282,.014],[-.075,.014],[-.075,-.004],[-.245,-.004],[-.274,.002]],.027,steel);
    plate(.027,.007,.225,0,.054,-.173,dark);plate(.006,.012,.016,0,.062,-.265,dark);
    // 13.09: the rear sight ears stand on a base on the frame (they floated 4.5 mm above it).
    plate(.038,.0055,.022,0,.0555,.061,dark);for(const x of [-.017,.017])plate(.004,.009,.022,x,.062,.061,dark);
    cylinder.position.set(0,-.002,.018);
    // Radially scalloped longitudinal cylinder wall; chambers and extractor appear on rear face.
    const vertices:number[]=[],indices:number[]=[],n=60,half=.043;
    for(const z of [-half,half])for(let i=0;i<n;i++){const a=i/n*Math.PI*2,r=.043-.0035*Math.pow(Math.max(0,Math.cos(a*6)),4);vertices.push(Math.sin(a)*r,Math.cos(a)*r,z);}
    // M52: the angle runs clockwise seen from +z, so (i,j,n+i) faced the axis: back-face culling dropped the near
    // wall and the frame window showed the far wall from inside (a hollow half-pipe). Wound outward now.
    for(let i=0;i<n;i++){const j=(i+1)%n;
      indices.push(i,n+i,j,j,n+i,n+j);}
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    mesh(g,mat('steel',0x53646c,.32),cylinder);
    tube(.04,.003,0,0,.044,edge,cylinder,24);
    tube(.013,.006,0,0,.047,dark,cylinder,12);
    for(let i=0;i<6;i++){const a=i*Math.PI/3,x=Math.sin(a)*.027,y=Math.cos(a)*.027;tube(.008,.004,x,y,.047,dark,cylinder,12);
      markChamberBrass(tube(.006,.004,x,y,.049,brass,cylinder,12),i);} // 13.13 audit M79: kept apart from the batch
    addCylinderChambers(cylinder,.027,.051); // 13.13 audit M78: each chamber's mouth on the rear face
    profile([[.049,-.033],[.083,-.027],[.108,-.084],[.128,-.16],[.111,-.176],[.061,-.166],[.045,-.133],[.032,-.072]],.048,polymer);
    for(const x of [-.025,.025])profile([[.057,-.065],[.079,-.056],[.113,-.15],[.101,-.162],[.068,-.155],[.047,-.096]],.003,rubber,root,x,.0006);
    plate(.05,.009,.061,0,-.171,.093,steel);triggerGuard(-.022,-.069,.0035);
    profile([[.064,.055],[.083,.058],[.099,.078],[.111,.076],[.093,.05],[.073,.039]],.014,dark,hammer);
    for(const x of [-.027,.027]){fastener(x,.028,.06);fastener(x,-.119,.078);}
    // Cylinder release latch on the left of the frame, under the thumb.
    plate(.004,.011,.018,-.0275,.031,.062,edge);
  }else if(phantom){
    // Compact monolithic receiver and tapered ventilated shroud, unlike the Vandal's split construction.
    profile([[-.184,.043],[.104,.043],[.151,.019],[.147,-.042],[.07,-.051],[-.108,-.039],[-.184,-.015]],.063,steel).name="receiver";
    addEjectionPort(root,.0335,.022,-.02); // 13.13 audit M75: right side of the receiver, above the magazine well
    profile([[-.383,.029],[-.185,.042],[-.173,-.015],[-.358,-.02],[-.384,-.006]],.056,polymer);
    tube(.014,.07,0,.014,-.406,steel).name="barrel";
    tube(.027,.174,0,.014,-.505,dark,root,24).name="suppressor";
    tube(.029,.012,0,.014,-.421,steel,root,24);
    tube(.024,.008,0,.014,-.596,edge,root,24);
    tube(.015,.009,0,.014,-.601,dark);
    for(const z of [-.566,-.546,-.448])tube(.0274,.003,0,.014,z,steel,root,24);
    plate(.036,.013,.18,0,-.003,.223,dark);
    profile([[.175,.018],[.314,.013],[.329,-.091],[.304,-.1],[.27,-.06],[.191,-.052]],.051,polymer).name="stock";
    // 12.63 stock detail (see the Vandal branch): a short angled cheek pad and a
    // single long lightening slot per side keep the Phantom's stock distinct.
    plate(.036,.008,.096,0,.0205,.262,rubber).name='cheek riser';
    for(const x of [-.0267,.0267])profile([[.2,.0],[.29,-.004],[.303,-.06],[.284,-.07],[.262,-.04],[.205,-.034]],.0024,dark,root,x,.0008);
    plate(.055,.112,.018,0,-.038,.331,rubber);
    profile([[.071,-.042],[.119,-.045],[.151,-.146],[.128,-.158],[.089,-.145],[.063,-.079]],.043,polymer);
    magazine.position.set(0,-.06,-.01);profile([[-.053,.019],[.018,.015],[.02,-.134],[.007,-.155],[-.047,-.151],[-.055,-.112]],.039,dark,magazine);plate(.044,.012,.072,0,-.15,-.017,steel,magazine);
    // M50: the side panels sat exactly on the receiver's side faces (x=±.0315) and
    // the dark strip on the panel's faces, so both striped (z-fought) in close-up.
    // Each layer now stands proud of the one under it: panel +1.8 mm, strip and fastener +1 mm.
    for(const s of [-1,1]){const x=s*.030;profile([[-.158,.031],[.072,.031],[.1,.017],[.092,-.014],[-.141,-.017]],.003,polymer,root,s*.0318,.0006);
      for(let z=-.344;z<-.215;z+=.026)plate(.003,.012,.013,x,.007,z,dark);
      plate(.003,.012,.06,s*.0328,.015,-.05,dark);
      fastener(s*.0338,.006,.063);}
    triggerGuard(.033,-.069,.003);
  }else{
    // Long automatic rifle: faceted upper, separate gas tube, slender barrel and swept magazine.
    profile([[-.148,.042],[.107,.042],[.129,.018],[.118,-.047],[.058,-.056],[-.112,-.046],[-.157,-.021]],.064,steel).name="receiver";
    addEjectionPort(root,.034,.022,-.02); // 13.13 audit M75
    profile([[-.347,.027],[-.161,.034],[-.149,-.021],[-.316,-.025],[-.348,-.008]],.048,polymer);
    tube(.012,.243,0,.005,-.448,steel).name="barrel";tube(.007,.151,0,.029,-.388,dark);tube(.017,.042,0,.005,-.566,dark);tube(.011,.007,0,.005,-.591,edge);
    tube(.018,.015,0,.005,-.337,steel);plate(.012,.027,.019,0,.027,-.46,steel);
    profile([[.125,.025],[.272,.018],[.322,-.006],[.319,-.104],[.296,-.105],[.248,-.056],[.138,-.056]],.049,polymer).name="stock";
    // The negative-space underside makes the stock read as a designed skeletal form.
    profile([[.167,-.041],[.264,-.042],[.289,-.088],[.306,-.087],[.282,-.024],[.167,-.02]],.028,dark);
    // 12.63: the stock is the nearest part to the eye at the hip, so it gets the
    // most surface detail: a rubber cheek riser on top and recessed side panels
    // break up what read as one flat slab in the lower-right corner.
    plate(.034,.009,.118,0,.0255,.205,rubber).name='cheek riser';
    for(const x of [-.0262,.0262])profile([[.152,.01],[.255,.006],[.296,-.012],[.296,-.082],[.274,-.083],[.24,-.047],[.158,-.045]],.0026,dark,root,x,.0008);
    plate(.051,.005,.006,0,-.004,.149,edge);
    plate(.054,.11,.019,0,-.044,.327,rubber);
    profile([[.067,-.046],[.112,-.047],[.144,-.147],[.119,-.16],[.081,-.15],[.055,-.08]],.042,polymer);
    magazine.position.set(0,-.06,-.01);
    profile([[-.064,.02],[.009,.015],[.018,-.064],[.043,-.139],[.027,-.162],[-.034,-.157],[-.055,-.093]],.041,dark,magazine);
    profile([[-.037,-.149],[.028,-.153],[.037,-.143],[.039,-.159],[.023,-.174],[-.038,-.168]],.045,steel,magazine);
    for(const x of [-.034,.034]){profile([[-.131,.026],[.084,.026],[.096,.008],[.076,-.024],[-.128,-.024]],.003,dark,root,x,.0005);
      plate(.002,.013,.08,x,.002,-.02,steel);
      for(let z=-.307;z<-.19;z+=.027)plate(.003,.015,.014,x*.75,.01,z,dark);
      fastener(x,.012,.081);
      fastener(x,-.022,-.11);}
    triggerGuard(.028,-.069,.003);
  }
  if(!sheriff){
    // 12.46 controls on the visible (left) side and a rear charging handle, so
    // the hip view reads as a working rifle: selector, magazine release,
    // T-handle, a hand stop ahead of the support hand and a slotted muzzle.
    plate(.004,.009,.032,-.0345,-.011,.07,edge);fastener(-.0345,-.011,.084,.0045);
    // 13.09: on the narrower rifleB receiver the release sits on its side (it stood 1.5 mm off it).
    fastener(phantom?-.0322:-.034,-.031,-.035,.0062);
    plate(.052,.008,.012,0,.05,.121,edge);plate(.012,.007,.034,0,.049,.1,dark);
    plate(.03,.02,.009,0,-.032,phantom?-.336:-.316,polymer);
    if(!phantom)for(let i=0;i<3;i++)plate(.022,.004,.005,0,.023,-.552-i*.011,rubber);
    plate(.026,.009,.34,0,.048,-.087,dark);
    for(let z=-.225;z<.075;z+=.022)plate(.031,.003,.008,0,.055,z,steel);
    // Open, narrow sight posts align with the real crosshair; no housing crosses the aim ray.
    // 13.06 (M29): rifleB's front frame sits 15 mm further forward so its base clears the support index finger.
    const front=phantom?-.345:-.33;
    for(const z of [front,.092])for(const x of [-.035,.035])plate(.0038,.025,.009,x,.1435,z,dark,sights);
    // 12.63: each post now stands on a leg down to the rail / receiver (they
    // floated 8 cm above it). Legs stay at x = ±35 mm, clear of the aim line.
    // 13.06 (M29): the legs reach the blades (they stopped 21 mm short, so the blades floated).
    for(const z of [front,.092])for(const x of [-.035,.035])plate(.0042,.085,.008,x,.0885,z,dark,sights);
    // Each frame stands on a base clamped to the body: the legs sit outside the narrow
    // handguard (top 31 mm, rifleB 36 mm) and on the receiver edge, so without it they hung in the air.
    // With its 3.2 mm bevel each base sinks about 0.3 mm into the surface below it.
    plate(.078,phantom?.0071:.0123,.012,0,phantom?.04245:.03985,front,dark,sights).name='sight base';
    plate(.078,.001,.012,0,.0486,.092,dark,sights).name='sight base';
    for(const x of [-.035,.035])plate(.004,.003,.009,x,.157,front,edge,sights);
    plate(.066,.003,.009,0,.112,front,dark,sights);plate(.066,.003,.009,0,.112,.092,dark,sights);
  }
  const arms=createArms(root,id as 'rifleA'|'rifleB'|'sheriff',geometry,material,surfaces);
  const flash=material(new T.MeshBasicMaterial({color:0xffddb1,transparent:true,opacity:.68,depthWrite:false}));
  const muzzle=mesh(new T.ConeGeometry(.019,sheriff?.065:.085,6),flash);
  muzzle.rotation.x=-Math.PI/2;
  muzzle.position.set(0,sheriff?.031:phantom?.014:.005,sheriff?-.326:phantom?-.637:-.624);
  muzzle.visible=false;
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
      const batch=new T.Mesh(geometry(merged),surface);batch.name='batched static detail';parent.add(batch);
      for(const part of list){parent.remove(part);part.geometry.dispose();}
    }
  }
  return {root,sights,magazine,cylinder,hammer,muzzle,accent,chamberBrass:chamberBrass(cylinder),animate(time,speed,reload,kick,ads){arms.animate(time,speed,reload,kick,ads);},
    animateTrigger:arms.animateTrigger,dispose(){arms.dispose();
    if(!surfaceLibrary)surfaces.dispose();}};
}

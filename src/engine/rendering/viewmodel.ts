import {arsenalAds,arsenalHip} from './ArsenalView';
import type {ArsenalId} from '../../config/arsenal';
import type {WeaponId} from '../types';
import {drawPose,drawStyle} from '../../config/draw';
import {ORIGINAL_SIGHT_LINE} from './WeaponView';
import {formStudyTemplate} from './FormStudyModels';
// A dedicated viewmodel camera keeps weapon projection stable during optical ADS.
export const VIEWMODEL_HFOV=72;
/** Vertical viewmodel FOV in degrees. Screens wider than 16:9 keep the 16:9
 * vertical view (Hor+) so the hands stay on screen on ultrawide monitors;
 * narrower screens keep the 72-degree horizontal view as before. */
export const viewmodelVerticalFov=(aspect:number)=>2*Math.atan(Math.tan(VIEWMODEL_HFOV*Math.PI/360)/Math.min(aspect,16/9))*180/Math.PI;
export const VIEWMODEL_ADS={x:0,y:-.16,z:-.80};
/** 13.11: each original rifle's real-height iron sights put its own sight line on the camera axis
 * (the old tall sight frames shared one height). */
export const ORIGINAL_ADS={rifleA:{x:0,y:-ORIGINAL_SIGHT_LINE.rifleA,z:-.80},rifleB:{x:0,y:-ORIGINAL_SIGHT_LINE.rifleB,z:-.80}} as const;
/** Knife arm placement (fist centre at rest) in the viewmodel camera. */
export const KNIFE_VIEW_ROOT={x:.17,y:-.15,z:-.46} as const;
/** Hip framing (12.46): weapon in the lower-right third with both hands on
 * screen; the firing hand's knuckles sit just above the bottom edge and the
 * support hand is visible on the fore-end (docs/VIEWMODEL_12.46.md).
 * `yaw` turns the muzzle slightly toward the crosshair, `roll` cants the top inward. */
export const VIEWMODEL_HIP:Record<'rifleA'|'rifleB'|'sheriff'|'operator',{x:number;y:number;z:number;yaw:number;roll:number;pitch:number}>={
 // 12.63: rifles sit 4 cm farther out with the muzzle raised 3° (rear lowered),
 // the way shooters frame a hip rifle: the near stock, which filled the
 // lower-right quarter as one flat slab, now drops mostly below the frame.
 rifleA:{x:.2,y:-.118,z:-.62,yaw:.16,roll:.1,pitch:.02},
 rifleB:{x:.2,y:-.118,z:-.62,yaw:.16,roll:.1,pitch:.02},
 // 13.06: pistols sit farther out and a little higher so both gloves of the
 // two-handed hold show at 16:9 (only the knuckle tops did, under the HUD).
 sheriff:{x:.1,y:-.082,z:-.66,yaw:.07,roll:.08,pitch:0},
 operator:{x:.2,y:-.13,z:-.7,yaw:.09,roll:.1,pitch:.03},
};
export function poseViewmodel(id:WeaponId,ads:number,kick:number,equip:number,reload:number,time:number,speed:number,swayX:number,swayY:number,out:{position:{set:(x:number,y:number,z:number)=>unknown};rotation:{set:(x:number,y:number,z:number)=>unknown}}){
 const b=id==='sheriff'?0:ads;
 // Small pace-coupled motion, damped toward zero at the sight plane. Cosmetic only.
 const pace=time*(5+Math.min(speed,5)*1.25),bob=Math.sin(pace)*Math.min(.0035,speed*.0008)*(1-b);
 if(id==='knife'){
  // Held low and to the right so the blade never crosses the crosshair at
  // rest. The draw motion and run pumping live in KnifeView.animate.
  out.position.set(KNIFE_VIEW_ROOT.x-swayX*.6,KNIFE_VIEW_ROOT.y-swayY*.6,KNIFE_VIEW_ROOT.z);
  out.rotation.set(0,0,0);return;
 }
 if(id==='operator'){
  // The long precision rifle is shouldered farther from the projection plane.
  // Its stock stays outside the camera near field without scaling the mesh or
  // changing the gameplay camera, zoom, trajectory or authored hand anatomy.
  const h=VIEWMODEL_HIP.operator,d=drawPose('bolt',1-equip);
  out.position.set(h.x*(1-b)-swayX*.45*(1-b)+d.x,h.y+(-.175-h.y)*b-swayY*.45*(1-b)+bob+d.y,h.z+(-.94-h.z)*b+kick*.028+d.z);
  out.rotation.set(kick*.044-reload*.15+h.pitch*(1-b)+d.pitch,h.yaw*(1-b)+d.yaw,-reload*.35+h.roll*(1-b)+d.roll);return;
 }
 const own=id in VIEWMODEL_HIP,h=own?VIEWMODEL_HIP[id as keyof typeof VIEWMODEL_HIP]:arsenalHip(id as ArsenalId);
 // Arsenal weapons centre their own sight line (low iron sights, ring optics).
 // 13.11: eXiL's FORM STUDY rifles level their own iron sights (notch and post) on the camera axis,
 // and draw with eXiL's Equip clip (RangeRenderer) instead of the built-in draw motion.
 const study=formStudyTemplate(id),levelSights=study?study.ads.pitch*b:0;
 const a=study?{x:0,y:-study.ads.y,z:-.80}:own?(ORIGINAL_ADS[id as keyof typeof ORIGINAL_ADS]??VIEWMODEL_ADS):arsenalAds(id as ArsenalId);
 // Weapon swap: an original draw motion timed to the weapon's equip time.
 const d=drawPose(drawStyle(id),study?1:1-equip);
 out.position.set(h.x*(1-b)-swayX*.55*(1-b)+d.x,h.y+(a.y-h.y)*b-swayY*.55*(1-b)+bob+d.y,h.z+(a.z-h.z)*b+kick*(id==='sheriff'?.068:.023)+d.z);
 out.rotation.set(kick*(id==='sheriff'?.29:.03)*(1-b*.7)-reload*.17+((h as {pitch?:number}).pitch??0)*(1-b)+levelSights+d.pitch,h.yaw*(1-b)+d.yaw,-reload*.44+h.roll*(1-b)+d.roll);
}

/** How far (metres) a magazine drops at the middle of a reload. */
export const RELOAD_MAGAZINE_DROP=.18;
/** The height a viewmodel's magazine group was built at, kept on first use so
 * the reload drop starts from where the model seats it. */
export function magazineRest(magazine:{position:{y:number};userData:Record<string,unknown>}):number{
 if(typeof magazine.userData.restY!=='number')magazine.userData.restY=magazine.position.y;
 return magazine.userData.restY as number;
}
type MagazineGroup={position:{x:number;y:number;z:number};rotation:{x:number};userData:Record<string,unknown>};
/** 13.11: places a magazine for a reload frame: `drop` metres below its seat, tilted `tilt` rad
 * about its front lip (front-top corner, local [y, z]) and shifted `along` metres along the bore. */
export function poseMagazine(magazine:MagazineGroup,drop:number,tilt:number,along:number,lip:readonly [number,number]){
 const restY=magazineRest(magazine);
 if(typeof magazine.userData.restZ!=='number'){magazine.userData.restZ=magazine.position.z;magazine.userData.restTilt=magazine.rotation.x;}
 const restZ=magazine.userData.restZ as number,restTilt=magazine.userData.restTilt as number,c=Math.cos(tilt),s=Math.sin(tilt),[ly,lz]=lip;
 // Keep the lip where it sits at rest: position = rest + lip - R(tilt) * lip.
 magazine.rotation.x=restTilt+tilt;
 magazine.position.y=restY-drop+ly-(ly*c-lz*s);
 magazine.position.z=restZ+along+lz-(ly*s+lz*c);
}

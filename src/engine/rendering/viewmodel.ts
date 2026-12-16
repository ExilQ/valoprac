import {arsenalAds,arsenalHip} from './ArsenalView';
import type {ArsenalId} from '../../config/arsenal';
import type {WeaponId} from '../types';
import {drawPose,drawStyle} from '../../config/draw';
// A dedicated viewmodel camera keeps weapon projection stable during optical ADS.
export const VIEWMODEL_HFOV=72;
/** Vertical viewmodel FOV in degrees. Screens wider than 16:9 keep the 16:9
 * vertical view (Hor+) so the hands stay on screen on ultrawide monitors;
 * screens from 4:3 to 16:9 keep the 72-degree horizontal view as before.
 * 13.13 audit M71: windows narrower than 4:3 keep the 4:3 vertical view and trim the sides. Keeping 72 degrees across
 * grew the view downward (72 degrees tall at 1:1), so the draw began on screen and the reload showed what sits below
 * the frame at 4:3. */
export const VIEWMODEL_MIN_ASPECT=4/3;
export const viewmodelVerticalFov=(aspect:number)=>
 2*Math.atan(Math.tan(VIEWMODEL_HFOV*Math.PI/360)/Math.min(Math.max(aspect,VIEWMODEL_MIN_ASPECT),16/9))*180/Math.PI;
export const VIEWMODEL_ADS={x:0,y:-.16,z:-.80};
/** Knife arm placement (fist centre at rest) in the viewmodel camera. */
export const KNIFE_VIEW_ROOT={x:.17,y:-.15,z:-.46} as const;
/** Hip framing (12.46): weapon in the lower-right third with both hands on
 * screen; the firing hand's knuckles sit just above the bottom edge and the
 * support hand is visible on the fore-end (docs/VIEWMODEL_12.46.md).
 * `yaw` turns the muzzle slightly toward the crosshair, `roll` cants the top inward.
 * 13.13 audit M63: the yaw is small enough that the bore meets the line of sight about 8 m out. At .07-.16 it crossed
 * 1.9-2.9 m out and pointed 4-8 degrees left of the crosshair, so the tracer, drawn from the muzzle to the crosshair,
 * left the barrel at 8-23 degrees on screen. */
export const VIEWMODEL_HIP:Record<'rifleA'|'rifleB'|'sheriff'|'operator',{x:number;y:number;z:number;yaw:number;roll:number;pitch:number}>={
 // 12.63: rifles sit 4 cm farther out with the muzzle raised 3° (rear lowered),
 // the way shooters frame a hip rifle: the near stock, which filled the
 // lower-right quarter as one flat slab, now drops mostly below the frame.
 rifleA:{x:.2,y:-.118,z:-.62,yaw:.03,roll:.1,pitch:.02},
 rifleB:{x:.2,y:-.118,z:-.62,yaw:.03,roll:.1,pitch:.02},
 // 13.06: pistols sit farther out and a little higher so both gloves of the
 // two-handed hold show at 16:9 (only the knuckle tops did, under the HUD).
 sheriff:{x:.1,y:-.082,z:-.66,yaw:.013,roll:.08,pitch:0},
 operator:{x:.2,y:-.13,z:-.7,yaw:.03,roll:.1,pitch:.03},
};
/** 13.13 audit M67: extra start drop (m) of the draw per gun. The shared drop (200 mm, 160 for pistols) left part of
 * every gun but the Bucky on screen in the draw's first frame at 4:3 (a quarter of a pistol, a third of the Sheriff,
 * the rifle sights), so the gun appeared out of nothing instead of rising from below. Each value is what that gun
 * needs at 4:3 (the tallest view) plus 15 mm for the walk bob. */
export const DRAW_START_DROP:Readonly<Partial<Record<WeaponId,number>>>={
 rifleA:.19,rifleB:.19,sheriff:.2,operator:.135,classic:.18,shorty:.145,frenzy:.18,ghost:.18,bandit:.18,stinger:.07,
 spectre:.085,bucky:.07,judge:.08,bulldog:.075,guardian:.075,warden:.085,marshal:.11,outlaw:.155,ares:.11,odin:.12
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
  const h=VIEWMODEL_HIP.operator,d=drawPose('bolt',1-equip,DRAW_START_DROP.operator);
  out.position.set(h.x*(1-b)-swayX*.45*(1-b)+d.x,h.y+(-.175-h.y)*b-swayY*.45*(1-b)+bob+d.y,h.z+(-.94-h.z)*b+kick*.028+d.z);
  out.rotation.set(kick*.044-reload*.15+h.pitch*(1-b)+d.pitch,h.yaw*(1-b)+d.yaw,-reload*.35+h.roll*(1-b)+d.roll);return;
 }
 const own=id in VIEWMODEL_HIP,h=own?VIEWMODEL_HIP[id as keyof typeof VIEWMODEL_HIP]:arsenalHip(id as ArsenalId);
 // Arsenal weapons centre their own sight line (low iron sights, ring optics).
 const a=own?VIEWMODEL_ADS:arsenalAds(id as ArsenalId);
 // Weapon swap: an original draw motion timed to the weapon's equip time.
 const d=drawPose(drawStyle(id),1-equip,DRAW_START_DROP[id]??0);
 // 13.13 audit M65: the Sheriff's own kick is a third of what it was (.29 rad and 68 mm). It dates from before the
 // 12.53 recoil springs, which flip the Sheriff harder than any other gun, and together they snapped it up 15 degrees in
 // one frame (17 at the peak, above the crosshair) and settled over 270 ms. It now peaks at 8.4 degrees after 25 ms.
 out.position.set(h.x*(1-b)-swayX*.55*(1-b)+d.x,h.y+(a.y-h.y)*b-swayY*.55*(1-b)+bob+d.y,h.z+(a.z-h.z)*b+kick*(id==='sheriff'?.035:.023)+d.z);
 out.rotation.set(kick*(id==='sheriff'?.1:.03)*(1-b*.7)-reload*.17+((h as {pitch?:number}).pitch??0)*(1-b)+d.pitch,h.yaw*(1-b)+d.yaw,-reload*.44+h.roll*(1-b)+d.roll);
}

/** 13.13 audit M69: how far a reload has run, over the reload the weapon is running. Round-by-round reloads (Bucky,
 * Marshal) and the Outlaw's one-round reload are shorter than the profile's full reload time; timed against that, the
 * pose ended part-way and snapped back in one frame (up to 24 degrees of roll and a 172 mm magazine jump). */
export function reloadProgress(w:{reloadingUntil:number|null;reloadStarted:number},time:number):number{
 if(w.reloadingUntil===null)return 0;const span=w.reloadingUntil-w.reloadStarted;
 return span>0?Math.min(1,Math.max(0,(time-w.reloadStarted)/span)):0;
}

/** How far (metres) a magazine drops at the middle of a reload. */
export const RELOAD_MAGAZINE_DROP=.18;
/** The height a viewmodel's magazine group was built at, kept on first use so
 * the reload drop starts from where the model seats it. */
export function magazineRest(magazine:{position:{y:number};userData:Record<string,unknown>}):number{
 if(typeof magazine.userData.restY!=='number')magazine.userData.restY=magazine.position.y;
 return magazine.userData.restY as number;
}

import type {WeaponId} from '../types';
// A dedicated viewmodel camera keeps weapon projection stable during optical ADS.
export const VIEWMODEL_HFOV=72;
/** Vertical viewmodel FOV in degrees. Screens wider than 16:9 keep the 16:9
 * vertical view (Hor+) so the hands stay on screen on ultrawide monitors;
 * narrower screens keep the 72-degree horizontal view as before. */
export const viewmodelVerticalFov=(aspect:number)=>2*Math.atan(Math.tan(VIEWMODEL_HFOV*Math.PI/360)/Math.min(aspect,16/9))*180/Math.PI;
export const VIEWMODEL_ADS={x:0,y:-.16,z:-.80};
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
 sheriff:{x:.1,y:-.088,z:-.5,yaw:.07,roll:.08,pitch:0},
 operator:{x:.2,y:-.13,z:-.7,yaw:.09,roll:.1,pitch:.03},
};
export function poseViewmodel(id:WeaponId,ads:number,kick:number,equip:number,reload:number,time:number,speed:number,swayX:number,swayY:number,out:{position:{set:(x:number,y:number,z:number)=>unknown};rotation:{set:(x:number,y:number,z:number)=>unknown}}){
 const b=id==='sheriff'?0:ads,lower=equip*equip*(3-2*equip);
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
  const h=VIEWMODEL_HIP.operator;
  out.position.set(h.x*(1-b)-swayX*.45*(1-b),h.y+(-.175-h.y)*b-swayY*.45*(1-b)+bob-lower*.3,h.z+(-.94-h.z)*b+kick*.028);
  out.rotation.set(kick*.044-reload*.15+lower*.65+h.pitch*(1-b),h.yaw*(1-b),-reload*.35+h.roll*(1-b));return;
 }
 const h=VIEWMODEL_HIP[id];
 out.position.set(h.x*(1-b)-swayX*.55*(1-b),h.y+(VIEWMODEL_ADS.y-h.y)*b-swayY*.55*(1-b)+bob-lower*.3,h.z+(VIEWMODEL_ADS.z-h.z)*b+kick*(id==='sheriff'?.068:.023));
 out.rotation.set(kick*(id==='sheriff'?.29:.03)*(1-b*.7)-reload*.17+lower*.65+h.pitch*(1-b),h.yaw*(1-b),-reload*.44+h.roll*(1-b));
}

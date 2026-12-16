import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel,VIEWMODEL_HFOV} from '../engine/rendering/viewmodel';

// 13.13 model audit (M63): at the hip the bore points at the crosshair. The hip yaw (.07-.16 rad) made every barrel
// cross the line of sight 1.9-2.9 m in front of the camera and point 3.6-8.3 degrees left of the crosshair at 20 m.
// The player's tracer is drawn from the muzzle's screen position to the crosshair, so on screen it left the barrel
// at 8-23 degrees (22.5 on the rifles). The yaw now meets the line of sight about 8 m out: 1-6 degrees.
const F=640/Math.tan(VIEWMODEL_HFOV/2*Math.PI/180);
function hip(id:typeof ALL_GUNS[number]){
 const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m);
 const out={position:new T.Vector3(),rotation:new T.Euler()};poseViewmodel(id,0,0,0,0,0,0,0,0,out as never);
 v.root.position.copy(out.position);v.root.rotation.copy(out.rotation);v.root.updateMatrixWorld(true);
 const m=v.muzzle.getWorldPosition(new T.Vector3()),dir=new T.Vector3(0,0,-1).applyQuaternion(v.root.quaternion);
 // Where the bore crosses the vertical plane of the line of sight, and the screen angle between the barrel and the tracer.
 const cross=-(m.z+dir.z*(-m.x/dir.x));
 const sx=640+F*m.x/-m.z,sy=360-F*m.y/-m.z,vx=640+F*dir.x/-dir.z,vy=360-F*dir.y/-dir.z;
 const kink=Math.abs(((Math.atan2(vy-sy,vx-sx)-Math.atan2(360-sy,640-sx))*180/Math.PI+540)%360-180);
 return {cross,kink,sx};
}
describe('M63 the hip bore points at the crosshair',()=>{
 for(const id of ALL_GUNS)it(id,()=>{const {cross,kink,sx}=hip(id);
  expect(cross,`${id} crosses the line of sight at ${cross.toFixed(2)} m`).toBeGreaterThan(5);
  expect(kink,`${id} tracer leaves the barrel at ${kink.toFixed(1)} degrees`).toBeLessThan(7);
  expect(sx).toBeGreaterThan(640);expect(sx).toBeLessThan(900);});
});

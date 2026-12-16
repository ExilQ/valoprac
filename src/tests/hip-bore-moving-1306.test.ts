import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel,VIEWMODEL_HFOV} from '../engine/rendering/viewmodel';
import {ViewmodelMotion} from '../engine/rendering/viewmodelMotion';

// 13.13 model audit M64 (guard, no defect): running and strafing at full speed keep the hip bore on the crosshair.
// The bob and strafe shift move the gun sideways and roll it, but turn it by nothing, so the screen angle between
// the barrel and the tracer grows by at most 0.8 degrees over the M63 rest pose and the bore still meets the line of
// sight 6.5-9 m out. Only turning trails the gun (by design), which this guard leaves out.
const F=640/Math.tan(VIEWMODEL_HFOV/2*Math.PI/180);
function bore(v:{root:T.Object3D;muzzle:T.Object3D}){
 const m=v.muzzle.getWorldPosition(new T.Vector3()),dir=new T.Vector3(0,0,-1).applyQuaternion(v.root.getWorldQuaternion(new T.Quaternion()));
 const sx=640+F*m.x/-m.z,sy=360-F*m.y/-m.z,vx=640+F*dir.x/-dir.z,vy=360-F*dir.y/-dir.z;
 return {cross:-(m.z+dir.z*(-m.x/dir.x)),kink:Math.abs(((Math.atan2(vy-sy,vx-sx)-Math.atan2(360-sy,640-sx))*180/Math.PI+540)%360-180)};
}
const runs={forward:{x:0,z:-5.4},right:{x:5.4,z:0},left:{x:-5.4,z:0}};
describe('M64 the hip bore while running and strafing',()=>{
 for(const id of ALL_GUNS)it(id,()=>{
  const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m);
  const pose={position:new T.Vector3(),rotation:new T.Euler()};poseViewmodel(id,0,0,0,0,0,0,0,0,pose as never);
  const place=(o?:{x:number;y:number;z:number;pitch:number;yaw:number;roll:number})=>{
   v.root.position.copy(pose.position);v.root.rotation.copy(pose.rotation);
   if(o){v.root.position.add(new T.Vector3(o.x,o.y,o.z));v.root.rotation.set(pose.rotation.x+o.pitch,pose.rotation.y+o.yaw,pose.rotation.z+o.roll);}
   v.root.updateMatrixWorld(true);return bore(v);};
  const rest=place();
  for(const [name,vel] of Object.entries(runs)){const motion=new ViewmodelMotion();let moved=0;
   for(let i=0;i<180;i++){const o=motion.update({dt:1/60,yaw:0,pitch:0,velocity:{x:vel.x,y:0,z:vel.z},grounded:true,crouch:0,ads:0});
    moved=Math.max(moved,Math.hypot(o.x,o.y));if(i<30)continue;const b=place(o);
    expect(b.kink-rest.kink,`${id} ${name}: tracer leaves the barrel at ${b.kink.toFixed(1)} degrees`).toBeLessThan(1.5);
    expect(b.cross,`${id} ${name}: bore crosses the line of sight at ${b.cross.toFixed(2)} m`).toBeGreaterThan(5);}
   expect(moved,`${id} ${name}: the gun bobs`).toBeGreaterThan(.004);}
 });
});

import * as T from 'three';
import type {WeaponId} from '../types';
import {cycleBack} from '../../config/draw';
import {surfaceHeight,type Obstacle} from '../collision/environment';

/**
 * 13.13 audit M75: spent cases leave each gun from its own ejection port.
 *
 * The renderer threw every case from one point fixed to the world camera, 16 cm right and 12 cm under the eye, so it
 * started under the gun, the arm and the ammo panel, 180 px from a rifle's port and 370 px from a pistol's, and every
 * gun but the Sheriff threw one on each shot, the break-action Shorty and Outlaw included. Each model now carries an
 * empty node named EJECTION_PORT where its port is (on the slide of a slide pistol, so it rides the slide), the case
 * is drawn with the viewmodel, and it leaves when the gun's action opens.
 */
export const EJECTION_PORT='ejection port';
export type EjectTiming='shot'|'stroke'|'none';
/** When a gun throws its case: on the shot (gas, blowback, slide), at the back of a hand-worked stroke (pump and
 * bolt), or not at all (the revolver keeps its cases; the break actions extract them on reload). */
export function ejectTiming(id:WeaponId):EjectTiming{
 if(id==='sheriff'||id==='shorty'||id==='outlaw')return 'none';
 if(id==='bucky'||id==='marshal'||id==='operator')return 'stroke';
 return 'shot';
}
/** Bolt progress at which the Operator's bolt is fully back (its pull holds from .42 to .58). */
export const OPERATOR_BOLT_BACK=.5;
/** Whether the hand-worked stroke reached the back of its travel between two frames. */
export function strokeOpened(id:WeaponId,before:{sinceShot:number;bolt:number},now:{sinceShot:number;bolt:number}){
 if(id==='operator')return before.bolt<OPERATOR_BOLT_BACK&&now.bolt>=OPERATOR_BOLT_BACK;
 const back=cycleBack(id);return back!==null&&before.sinceShot<back&&now.sinceShot>=back;
}
export function ejectionPort(root:T.Object3D){
 let port:T.Object3D|undefined;root.traverse(o=>{if(o.name===EJECTION_PORT&&!port)port=o;});return port;
}
/** A new port node at (x, y, z) on parent. */
export function addEjectionPort(parent:T.Object3D,x:number,y:number,z:number){
 const port=new T.Object3D();port.name=EJECTION_PORT;port.position.set(x,y,z);parent.add(port);return port;
}
const quaternion=new T.Quaternion();
/** Start a case at the port, thrown right, up and a little back in the gun's own frame; variation is 0..1. */
export function launchCase(port:T.Object3D,position:T.Vector3,velocity:T.Vector3,variation=0){
 port.updateWorldMatrix(true,false);port.getWorldPosition(position);
 velocity.set(1.3+variation*.3,1+variation*.25,.35).applyQuaternion(port.getWorldQuaternion(quaternion));
}
/** Case radius and length (m) by the round a gun fires: pistol, rifle, full-power rifle, shotgun shell. */
export function caseSize(id:WeaponId):readonly [radius:number,length:number]{
 if(id==='sheriff')return [.0058,.033];
 if(id==='classic'||id==='frenzy'||id==='ghost'||id==='bandit')return [.0049,.019];
 if(id==='bucky'||id==='judge')return [.0105,.06];
 if(id==='operator'||id==='marshal')return [.0068,.065];
 return [.006,.045];
}
/** The renderer's case mesh is a cylinder of radius CASE_MESH[0] and length CASE_MESH[1]. */
export const CASE_MESH=[.008,.03] as const;
/**
 * 13.13 audit M76: a case flies in the world, not with the view.
 *
 * M75 drew the case with the viewmodel and moved it in the viewmodel's frame, which is the view itself: a turn or a
 * step during its 0.8 s flight carried the case with the view, and gravity pulled it towards the bottom of the screen,
 * so with the view pitched 60 degrees down a case fell forward along the floor. The case now leaves the port into the
 * world scene. Its start is the port's place on screen at the port's own depth (the viewmodel is drawn with a
 * narrower lens than the world), its throw turns with the view and adds the shooter's own velocity, and from then on
 * it falls along the world's down.
 */
const lens=new T.Vector3();
export function caseIntoWorld(position:T.Vector3,velocity:T.Vector3,viewmodelFov:number,camera:T.PerspectiveCamera,carried?:{x:number;y:number;z:number}){
 const scale=Math.tan(camera.fov*Math.PI/360)/Math.tan(viewmodelFov*Math.PI/360);
 camera.updateMatrixWorld();
 position.set(position.x*scale,position.y*scale,position.z).applyMatrix4(camera.matrixWorld);
 velocity.applyQuaternion(camera.getWorldQuaternion(quaternion));
 if(carried)velocity.add(lens.set(carried.x,carried.y,carried.z));
}
/** World gravity on a flying case (m/s2). */
export const CASE_GRAVITY=9.8;
/**
 * 13.13 audit M77: a case lands, bounces and rests on what it falls on.
 *
 * M76 let the case fall in the world, but nothing stopped it: standing at 1.6 m it reached the floor 0.65 s after the
 * shot and spent its last 0.16 s under it, 0.92 m deep at most, and crouched looking down it spent 0.35 s under the
 * floor and sank 1.87 m. A case also flew through walls and crates. It now lands on the floor (y = 0) or on the top
 * of a crate, deck or ramp under it, bounces at a third of its fall speed with half its slide, and rests once the
 * bounce is small; a wall or a crate's side throws it back. It stays 1.5 s so the landing shows.
 */
export const CASE_LIFETIME=1.5;
/** Shells in the renderer's pool: the fastest gun (16 rounds/s) fires 24 in one CASE_LIFETIME. */
export const CASE_POOL=32;
/** Fall speed (m/s) under which a landing case stops bouncing and rests. */
export const CASE_REST_SPEED=.6;
const CASE_BOUNCE=.3,CASE_SLIDE=.5,CASE_WALL=.35;
/**
 * Move a case by one frame: gravity, then the floor and the obstacles. radius is the case's radius, so a resting case
 * lies on its side. Returns true once the case rests; its velocity is then zero.
 */
export function stepCase(position:T.Vector3,velocity:T.Vector3,dt:number,obstacles:readonly Obstacle[],radius:number){
 if(dt<=0)return false;
 const px=position.x,py=position.y,pz=position.z;
 velocity.y-=CASE_GRAVITY*dt;position.addScaledVector(velocity,dt);
 let floor=0;
 for(const o of obstacles){const b=o.box;
  const inside=(x:number,z:number)=>x>b.min.x-radius&&x<b.max.x+radius&&z>b.min.z-radius&&z<b.max.z+radius;
  if(!inside(position.x,position.z)||position.y+radius<=b.min.y)continue;
  const clamp=(x:number,z:number)=>surfaceHeight(o,Math.min(b.max.x,Math.max(b.min.x,x)),Math.min(b.max.z,Math.max(b.min.z,z)));
  const top=clamp(position.x,position.z);
  if(position.y-radius>=top)continue;
  const was=inside(px,pz);
  // Already in the box before this frame (thrown from inside a wall): let it leave.
  if(was&&py-radius<clamp(px,pz)-.02)continue;
  // Above the top before this frame: it lands on the top.
  if(py-radius>=clamp(px,pz)-.02){floor=Math.max(floor,top);continue;}
  // Through a side: undo the crossing and throw the case back.
  if(px<=b.min.x-radius||px>=b.max.x+radius){position.x=px;velocity.x*=-CASE_WALL;}
  if(pz<=b.min.z-radius||pz>=b.max.z+radius){position.z=pz;velocity.z*=-CASE_WALL;}
 }
 if(position.y-radius>floor)return false;
 position.y=floor+radius;
 if(velocity.y<0){const fall=-velocity.y;velocity.y=fall*CASE_BOUNCE;velocity.x*=CASE_SLIDE;velocity.z*=CASE_SLIDE;
  if(fall*CASE_BOUNCE<CASE_REST_SPEED){velocity.set(0,0,0);return true;}}
 return false;
}
/**
 * 13.13 audit M78: the Sheriff's spent cases fall out of its cylinder on reload.
 *
 * The cylinder swings out of the frame at the middle of a reload, but nothing left it: the six brass heads stayed in
 * their chambers and no case fell, so a reload after three shots looked like a reload after none. The cylinder now
 * carries a node at each chamber's mouth on its rear face; when it stands fully out, one case per round fired since
 * the last reload slides out of its chamber backwards and falls in the world like any other case.
 */
export const CYLINDER_CHAMBER='cylinder chamber';
/** Reload progress at which the swung-out cylinder stands furthest out (the reload pose is sin(progress * pi)). */
export const CYLINDER_OUT=.5;
export function addCylinderChambers(cylinder:T.Object3D,radius:number,z:number,count=6){
 for(let i=0;i<count;i++){const a=i*Math.PI*2/count,node=new T.Object3D();node.name=CYLINDER_CHAMBER;node.userData.chamber=i;
  node.position.set(Math.sin(a)*radius,Math.cos(a)*radius,z);cylinder.add(node);}
}
export function cylinderChambers(root:T.Object3D){
 const out:T.Object3D[]=[];root.traverse(o=>{if(o.name===CYLINDER_CHAMBER)out.push(o);});
 return out.sort((a,b)=>(a.userData.chamber as number)-(b.userData.chamber as number));
}
/** Whether the reload reached the point where the cylinder stands out between two frames. */
export function cylinderOpened(before:number,now:number){return before<CYLINDER_OUT&&now>=CYLINDER_OUT;}
/** Spent cases in the cylinder: one per round fired since the last reload, at most one per chamber. */
export function spentChambers(magazineShot:number,chambers=6){return Math.max(0,Math.min(chambers,Math.floor(magazineShot)));}
/** 13.13 audit M79: the brass head drawn in each chamber's mouth. The cases leave at CYLINDER_OUT, so the spent
 * chambers stand empty until the reload loads them at CYLINDER_LOAD, while the cylinder is still swung out. */
export const CHAMBER_BRASS='chamber brass';
export const CYLINDER_LOAD=.75;
export function markChamberBrass(brass:T.Object3D,chamber:number){brass.name=CHAMBER_BRASS;brass.userData.chamber=chamber;}
export function chamberBrass(root:T.Object3D){
 const out:T.Object3D[]=[];root.traverse(o=>{if(o.name===CHAMBER_BRASS)out.push(o);});
 return out.sort((a,b)=>(a.userData.chamber as number)-(b.userData.chamber as number));
}
/** Whether chamber i shows a round: a spent chamber is empty from the case drop until the load. */
export function chamberHoldsRound(chamber:number,spent:number,reload:number){return !(chamber<spent&&reload>=CYLINDER_OUT&&reload<CYLINDER_LOAD);}
/** Start a case at a chamber's mouth, sliding out backwards along the cylinder's axis; variation is 0..1. */
export function dropCase(chamber:T.Object3D,position:T.Vector3,velocity:T.Vector3,variation=0){
 chamber.updateWorldMatrix(true,false);chamber.getWorldPosition(position);
 velocity.set((variation-.5)*.12,-.08,.5+variation*.25).applyQuaternion(chamber.getWorldQuaternion(quaternion));
}

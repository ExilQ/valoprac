import * as T from 'three';
import type {WeaponId} from '../types';
import {cycleBack} from '../../config/draw';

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
 if(id==='classic'||id==='frenzy'||id==='ghost'||id==='bandit')return [.0049,.019];
 if(id==='bucky'||id==='judge')return [.0105,.06];
 if(id==='operator'||id==='marshal')return [.0068,.065];
 return [.006,.045];
}
/** The renderer's case mesh is a cylinder of radius CASE_MESH[0] and length CASE_MESH[1]. */
export const CASE_MESH=[.008,.03] as const;

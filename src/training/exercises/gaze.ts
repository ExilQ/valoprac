import type {Vec3} from '../../engine/types';

/** Where a view looks, and how far (degrees) it is turned from something. Shared by the flash exercise and the flash rounds. */
export const DEG=180/Math.PI;
export function direction(yaw:number,pitch:number):Vec3{return{x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)};}
export const angleDegrees=(a:Vec3,b:Vec3)=>Math.acos(Math.max(-1,Math.min(1,a.x*b.x+a.y*b.y+a.z*b.z)))*DEG;

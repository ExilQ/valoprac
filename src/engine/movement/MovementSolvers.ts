import type {Vector3} from 'three';
import * as engine from '@vwe/physics';
import type {MovementPhysicsProfile} from '../../config/movement';

// 13.13: the movement solvers live in VWE-physics (packages/vwe-physics). These
// keep valoprac's signatures and read the global Math (HOST_MATH_LIB), which the
// simulation swaps per math mode.
export type WishMovement=engine.WishMovement;
type P=MovementPhysicsProfile;
const m=engine.HOST_MATH_LIB;
export const wishMovement=(forward:number,side:number,yaw:number,maxSpeed:number,modifier:number)=>engine.wishMovement(m,forward,side,yaw,maxSpeed,modifier);
export const friction=(v:Vector3,dt:number,coefficient:number,stopSpeed=0,constant=0)=>engine.friction(m,v,dt,coefficient,stopSpeed,constant);
export const solveGroundMovement=(v:Vector3,w:WishMovement,p:P,dt:number)=>engine.solveGroundMovement(m,v,w,p,dt);
export const steerTacticalAir=(v:Vector3,w:WishMovement,p:P,dt:number,out:Vector3,takeoffCap:number|null,diagonalStrafe=0,runSpeed=0,capScale=1)=>
 engine.steerTacticalAir(m,v,w,p,dt,out,takeoffCap,diagonalStrafe,runSpeed,capScale);
export const steerUnrealAir=(v:Vector3,w:WishMovement,p:P,dt:number,out:Vector3,takeoffCap:number|null,diagonalStrafe=0,runSpeed=0,capScale=1)=>
 engine.steerUnrealAir(m,v,w,p,dt,out,takeoffCap,diagonalStrafe,runSpeed,capScale);
export const solveAirMovement=(v:Vector3,w:WishMovement,p:P,dt:number,out:Vector3,airSpeedCap:number|null=null)=>engine.solveAirMovement(m,v,w,p,dt,out,airSpeedCap);
export const limitContactSpeed=(v:Vector3,limit:number|null)=>engine.limitContactSpeed(m,v,limit);
export const landingRetention=engine.landingRetention;

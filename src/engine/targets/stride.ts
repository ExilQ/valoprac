import {CURRENT_SIMULATION_RULES} from '../simulation/rules';
import {Movement} from '../movement/Movement';
import {solveGroundMovement} from '../movement/MovementSolvers';
import type {Vector3} from 'three';
import {approachVelocity} from './locomotion';

/** The player's ground movement (acceleration, letting go, counter-strafing) at the current rules. */
const player=(()=>{const m=new Movement();m.setSimulationRules(CURRENT_SIMULATION_RULES);return m.profile;})();
const wish={x:0,z:0,amount:0,speed:0};
/**
 * One tick toward a wished velocity for training targets (range, hearing, angle and fundamentals courses).
 * `asPlayer` (footwork rules): with the player's own solver. Before, each axis reversed at 45 m/s2 and sped up at
 * 38 m/s2, about twice what a player can do.
 */
export function stride(v:Vector3,x:number,z:number,dt:number,asPlayer:boolean){
  if(!asPlayer){v.x=approachVelocity(v.x,x,dt);v.z=approachVelocity(v.z,z,dt);return;}
  const speed=Math.sqrt(x*x+z*z);
  wish.amount=speed>1e-9?1:0;wish.speed=speed;wish.x=speed>1e-9?x/speed:0;wish.z=speed>1e-9?z/speed:0;
  solveGroundMovement(v,wish,player,dt);
}
/** Braking (m/s2) that a stop on a point is planned with: what letting go of the keys always reaches. */
export const strideBraking=(asPlayer:boolean)=>asPlayer?player.groundDeceleration:20;

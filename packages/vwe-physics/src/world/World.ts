import type {Obstacle} from './obstacle';
import {registerStaticObstacles,type StaticBroadphase} from './broadphase';
import {Movement} from '../movement/Movement';
import {MOVEMENT,type MovementProfile} from '../config/movement';
import {PORTABLE_MATH_LIB,type MathLib} from '../math/mathlib';
import {CURRENT_SIMULATION_RULES,type SimulationRulesId} from '../rules';
/** A static level: its obstacles (indexed once by the broadphase), the ruleset
 * and the math library every body in it uses. */
export class World {
 readonly broadphase:StaticBroadphase;
 constructor(readonly obstacles:readonly Obstacle[],readonly rules:SimulationRulesId=CURRENT_SIMULATION_RULES,readonly math:MathLib=PORTABLE_MATH_LIB){
  this.broadphase=registerStaticObstacles(obstacles);
 }
 /** Re-index after editing obstacle boxes. Material changes need no rebuild. */
 rebuild(){return registerStaticObstacles(this.obstacles);}
 /** A movement body in this world with this world's rules and math. */
 createBody(profile:MovementProfile={...MOVEMENT}){const body=new Movement(profile,this.obstacles,this.math);body.setSimulationRules(this.rules);return body;}
}

import type {Obstacle} from './obstacle';
import {registerStaticObstacles,type StaticBroadphase} from './broadphase';
import {Movement} from '../movement/Movement';
import {MOVEMENT,type MovementProfile} from '../config/movement';
import {PORTABLE_MATH_LIB,type MathLib} from '../math/mathlib';
import type {Ray} from '../math/ray';
import type {Vec3,Vec3Like} from '../math/vec3';
import {nearestEnvironmentHit} from './queries';
import {standingSpace,visibleBetween} from './space';
import {groundNear,type GroundOptions} from '../nav/ground';
import {localRoute,walkSegment,type WalkSpace} from '../nav/localRoute';
import {NavGrid} from '../nav/NavGrid';
import {sceneObstacles} from '../scene/build';
import type {Scene} from '../scene/scene';
import {CURRENT_SIMULATION_RULES,type SimulationRulesId} from '../rules';
/** A static level: its obstacles (indexed once by the broadphase), the ruleset
 * and the math library every body in it uses. */
export class World {
 readonly broadphase:StaticBroadphase;
 constructor(readonly obstacles:readonly Obstacle[],readonly rules:SimulationRulesId=CURRENT_SIMULATION_RULES,readonly math:MathLib=PORTABLE_MATH_LIB){
  this.broadphase=registerStaticObstacles(obstacles);
 }
 /** The static map of a scene. */
 static fromScene(scene:Scene,rules?:SimulationRulesId,math?:MathLib){return new World(sceneObstacles(scene),rules,math);}
 /** Re-index after editing obstacle boxes. Material changes need no rebuild. */
 rebuild(){return registerStaticObstacles(this.obstacles);}
 /** A movement body in this world with this world's rules and math. */
 createBody(profile:MovementProfile={...MOVEMENT}){const body=new Movement(profile,this.obstacles,this.math);body.setSimulationRules(this.rules);return body;}
 /** Room for an upright body with its feet at `p`. */
 fits(p:Vec3Like,radius?:number,height?:number){return standingSpace(this.obstacles,p,radius,height);}
 /** Nothing that blocks sight lies between two points. */
 sees(a:Vec3Like,b:Vec3Like){return visibleBetween(this.obstacles,a,b,this.rules);}
 /** Distance to the first solid or the floor along a unit ray, Infinity when there is none; `out` gets the point. */
 hit(ray:Ray,max:number,out:Vec3){return nearestEnvironmentHit(ray,max,out,this.obstacles);}
 /** The floor a body at height `y` can step onto at (x, z), or null. */
 ground(x:number,z:number,y:number,options?:GroundOptions){return groundNear(this.obstacles,x,z,y,options);}
 private walk(options?:GroundOptions):WalkSpace{return{obstacles:this.obstacles,math:this.math,ground:(x,z,y)=>groundNear(this.obstacles,x,z,y,options)};}
 /** The feet along a straight walk, or null when it is not walkable. */
 walkable(a:Vec3Like,b:Vec3Like,options?:GroundOptions){return walkSegment(this.walk(options),a,b);}
 /** A way of a few metres around nearby corners, or null. */
 route(a:Vec3Like,b:Vec3Like,options?:GroundOptions){return localRoute(this.walk(options),a,b);}
 /** A walking grid of everything reachable from `start` inside bounds [x, z, width, depth]. Build it once per map. */
 navigation(bounds:readonly number[],start:Vec3Like){return new NavGrid(this.obstacles,bounds,start);}
}

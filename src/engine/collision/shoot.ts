import * as engine from '@vwe/physics';
import type {Ray,Vector3} from 'three';
import type {HitZone} from '../types';
import type {Target} from '../targets/Target';
import {ENVIRONMENT,type Obstacle} from './environment';
import {poseForTarget,type RenderedTargetFrame} from './RenderedTargets';
import {WEAPONS,type WeaponProfile} from '../../config/weapons';
import type {PenetrationSegment} from './Ballistics';
import {LEGACY_SIMULATION_RULES,worldRulesFor,type SimulationRulesId} from '../simulation/rules';

// VWE 11.4: who a shot hits is decided by the engine (ballistics/shot.ts, characters/posedCharacter.ts). This hands it
// the targets in the pose they were drawn in and writes the answer back in the game's own types.
export interface HitResult {zone:HitZone;target:Target|null;point:Vector3;distance:number;penetrationScale?:number;penetratedLayers?:number;segments?:PenetrationSegment[];stopReason?:string}
class Posed implements engine.ShotTarget {
  target!:Target;frame:RenderedTargetFrame|undefined;
  intersect(ray:engine.Ray,out:engine.Vec3){
    const {target,frame}=this;if(!target.enabled||!target.active)return null;
    if(!frame)return target.intersect(ray,out);
    const pose=poseForTarget(target,frame);return pose?target.intersect(ray,out,pose.matrices):null;
  }
}
const pool:Posed[]=[],line=new engine.Ray(),result=engine.emptyHit<Posed>();
/** One reused entry per target, so a shot makes no garbage of its own. */
function pose(targets:readonly Target[],frame:RenderedTargetFrame|undefined){
  while(pool.length<targets.length)pool.push(new Posed());pool.length=targets.length;
  for(let i=0;i<targets.length;i++){pool[i].target=targets[i];pool[i].frame=frame;}
  return pool;
}
function write(out:HitResult){
  const p=result.point;out.zone=result.zone as HitZone;out.target=result.target?.target??null;out.point.set(p.x,p.y,p.z);out.distance=result.distance;
  out.penetrationScale=result.penetrationScale;out.penetratedLayers=result.penetratedLayers;out.segments=result.segments;out.stopReason=result.stopReason;
  return out;
}
/** The nearest of the world and the targets; no penetration. */
export function castShot(ray:Ray,targets:Target[],out:HitResult,obstacles:Obstacle[]=ENVIRONMENT,frame?:RenderedTargetFrame){
  engine.castShot(line.set(ray.origin,ray.direction),pose(targets,frame),result,obstacles);return write(out);
}
/** A weapon's shot: the closest body at the drawn pose, then the walls decide whether the bullet reaches it.
 * Direct callers keep their defaults; simulations select rules explicitly. */
export function castWeaponShot(ray:Ray,targets:Target[],out:HitResult,profile:WeaponProfile,obstacles:Obstacle[]=ENVIRONMENT,frame?:RenderedTargetFrame,
  rules:SimulationRulesId=LEGACY_SIMULATION_RULES){
  engine.castWeaponShot(line.set(ray.origin,ray.direction),pose(targets,frame),result,profile.penetration??'medium',obstacles,worldRulesFor(rules),engine.HOST_MATH_LIB);
  return write(out);
}
/** Compatibility entry: Operator now follows the same material traversal. */
export function castOperatorShot(ray:Ray,targets:Target[],out:HitResult,obstacles:Obstacle[]=ENVIRONMENT,frame?:RenderedTargetFrame,
  rules:SimulationRulesId=LEGACY_SIMULATION_RULES){
  return castWeaponShot(ray,targets,out,WEAPONS.operator,obstacles,frame,rules);
}

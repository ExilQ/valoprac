import {Vec3} from '../math/vec3';
import type {Ray} from '../math/ray';
import {PORTABLE_MATH_LIB,type MathLib} from '../math/mathlib';
import type {Obstacle} from '../world/obstacle';
import {nearestEnvironmentHit} from '../world/queries';
import {traceBallisticRay,type HitZone,type PenetrationSegment} from './ballistics';
import {LEGACY_SIMULATION_RULES,type SimulationRulesId} from '../rules';
import type {PenetrationClass} from '../config/surfaces';
/** Anything a shot can hit besides the static world (players, bots, targets).
 * intersect writes the hit point to `out` and returns the ray distance and zone,
 * or null for a miss. Inactive targets should return null. */
export interface ShotTarget {intersect(ray:Ray,out:Vec3):{distance:number;zone:HitZone}|null;}
export interface HitResult<T extends ShotTarget=ShotTarget> {zone:HitZone;target:T|null;point:Vec3;distance:number;penetrationScale:number;penetratedLayers:number;segments:PenetrationSegment[];stopReason?:string;}
export const emptyHit=<T extends ShotTarget>():HitResult<T>=>({zone:'miss',target:null,point:new Vec3(),distance:0,penetrationScale:1,penetratedLayers:0,segments:[]});
const environmentPoint=new Vec3(),targetPoint=new Vec3(),selectedPoint=new Vec3();
const selectedTarget={zone:'miss' as HitZone,distance:0,point:selectedPoint};
/** Opaque shot: the nearest of the world and the targets, no penetration. */
export function castShot<T extends ShotTarget>(ray:Ray,targets:readonly T[],out:HitResult<T>,obstacles:readonly Obstacle[],range=150):HitResult<T>{
 out.penetrationScale=1;out.penetratedLayers=0;out.segments=[];out.stopReason=undefined;
 const wallDistance=nearestEnvironmentHit(ray,range,environmentPoint,obstacles);
 out.zone=Number.isFinite(wallDistance)?'wall':'miss';out.target=null;out.distance=Number.isFinite(wallDistance)?wallDistance:range;
 out.point.copy(ray.direction).multiplyScalar(out.distance).add(ray.origin);
 for(const target of targets){const hit=target.intersect(ray,targetPoint);
  if(hit&&hit.distance<out.distance){out.zone=hit.zone;out.target=target;out.point.copy(targetPoint);out.distance=hit.distance;}}
 return out;
}
/** Weapon shot with material penetration: the closest target is found first,
 * then the wall traversal decides whether the bullet reaches it and with what damage scale. */
export function castWeaponShot<T extends ShotTarget>(ray:Ray,targets:readonly T[],out:HitResult<T>,penetration:PenetrationClass,obstacles:readonly Obstacle[],rules:SimulationRulesId=LEGACY_SIMULATION_RULES,m:MathLib=PORTABLE_MATH_LIB,range=150):HitResult<T>{
 let nearest=range,zone:HitZone='miss',selected:T|null=null;const point=selectedPoint;
 for(const target of targets){const hit=target.intersect(ray,targetPoint);if(hit&&hit.distance<nearest){nearest=hit.distance;zone=hit.zone;selected=target;point.copy(targetPoint);}}
 // The trace reads the target and never keeps it, so one record is reused.
 if(selected){selectedTarget.zone=zone;selectedTarget.distance=nearest;}
 const trace=traceBallisticRay(ray,penetration,selected?selectedTarget:null,obstacles,range,rules,m);
 out.zone=trace.zone;out.target=trace.zone==='wall'||trace.zone==='miss'?null:selected;out.point.copy(trace.point);out.distance=trace.distance;
 out.penetrationScale=trace.damageScale;out.penetratedLayers=trace.penetratedLayers;out.segments=trace.segments;out.stopReason=trace.stopReason;
 return out;
}

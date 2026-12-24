import {Vector3,type Ray} from 'three';
import * as engine from '@vwe/physics';
import type {WeaponProfile} from '../../config/weapons';
import type {HitZone} from '../types';
import {ENVIRONMENT,type Obstacle} from './environment';
import {LEGACY_SIMULATION_RULES,worldRulesFor,type SimulationRulesId} from '../simulation/rules';

// 13.13: ballistic tracing runs on VWE-physics (packages/vwe-physics). These keep
// valoprac's signatures, read the global Math (HOST_MATH_LIB) and hand back
// three.js vectors where valoprac had them: replay checksums serialize a
// Vector3 as an array, so the hit point stays a Vector3.
export type {PenetrationSegment} from '@vwe/physics';
export interface BallisticTarget extends engine.BallisticTarget {zone:HitZone;}
export interface BallisticTrace extends Omit<engine.BallisticTrace,'zone'|'point'> {zone:HitZone;point:Vector3;}
type Interval=NonNullable<ReturnType<typeof engine.obstacleRayInterval>>;

export function obstacleRayInterval(ray:Ray,obstacle:Obstacle,index=0,rules:SimulationRulesId=LEGACY_SIMULATION_RULES){
 const hit=engine.obstacleRayInterval(ray,obstacle,index,worldRulesFor(rules));if(!hit)return null;
 const {normalIn:a,normalOut:b}=hit;
 return{...hit,normalIn:new Vector3(a.x,a.y,a.z),normalOut:new Vector3(b.x,b.y,b.z)} as Omit<Interval,'normalIn'|'normalOut'>&{normalIn:Vector3;normalOut:Vector3};
}
export function traceBallisticRay(ray:Ray,profile:WeaponProfile,target:BallisticTarget|null,obstacles:Obstacle[]=ENVIRONMENT,maxDistance=150,
 rules:SimulationRulesId=LEGACY_SIMULATION_RULES):BallisticTrace{
 const trace=engine.traceBallisticRay(ray,profile.penetration??'medium',target,obstacles,maxDistance,worldRulesFor(rules),engine.HOST_MATH_LIB);
 const p=trace.point;
 return Object.assign(trace,{zone:trace.zone as HitZone,point:new Vector3(p.x,p.y,p.z)});
}

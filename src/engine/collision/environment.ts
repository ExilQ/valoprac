import { Box3, Vector3, Ray } from 'three';
import type {SurfaceMaterial} from '../../config/penetration';
import {registerStaticObstacles} from './StaticBroadphase';
import type {SurfaceId} from '../../config/surfaces';
import {surfaceHeight as engineSurfaceHeight,nearestEnvironmentHit as engineNearestHit,environmentOccluded as engineOccluded} from '@vwe/physics';
import {LEGACY_SIMULATION_RULES,worldRulesFor,type SimulationRulesId} from '../simulation/rules';
export interface Obstacle {box:Box3;
  color:number;
  kind:'cover'|'wall';
  material?:SurfaceMaterial;
  surfaceId?:SurfaceId;
  groundSurfaceId?:SurfaceId;
  ramp?:{axis:'x'|'z';low:number;high:number;ascending:1|-1};
  /** 13.12 renderer kit hint (map architecture); collision and ballistics ignore it. */
  art?:import('../tactical/courseArchitecture').ArtPiece}
/** 13.13: VWE-physics computes the walkable top (same arithmetic as before). */
export const surfaceHeight=(o:Obstacle,x:number,z:number)=>engineSurfaceHeight(o,x,z);
const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,kind:'cover'|'wall'='wall'):Obstacle=>({box:new Box3(new Vector3(x-w/2,y-h/2,z-d/2),new Vector3(x+w/2,y+h/2,z+d/2)),color,kind,surfaceId:kind==='cover'?'paintedMetal':'concrete'});
export const ENVIRONMENT:Obstacle[]=[
  box(-12.4,3,-10,0.8,6,42,0x242d36),box(12.4,3,-10,0.8,6,42,0x242d36),
  box(0,3,-30.4,25.6,6,0.8,0x252e36),box(0,3,10.4,25.6,6,0.8,0x242d36),
  box(-6.4,0.72,-12,1.5,1.44,2,0x475053,'cover'),
  box(6.4,1.1,-16,1.5,2.2,1.8,0x434c52,'cover')
];
registerStaticObstacles(ENVIRONMENT);
/** 13.13: the complete nearest-hit and sight queries run on VWE-physics (the
 * same frozen linear scans, moved into packages/vwe-physics). */
export function nearestEnvironmentHit(ray:Ray,max:number,out:Vector3,obstacles:Obstacle[]=ENVIRONMENT){return engineNearestHit(ray,max,out,obstacles);}
export function environmentOccluded(ray:Ray,max:number,obstacles:Obstacle[]=ENVIRONMENT,rules:SimulationRulesId=LEGACY_SIMULATION_RULES){
 return engineOccluded(ray,max,obstacles,worldRulesFor(rules));}

import {Vec3} from '../math/vec3';
import type {Ray} from '../math/ray';
import {surfaceHeight,type Obstacle} from './obstacle';
import {SURFACES,surfaceForObstacle} from '../config/surfaces';
import {LEGACY_SIMULATION_RULES,type SimulationRulesId} from '../rules';
/** Complete nearest-hit query over boxes, ramp planes and the y=0 floor.
 * A linear scan: on authored map sizes traversal and sorting did not beat it. */
const tempHit=new Vec3();
export function nearestEnvironmentHit(ray:Ray,max:number,out:Vec3,obstacles:readonly Obstacle[]):number{let nearest=max;let found=false;
 for(const o of obstacles){if(o.ramp){const r=o.ramp,axis=r.axis,slope=(r.high-r.low)/(o.box.max[axis]-o.box.min[axis])*r.ascending,intercept=r.ascending===1?r.low-slope*o.box.min[axis]:r.high-slope*o.box.min[axis],denom=ray.direction.y-slope*ray.direction[axis];
   if(Math.abs(denom)>1e-9){const d=(slope*ray.origin[axis]+intercept-ray.origin.y)/denom;
    if(d>0&&d<nearest){tempHit.copy(ray.direction).multiplyScalar(d).add(ray.origin);
     if(tempHit.x>=o.box.min.x&&tempHit.x<=o.box.max.x&&tempHit.z>=o.box.min.z&&tempHit.z<=o.box.max.z){nearest=d;out.copy(tempHit);found=true;}}}
   if(ray.intersectBox(o.box,tempHit)&&tempHit.y<=surfaceHeight(o,tempHit.x,tempHit.z)+1e-7){const d=ray.origin.distanceTo(tempHit);
    if(d<nearest){nearest=d;out.copy(tempHit);found=true;}}
   continue;}
  if(ray.intersectBox(o.box,tempHit)){const d=ray.origin.distanceTo(tempHit);
   if(d<nearest){nearest=d;out.copy(tempHit);found=true;}}}
 if(ray.direction.y<0){const d=-ray.origin.y/ray.direction.y;if(d>0&&d<nearest){nearest=d;out.copy(ray.direction).multiplyScalar(d).add(ray.origin);found=true;}}
 return found?nearest:Infinity;
}
/** True when anything that blocks sight lies on the ray before max. From
 * materials-v3 on, see-through surfaces (glass) do not block. Stops at the first proven obstruction. */
export function environmentOccluded(ray:Ray,max:number,obstacles:readonly Obstacle[],rules:SimulationRulesId=LEGACY_SIMULATION_RULES):boolean{
 for(const o of obstacles){
  if(rules!=='legacy-v2'&&SURFACES[surfaceForObstacle(o,rules)].blocksSight===false)continue;
  if(o.ramp){
   const r=o.ramp,axis=r.axis,slope=(r.high-r.low)/(o.box.max[axis]-o.box.min[axis])*r.ascending,intercept=r.ascending===1?r.low-slope*o.box.min[axis]:r.high-slope*o.box.min[axis],denom=ray.direction.y-slope*ray.direction[axis];
   if(Math.abs(denom)>1e-9){const d=(slope*ray.origin[axis]+intercept-ray.origin.y)/denom;
    if(d>0&&d<max){tempHit.copy(ray.direction).multiplyScalar(d).add(ray.origin);
     if(tempHit.x>=o.box.min.x&&tempHit.x<=o.box.max.x&&tempHit.z>=o.box.min.z&&tempHit.z<=o.box.max.z)return true;}}
   if(ray.intersectBox(o.box,tempHit)&&tempHit.y<=surfaceHeight(o,tempHit.x,tempHit.z)+1e-7&&ray.origin.distanceTo(tempHit)<max)return true;
  }else if(ray.intersectBox(o.box,tempHit)&&ray.origin.distanceTo(tempHit)<max)return true;
 }
 if(ray.direction.y<0){const d=-ray.origin.y/ray.direction.y;if(d>0&&d<max)return true;}
 return false;
}

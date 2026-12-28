import {Vec3} from '../math/vec3';
import type {Ray} from '../math/ray';
import {surfaceHeight,type Obstacle} from './obstacle';
import {staticBroadphaseFor} from './broadphase';
import {SURFACES,surfaceForObstacle} from '../config/surfaces';
import {LEGACY_SIMULATION_RULES,type SimulationRulesId} from '../rules';
const tempHit=new Vec3(),best=new Vec3();
/** Up to this many obstacles a linear scan beats walking the tree. */
const LINEAR_LIMIT=12;
/** Nearest hit of one obstacle closer than `limit`, written to `out`; `limit` when
 * there is none. A ramp is its top plane plus the sides of its box below it. */
function hitObstacle(ray:Ray,o:Obstacle,limit:number,out:Vec3):number{
 let nearest=limit;
 if(o.ramp){const r=o.ramp,axis=r.axis,slope=(r.high-r.low)/(o.box.max[axis]-o.box.min[axis])*r.ascending,intercept=r.ascending===1?r.low-slope*o.box.min[axis]:r.high-slope*o.box.min[axis],denom=ray.direction.y-slope*ray.direction[axis];
  if(Math.abs(denom)>1e-9){const d=(slope*ray.origin[axis]+intercept-ray.origin.y)/denom;
   if(d>0&&d<nearest){tempHit.copy(ray.direction).multiplyScalar(d).add(ray.origin);
    if(tempHit.x>=o.box.min.x&&tempHit.x<=o.box.max.x&&tempHit.z>=o.box.min.z&&tempHit.z<=o.box.max.z){nearest=d;out.copy(tempHit);}}}
  if(ray.intersectBox(o.box,tempHit)&&tempHit.y<=surfaceHeight(o,tempHit.x,tempHit.z)+1e-7){const d=ray.origin.distanceTo(tempHit);
   if(d<nearest){nearest=d;out.copy(tempHit);}}
  return nearest;}
 if(ray.intersectBox(o.box,tempHit)){const d=ray.origin.distanceTo(tempHit);if(d<nearest){nearest=d;out.copy(tempHit);}}
 return nearest;
}
/** The nearest hit so far. Equal distances go to the lower index, which is the
 * obstacle a linear scan in authored order would have kept. */
const nearestVisitor={
 ray:null as Ray|null,obstacles:[] as readonly Obstacle[],nearest:0,index:-1,out:new Vec3(),
 visit(i:number):number{
  const limit=this.nearest,tie=i<this.index;
  // One ulp above the current distance lets an equal hit of an earlier obstacle through.
  const d=hitObstacle(this.ray!,this.obstacles[i],tie?limit+limit*2.3e-16||Number.MIN_VALUE:limit,best);
  if(d<limit||tie&&d===limit){this.nearest=d;this.index=i;this.out.copy(best);}
  return this.nearest;
 }
};
/** Complete nearest-hit query over boxes, ramp planes and the y=0 floor. Registered
 * maps walk the broadphase front to back; the result is the same either way. */
export function nearestEnvironmentHit(ray:Ray,max:number,out:Vec3,obstacles:readonly Obstacle[]):number{
 let nearest=max,found=false;
 const v=nearestVisitor,index=obstacles.length>LINEAR_LIMIT?staticBroadphaseFor(obstacles):null;
 v.ray=ray;v.obstacles=obstacles;v.nearest=max;v.index=-1;
 if(index?.walkRay(ray,max,v)){if(v.index>=0){nearest=v.nearest;out.copy(v.out);found=true;}}
 else for(let i=0;i<obstacles.length;i++){const d=hitObstacle(ray,obstacles[i],nearest,out);if(d<nearest){nearest=d;found=true;}}
 v.ray=null;v.obstacles=[];
 if(ray.direction.y<0){const d=-ray.origin.y/ray.direction.y;if(d>0&&d<nearest){nearest=d;out.copy(ray.direction).multiplyScalar(d).add(ray.origin);found=true;}}
 return found?nearest:Infinity;
}
function blocksSight(ray:Ray,max:number,o:Obstacle,rules:SimulationRulesId):boolean{
 if(rules!=='legacy-v2'&&SURFACES[surfaceForObstacle(o,rules)].blocksSight===false)return false;
 return hitObstacle(ray,o,max,best)<max;
}
const sightVisitor={
 ray:null as Ray|null,obstacles:[] as readonly Obstacle[],max:0,rules:LEGACY_SIMULATION_RULES as SimulationRulesId,blocked:false,
 visit(i:number):number{if(blocksSight(this.ray!,this.max,this.obstacles[i],this.rules)){this.blocked=true;return -1;}return this.max;}
};
/** True when anything that blocks sight lies on the ray before max. From
 * materials-v3 on, see-through surfaces (glass) do not block. Stops at the first proven obstruction. */
export function environmentOccluded(ray:Ray,max:number,obstacles:readonly Obstacle[],rules:SimulationRulesId=LEGACY_SIMULATION_RULES):boolean{
 // The floor is one division, so it goes first.
 if(ray.direction.y<0){const d=-ray.origin.y/ray.direction.y;if(d>0&&d<max)return true;}
 const v=sightVisitor,index=obstacles.length>LINEAR_LIMIT?staticBroadphaseFor(obstacles):null;
 v.ray=ray;v.obstacles=obstacles;v.max=max;v.rules=rules;v.blocked=false;
 const walked=index?index.walkRay(ray,max,v):false,blocked=v.blocked;
 v.ray=null;v.obstacles=[];
 if(walked)return blocked;
 for(let i=0;i<obstacles.length;i++)if(blocksSight(ray,max,obstacles[i],rules))return true;
 return false;
}

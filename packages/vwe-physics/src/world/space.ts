import {Vec3,type Vec3Like} from '../math/vec3';
import {Ray} from '../math/ray';
import {LEGACY_SIMULATION_RULES,type SimulationRulesId} from '../rules';
import type {Obstacle} from './obstacle';
import {environmentOccluded} from './queries';
import {staticBroadphaseFor} from './broadphase';

const ray=new Ray(),from=new Vec3(),to=new Vec3(),candidates:number[]=[];
/** Lists shorter than this are scanned: walking the tree costs more. */
const INDEXED=16;
/** True when nothing that blocks sight lies between two points. */
export function visibleBetween(obstacles:readonly Obstacle[],a:Vec3Like,b:Vec3Like,rules:SimulationRulesId=LEGACY_SIMULATION_RULES):boolean{
 from.set(a.x,a.y,a.z);to.set(b.x,b.y,b.z).sub(from);const d=to.length();
 if(d<1e-6)return true;
 ray.set(from,to.multiplyScalar(1/d));
 return !Number.isNaN(d)&&!environmentOccluded(ray,d-1e-5,obstacles,rules);
}
/** Room for an upright body with its feet at `p`. The body may stand on a box top;
 * ramps never take room, because the feet follow their plane. */
export function standingSpace(obstacles:readonly Obstacle[],p:Vec3Like,radius=.3,height=1.85):boolean{
 const index=obstacles.length>=INDEXED?staticBroadphaseFor(obstacles):null,x=p.x,y=p.y,z=p.z;
 const n=index?index.queryAabbInto(x-radius,y,z-radius,x+radius,y+height,z+radius,candidates):obstacles.length;
 for(let i=0;i<n;i++){const o=obstacles[index?candidates[i]:i];if(o.ramp)continue;const b=o.box;
  if(y>=b.max.y-1e-6||y+height<=b.min.y)continue;
  if(x+radius>b.min.x&&x-radius<b.max.x&&z+radius>b.min.z&&z-radius<b.max.z)return false;}
 return true;
}

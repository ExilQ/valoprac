import {Vec3,type Vec3Like} from '../math/vec3';
import type {Ray} from '../math/ray';
import {PORTABLE_MATH_LIB,type MathLib} from '../math/mathlib';
import type {Obstacle} from '../world/obstacle';
import {staticBroadphaseFor} from '../world/broadphase';
import {LEGACY_SIMULATION_RULES,type SimulationRulesId} from '../rules';
import {SURFACES,PENETRATION_CLASSES,surfaceForObstacle,type SurfaceId,type PenetrationClass} from '../config/surfaces';
type SurfaceMaterial=SurfaceId;
/** A hit zone name chosen by the game ('head', 'body', ...); 'wall' and 'miss' are reserved. */
export type HitZone=string;
export interface PenetrationSegment {obstacle:number;
  material:SurfaceMaterial;
  entry:Vec3Like;
  exit:Vec3Like;
  entryNormal:Vec3Like;
  exitNormal:Vec3Like;
  thickness:number;
  resistance:number;
  cost:number;
  damageBefore:number;
  damageAfter:number;
  penetrated:boolean;
  inside:boolean;
 /** Current traversal intervals can split inside a solid or end at a target.
  * False suppresses a fabricated surface event; omitted keeps legacy effects. */
 entrySurface?:boolean;exitSurface?:boolean;
}
export interface BallisticTrace {zone:HitZone;
  point:Vec3;
  distance:number;
  damageScale:number;
  penetrationScale:number;
  penetratedLayers:number;
  segments:PenetrationSegment[];
  stopReason:'target'|'range'|'material'|'capacity'|'layers'|'floor';
  remainingPower:number;}
export interface BallisticTarget {distance:number;zone:HitZone;point:Vec3Like;}
interface Interval {index:number;start:number;end:number;normalIn:Vec3;normalOut:Vec3;inside:boolean;material:SurfaceMaterial;physicalEnd?:number;}
const EPS=1e-7;
const candidates:number[]=[];
// Per-trace scratch, reused across calls (traces are synchronous and never nest).
const intervalPool:Interval[]=[];
const boundaries:number[]=[];
/** Sorted distinct interval boundaries. Starts are >= +0 and ends are finite and
 * > EPS, so there is no NaN or -0 and adjacent === dedupe equals the reference
 * Set + numeric sort. Returns the count written to boundaries. */
function sortedBoundaries(count:number):number{
 let n=0;
 for(let k=0;k<count;k++){const iv=intervalPool[k];boundaries[n++]=iv.start;boundaries[n++]=iv.end;}
 for(let i=1;i<n;i++){const v=boundaries[i];let j=i-1;while(j>=0&&boundaries[j]>v){boundaries[j+1]=boundaries[j];j--;}boundaries[j+1]=v;}
 let w=0;for(let i=0;i<n;i++)if(w===0||boundaries[i]!==boundaries[w-1])boundaries[w++]=boundaries[i];
 return w;
}
/** Exact convex clipping of an AABB or the occupied wedge below a ramp. Normals
 * point out of the collision volume; the length is actual ray traversal. */
export function obstacleRayInterval(ray:Ray,obstacle:Obstacle,index=0,rules:SimulationRulesId=LEGACY_SIMULATION_RULES):Interval|null{
 if(!clipObstacle(ray,obstacle,index,rules,publicScratch))return null;
 const i=publicScratch;
 return{index:i.index,start:i.start,end:i.end,normalIn:i.normalIn.clone(),normalOut:i.normalOut.clone(),inside:i.inside,material:i.material};
}
const publicScratch:Interval={index:0,start:0,end:0,normalIn:new Vec3(),normalOut:new Vec3(),inside:false,material:'concrete'};
const newInterval=():Interval=>({index:0,start:0,end:0,normalIn:new Vec3(),normalOut:new Vec3(),inside:false,material:'concrete',physicalEnd:0});
/** Writes the interval into out and returns true, or returns false with out
 * untouched beyond scratch. Same arithmetic as the reference allocation path. */
// Clip state [start, end, in normal xyz, out normal xyz]. Float64 storage, not
// merged locals: TurboFan kept those tagged and boxed a HeapNumber per plane.
const clip=new Float64Array(8);
const CLIP_REJECT=1,CLIP_OUTSIDE=2;
/** One clipping plane: x,y,z is the outward normal and limit its offset. Same
 * arithmetic, operation for operation, as the reference loop body. Arguments
 * are small integers or loaded fields, never computed doubles, so a call that
 * is not inlined boxes nothing; negate applies the sign inside. */
function clipPlane(x:number,y:number,z:number,bound:number,negate:boolean,o:Vec3Like,d:Vec3Like):number{
 return clipSide(x,y,z,negate?-bound:bound,o,d);
}
// The ramp plane [x, z, limit]; its y is 1. Float64 storage for the same reason.
const rampPlane=new Float64Array(3);
function clipRamp(o:Vec3Like,d:Vec3Like):number{return clipSide(rampPlane[0],1,rampPlane[1],rampPlane[2],o,d);}
function clipSide(x:number,y:number,z:number,limit:number,o:Vec3Like,d:Vec3Like):number{
 const side=limit-x*o.x-y*o.y-z*o.z,denom=x*d.x+y*d.y+z*d.z;
 const flags=side< -EPS?CLIP_OUTSIDE:0;
 if(Math.abs(denom)<1e-12)return side< -EPS?flags|CLIP_REJECT:flags;
 const t=side/denom;
 if(denom<0&&t>clip[0]){clip[0]=t;clip[2]=x;clip[3]=y;clip[4]=z;}else if(denom>0&&t<clip[1]){clip[1]=t;clip[5]=x;clip[6]=y;clip[7]=z;}
 return clip[0]>clip[1]+EPS?flags|CLIP_REJECT:flags;
}
function clipObstacle(ray:Ray,obstacle:Obstacle,index:number,rules:SimulationRulesId,out:Interval):boolean{
 const b=obstacle.box,r=obstacle.ramp,o=ray.origin,d=ray.direction;
 clip[0]=-Infinity;clip[1]=Infinity;clip[2]=0;clip[3]=0;clip[4]=0;clip[5]=0;clip[6]=0;clip[7]=0;
 // Same seven clipping planes, in the same order, as the reference. Normal
 // vectors are materialized only for a real interval, never for rejected boxes.
 let flags=clipPlane(1,0,0,b.max.x,false,o,d),outside=flags;if(flags&CLIP_REJECT)return false;
 flags=clipPlane(-1,0,0,b.min.x,true,o,d);outside|=flags;if(flags&CLIP_REJECT)return false;
 flags=clipPlane(0,1,0,b.max.y,false,o,d);outside|=flags;if(flags&CLIP_REJECT)return false;
 flags=clipPlane(0,-1,0,b.min.y,true,o,d);outside|=flags;if(flags&CLIP_REJECT)return false;
 flags=clipPlane(0,0,1,b.max.z,false,o,d);outside|=flags;if(flags&CLIP_REJECT)return false;
 flags=clipPlane(0,0,-1,b.min.z,true,o,d);outside|=flags;if(flags&CLIP_REJECT)return false;
 if(r){
  const slope=(r.high-r.low)/(b.max[r.axis]-b.min[r.axis])*r.ascending,intercept=r.ascending===1?r.low-slope*b.min[r.axis]:r.high-slope*b.min[r.axis];
  if(r.axis==='x'){rampPlane[0]=-slope;rampPlane[1]=0;}else{rampPlane[0]=0;rampPlane[1]=-slope;}
  rampPlane[2]=intercept;flags=clipRamp(o,d);outside|=flags;if(flags&CLIP_REJECT)return false;
 }
 const end=clip[1],inside=(outside&CLIP_OUTSIDE)===0;
 if(end<=EPS||!Number.isFinite(end))return false;
 out.index=index;out.start=Math.max(0,clip[0]);out.end=end;
 if(inside)out.normalIn.copy(d).negate();else out.normalIn.set(clip[2],clip[3],clip[4]).normalize();
 out.normalOut.set(clip[5],clip[6],clip[7]).normalize();out.inside=inside;out.material=surfaceForObstacle(obstacle,rules);
 return true;
}
const point=(ray:Ray,d:number):Vec3Like=>({x:ray.origin.x+ray.direction.x*d,y:ray.origin.y+ray.direction.y*d,z:ray.origin.z+ray.direction.z*d});
/** Modular boxes with the same surface form one finish. Their shared or buried
 * faces are not impact surfaces; distinct-material insert faces stay explicit. */
function sameMaterialContinues(intervals:readonly Interval[],count:number,material:Interval,at:number,before:boolean):boolean{
 for(let k=0;k<count;k++){const other=intervals[k];
  if(other===material||other.material!==material.material)continue;
  const end=other.physicalEnd??other.end;
  if(before?other.start<at-EPS&&end>=at-EPS:other.start<=at+EPS&&end>at+EPS)return true;
 }
 return false;
}
/** Shared wall traversal for player and bot shots. Perception remains opaque.
 * Collision candidates are supplied independently from the shooter's knowledge. */
export function traceBallisticRay(ray:Ray,penetration:PenetrationClass,target:BallisticTarget|null,obstacles:readonly Obstacle[],maxDistance=150,rules:SimulationRulesId=LEGACY_SIMULATION_RULES,m:MathLib=PORTABLE_MATH_LIB):BallisticTrace{
 const floor=ray.direction.y< -1e-12?-ray.origin.y/ray.direction.y:Infinity;
 const inRange=!!target&&target.distance<=maxDistance,requestedLimit=Math.min(maxDistance,target?.distance??maxDistance),floorFirst=floor>EPS&&floor<requestedLimit;
 const config=PENETRATION_CLASSES[penetration],limit=floorFirst?floor:requestedLimit,trace:BallisticTrace={zone:floorFirst?'wall':inRange?target!.zone:'miss',point:new Vec3().copy(ray.origin).addScaledVector(ray.direction,limit),distance:limit,damageScale:1,penetrationScale:1,penetratedLayers:0,segments:[],stopReason:floorFirst?'floor':inRange?'target':'range',remainingPower:config.power};
 const index=staticBroadphaseFor(obstacles),candidateCount=index?index.queryRayInto(ray,limit,candidates):obstacles.length;
 const intervals=intervalPool;let intervalCount=0;
 for(let j=0;j<candidateCount;j++){const i=index?candidates[j]:j;
   const hit=intervals[intervalCount]??(intervals[intervalCount]=newInterval());
   if(clipObstacle(ray,obstacles[i],i,rules,hit)&&hit.start<limit-EPS){hit.physicalEnd=hit.end; // read only by non-legacy rules
   hit.end=Math.min(hit.end,limit);
   intervalCount++;}}
 const boundaryCount=sortedBoundaries(intervalCount);let lastMaterial:SurfaceMaterial|null=null,lastEnd=-Infinity;
 for(let k=0;k<boundaryCount-1;k++){
  const a=boundaries[k],b=boundaries[k+1];if(b-a<EPS||a>=limit)continue;
  if(floor>EPS&&floor<=a+EPS){trace.zone='wall';trace.distance=floor;trace.point.copy(ray.origin).addScaledVector(ray.direction,floor);trace.stopReason='floor';return trace;}
  const mid=(a+b)/2;
  let material:Interval|null=null;
  for(let q=0;q<intervalCount;q++){const i=intervals[q];if(i.start<=mid&&i.end>=mid&&(!material||SURFACES[i.material].penetrationResistance>SURFACES[material.material].penetrationResistance))material=i;}
  if(!material){lastMaterial=null;
    continue;}
  // Overlapping collision volumes charge the greatest resistance, not a sum
  // of duplicate architecture boxes. Opaque inserts cannot hide inside wood.
  const surface=SURFACES[material.material],resistance=surface.penetrationResistance;
  const newLayer=lastMaterial!==material.material||Math.abs(a-lastEnd)>EPS,thickness=b-a,cost=resistance*thickness,blocked=surface.opaque?'material':newLayer&&trace.penetratedLayers>=config.maxLayers?'layers':cost>trace.remainingPower+EPS?'capacity':null;
  const before=trace.damageScale,after=blocked?before:before*(newLayer?surface.penetrationRetention:1)*m.exp(-cost/config.power*config.loss);
  const segment:PenetrationSegment={obstacle:material.index,material:material.material,entry:point(ray,a),exit:point(ray,b),entryNormal:{x:material.normalIn.x,y:material.normalIn.y,z:material.normalIn.z},exitNormal:{x:material.normalOut.x,y:material.normalOut.y,z:material.normalOut.z},thickness,resistance,cost,damageBefore:before,damageAfter:after,penetrated:!blocked,inside:material.inside&&a===0};
  if(rules!=='legacy-v2'){
   // Boundary partitions account for resistance, not extra holes in a wall.
   // Keep their exact charge arithmetic while emitting only authored faces.
   if(material.inside||Math.abs(a-material.start)>EPS||sameMaterialContinues(intervals,intervalCount,material,a,true))segment.entrySurface=false;
   if(blocked||Math.abs(b-material.physicalEnd!)>EPS||sameMaterialContinues(intervals,intervalCount,material,b,false))segment.exitSurface=false;
  }
  trace.segments.push(segment);if(blocked){trace.zone='wall';trace.distance=a;trace.point.set(segment.entry.x,segment.entry.y,segment.entry.z);trace.stopReason=blocked;return trace;}
  trace.remainingPower=Math.max(0,trace.remainingPower-cost);trace.damageScale=trace.penetrationScale=after;if(newLayer)trace.penetratedLayers++;lastMaterial=material.material;lastEnd=b;
 }
 if(floor>EPS&&floor<limit){trace.zone='wall';trace.distance=floor;trace.point.copy(ray.origin).addScaledVector(ray.direction,floor);trace.stopReason='floor';}
 return trace;
}

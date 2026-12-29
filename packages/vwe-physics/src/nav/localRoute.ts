import type {Vec3Like} from '../math/vec3';
import type {MathLib} from '../math/mathlib';
import type {Obstacle} from '../world/obstacle';
import {staticBroadphaseFor} from '../world/broadphase';

/** What a walk is checked against. `ground` is usually groundNear with the body's own options. */
export interface WalkSpace {readonly obstacles:readonly Obstacle[];readonly math:MathLib;ground(x:number,z:number,y:number):number|null;}
const CHECK=.12,REACH=5,CORNER=.36,LEG=8,CORNERS_OF=10;
const near:number[]=[];
const plain=(p:Vec3Like):Vec3Like=>({x:p.x,y:p.y,z:p.z});
function boxDistance({box:{min,max}}:Obstacle,p:Vec3Like){
 const dx=Math.max(min.x,Math.min(max.x,p.x))-p.x,dy=Math.max(min.y,Math.min(max.y,p.y))-p.y,dz=Math.max(min.z,Math.min(max.z,p.z))-p.z;return Math.sqrt(dx*dx+dy*dy+dz*dz);
}
/** The feet along a straight walk from `a` to `b`, or null when the floor or the room for it gives out. */
export function walkSegment(space:WalkSpace,a:Vec3Like,b:Vec3Like):Vec3Like[]|null{
 const d=space.math.hypot2(a.x-b.x,a.z-b.z),n=Math.max(1,Math.ceil(d/CHECK)),path:Vec3Like[]=[];let y=a.y;
 for(let i=1;i<=n;i++){const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n,next=space.ground(x,z,y);if(next===null)return null;y=next;path.push({x,y,z});}
 return Math.abs(y-b.y)<=.32?path:null;
}
/** A way of a few metres around the corners of nearby solids: a small visibility graph, built when asked. For whole
 * maps use NavGrid. Returns the points to walk to, ending with `b`, or null. */
export function localRoute(space:WalkSpace,a:Vec3Like,b:Vec3Like):Vec3Like[]|null{
 if(walkSegment(space,a,b))return[b];
 const {obstacles,math}=space,flat=(p:Vec3Like,q:Vec3Like)=>math.hypot2(p.x-q.x,p.z-q.z),nodes:Vec3Like[]=[plain(a),plain(b)],around:Obstacle[]=[];
 const index=staticBroadphaseFor(obstacles),n=index?index.queryAabbInto(a.x-REACH,a.y-REACH,a.z-REACH,a.x+REACH,a.y+REACH,a.z+REACH,near):obstacles.length;
 for(let i=0;i<n&&around.length<CORNERS_OF;i++){const o=obstacles[index?near[i]:i];if(boxDistance(o,a)<REACH&&o.box.max.y>a.y+.35)around.push(o);}
 for(const {box} of around)for(const x of [box.min.x-CORNER,box.max.x+CORNER])for(const z of [box.min.z-CORNER,box.max.z+CORNER]){
  if(math.hypot2(x-a.x,z-a.z)>LEG)continue;const y=space.ground(x,z,a.y);if(y!==null)nodes.push({x,y,z});}
 // L waypoints cover corridor turns without assuming the ends can be connected.
 for(const p of [{x:a.x,z:b.z},{x:b.x,z:a.z}]){const y=space.ground(p.x,p.z,a.y);if(y!==null)nodes.push({x:p.x,y,z:p.z});}
 const cost=nodes.map(()=>Infinity),previous=nodes.map(()=>-1),done=new Set<number>();cost[0]=0;
 for(let count=0;count<nodes.length;count++){
  let at=-1;for(let i=0;i<nodes.length;i++)if(!done.has(i)&&(at<0||cost[i]<cost[at]))at=i;
  if(at<0||!Number.isFinite(cost[at]))break;
  if(at===1){const route:Vec3Like[]=[];for(let j=1;j>0;j=previous[j])route.unshift(nodes[j]);return route;}
  done.add(at);
  for(let j=1;j<nodes.length;j++){if(done.has(j))continue;const leg=flat(nodes[at],nodes[j]);if(leg>LEG)continue;
   const proposed=cost[at]+leg;if(proposed<cost[j]&&walkSegment(space,nodes[at],nodes[j])){cost[j]=proposed;previous[j]=at;}}
 }
 return null;
}

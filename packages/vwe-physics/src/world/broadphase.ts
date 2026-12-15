import type {Ray} from '../math/ray';
import type {Obstacle} from './obstacle';

interface Node {minX:number;minY:number;minZ:number;maxX:number;maxY:number;maxZ:number;left:number;right:number;start:number;end:number;}
/** Ascending in-place insertion sort of distinct indices. Array.prototype.sort
 * allocates scratch storage on every call; candidate lists are short and
 * nearly sorted (leaf ranges come out in tree order), so this is also faster.
 * Distinct integers have one sorted order, so results are unchanged. */
function sortIndices(out:number[],count:number){
 for(let i=1;i<count;i++){const v=out[i];let j=i-1;while(j>=0&&out[j]>v){out[j+1]=out[j];j--;}out[j+1]=v;}
}
// Convex clipping tolerates 1e-7 outside a face. The broadphase must retain it.
const PAD=1e-7;
// The running [lo,hi] ray span of a node test. Kept in float64 storage because
// TurboFan boxed the merged local into a new HeapNumber on every node test.
const span=new Float64Array(2);
const registered=new WeakMap<readonly Obstacle[],StaticBroadphase>();

/** Static geometry only. The BVH never replaces the existing exact collision
 * tests. Results are original author indices, sorted before narrow-phase tests
 * so equal-distance hits and overlapping materials retain their original order.
 * Storage is bounded by the obstacle count and reused for each query. */
export class StaticBroadphase {
 private nodes:Node[]=[];private order:number[]=[];private unbounded:number[]=[];private stack=new Int32Array(0);
 // Packed copy of the tree for queries: six float64 bounds and four int32 links per node.
 // Typed storage keeps traversal free of boxed numbers whatever the object maps are.
 private bounds=new Float64Array(0);private links=new Int32Array(0);
 readonly count:number;nodeTests=0;candidateCount=0;
 constructor(readonly obstacles:readonly Obstacle[]){
  this.count=obstacles.length;
  for(let i=0;i<this.count;i++){const b=obstacles[i].box;
    if(Number.isFinite(b.min.x)&&Number.isFinite(b.min.y)&&Number.isFinite(b.min.z)&&Number.isFinite(b.max.x)&&Number.isFinite(b.max.y)&&Number.isFinite(b.max.z)&&b.min.x<=b.max.x&&b.min.y<=b.max.y&&b.min.z<=b.max.z)this.order.push(i);else this.unbounded.push(i);}
  if(this.order.length)this.build(0,this.order.length);
  // Depth-first traversal holds at most one pending sibling per level plus the current pair.
  this.stack=new Int32Array(this.nodes.length+2);
  const n=this.nodes.length;this.bounds=new Float64Array(n*6);this.links=new Int32Array(n*4);
  for(let i=0;i<n;i++){const node=this.nodes[i],b=i*6,l=i*4;
    this.bounds[b]=node.minX;this.bounds[b+1]=node.minY;this.bounds[b+2]=node.minZ;this.bounds[b+3]=node.maxX;this.bounds[b+4]=node.maxY;this.bounds[b+5]=node.maxZ;
    this.links[l]=node.left;this.links[l+1]=node.right;this.links[l+2]=node.start;this.links[l+3]=node.end;}
 }
 private build(start:number,end:number):number{
  const node:Node={minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity,left:-1,right:-1,start,end};
  for(let i=start;i<end;i++){const b=this.obstacles[this.order[i]].box;
    node.minX=Math.min(node.minX,b.min.x);
    node.minY=Math.min(node.minY,b.min.y);
    node.minZ=Math.min(node.minZ,b.min.z);
    node.maxX=Math.max(node.maxX,b.max.x);
    node.maxY=Math.max(node.maxY,b.max.y);
    node.maxZ=Math.max(node.maxZ,b.max.z);}
  const at=this.nodes.length;this.nodes.push(node);
  if(end-start>4){const x=node.maxX-node.minX,y=node.maxY-node.minY,z=node.maxZ-node.minZ,axis=x>=y&&x>=z?'x':y>=z?'y':'z';
    const sorted=this.order.slice(start,end).sort((a,b)=>{const aa=this.obstacles[a].box,bb=this.obstacles[b].box;
    return(aa.min[axis]+aa.max[axis])-(bb.min[axis]+bb.max[axis])||a-b;});
    for(let i=0;i<sorted.length;i++)this.order[start+i]=sorted[i];
    const mid=(start+end)>>>1;
    node.left=this.build(start,mid);
    node.right=this.build(mid,end);}
  return at;
 }
 private sp=0;
 /** Writes the unbounded obstacles first; returns the count written. */
 private begin(out:number[]):number{this.nodeTests=0;this.sp=0;let n=0;for(let i=0;i<this.unbounded.length;i++)out[n++]=this.unbounded[i];if(this.nodes.length)this.stack[this.sp++]=0;return n;}
 private finish(out:number[],n:number):number{sortIndices(out,n);this.candidateCount=n;return n;}
 private all(out:number[]):number{for(let i=0;i<this.count;i++)out[i]=i;return this.finish(out,this.count);}
 /** maxParameter is the ray parameter, not Euclidean distance for a non-unit ray. */
 queryRay(ray:Ray,maxParameter:number,out:number[]):number[]{out.length=this.queryRayInto(ray,maxParameter,out);return out;}
 /** Allocation-free form: writes candidates to out[0..n) and returns n. Entries
  * past n are stale; out only grows. */
 queryRayInto(ray:Ray,maxParameter:number,out:number[]):number{
  let count=this.begin(out);const o=ray.origin,d=ray.direction;
  if(!Number.isFinite(o.x)||!Number.isFinite(o.y)||!Number.isFinite(o.z)||!Number.isFinite(d.x)||!Number.isFinite(d.y)||!Number.isFinite(d.z)||Number.isNaN(maxParameter))return this.all(out);
  const inverseX=1/d.x,inverseY=1/d.y,inverseZ=1/d.z;
  const padX=PAD*(1+Math.abs(d.x))+(Math.abs(d.x)<1e-12?Math.abs(d.x*maxParameter)||0:0),padY=PAD*(1+Math.abs(d.y))+(Math.abs(d.y)<1e-12?Math.abs(d.y*maxParameter)||0:0),padZ=PAD*(1+Math.abs(d.z))+(Math.abs(d.z)<1e-12?Math.abs(d.z*maxParameter)||0:0);
  const ox=o.x,oy=o.y,oz=o.z,dx=d.x,dy=d.y,dz=d.z,bounds=this.bounds,links=this.links,stack=this.stack,order=this.order;let sp=this.sp,tests=0;
  while(sp>0){const node=stack[--sp],k=node*6,l=node*4;tests++;span[0]=0;span[1]=maxParameter;
   if(dx===0){if(ox<bounds[k+0]-padX||ox>bounds[k+3]+padX)continue;}else{let a=(bounds[k+0]-padX-ox)*inverseX,b=(bounds[k+3]+padX-ox)*inverseX;
     if(a>b){const t=a;
     a=b;
     b=t;}
     const lo=span[0]=Math.max(span[0],a),hi=span[1]=Math.min(span[1],b);
     if(lo>hi)continue;}
   if(dy===0){if(oy<bounds[k+1]-padY||oy>bounds[k+4]+padY)continue;}else{let a=(bounds[k+1]-padY-oy)*inverseY,b=(bounds[k+4]+padY-oy)*inverseY;
     if(a>b){const t=a;
     a=b;
     b=t;}
     const lo=span[0]=Math.max(span[0],a),hi=span[1]=Math.min(span[1],b);
     if(lo>hi)continue;}
   if(dz===0){if(oz<bounds[k+2]-padZ||oz>bounds[k+5]+padZ)continue;}else{let a=(bounds[k+2]-padZ-oz)*inverseZ,b=(bounds[k+5]+padZ-oz)*inverseZ;
     if(a>b){const t=a;
     a=b;
     b=t;}
     const lo=span[0]=Math.max(span[0],a),hi=span[1]=Math.min(span[1],b);
     if(lo>hi)continue;}
   const left=links[l];
   if(left<0){for(let i=links[l+2],end=links[l+3];i<end;i++)out[count++]=order[i];}else{stack[sp++]=links[l+1];stack[sp++]=left;}
  }
  this.sp=0;this.nodeTests=tests;
  return this.finish(out,count);
 }
 queryAabb(minX:number,minY:number,minZ:number,maxX:number,maxY:number,maxZ:number,out:number[]):number[]{out.length=this.queryAabbInto(minX,minY,minZ,maxX,maxY,maxZ,out);return out;}
 /** Allocation-free form of queryAabb; see queryRayInto. */
 queryAabbInto(minX:number,minY:number,minZ:number,maxX:number,maxY:number,maxZ:number,out:number[]):number{
  let count=this.begin(out);
  if(Number.isNaN(minX)||Number.isNaN(minY)||Number.isNaN(minZ)||Number.isNaN(maxX)||Number.isNaN(maxY)||Number.isNaN(maxZ))return this.all(out);
  const bounds=this.bounds,links=this.links,stack=this.stack,order=this.order;let sp=this.sp,tests=0;
  while(sp>0){const node=stack[--sp],k=node*6,l=node*4;tests++;
    if(maxX<bounds[k]-PAD||minX>bounds[k+3]+PAD||maxY<bounds[k+1]-PAD||minY>bounds[k+4]+PAD||maxZ<bounds[k+2]-PAD||minZ>bounds[k+5]+PAD)continue;
    const left=links[l];
    if(left<0){for(let i=links[l+2],end=links[l+3];i<end;i++)out[count++]=order[i];}else{stack[sp++]=links[l+1];stack[sp++]=left;}}
  this.sp=0;this.nodeTests=tests;
  return this.finish(out,count);
 }
}

/** Register only after authoring is complete. Dynamic/custom obstacle arrays
 * keep their original linear semantics until explicitly registered. Re-register
 * after editing any box; changing material metadata does not require a rebuild. */
export function registerStaticObstacles(obstacles:readonly Obstacle[]):StaticBroadphase{const index=new StaticBroadphase(obstacles);registered.set(obstacles,index);return index;}
export function staticBroadphaseFor(obstacles:readonly Obstacle[]):StaticBroadphase|null{const index=registered.get(obstacles);return index&&index.count===obstacles.length?index:null;}

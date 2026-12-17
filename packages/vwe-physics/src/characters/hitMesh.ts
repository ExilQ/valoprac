import {Box3} from '../math/box3';
import type {Ray} from '../math/ray';
import {Vec3,type Vec3Like} from '../math/vec3';

/**
 * VWE 6.5: shooting surface of one character part, built from the same
 * triangles the game draws. A bounding-volume tree over the triangles keeps a
 * cast to a few boxes and about ten triangle tests. Built once per part and
 * shared by every character; only the part's pose changes at runtime, so the
 * caller casts in the part's own space.
 */
export interface HitMeshNode {bounds:Box3;left:HitMeshNode|null;right:HitMeshNode|null;triangles:number[]|null;}
/** A run of triangle corners (start and count in corners, 3 per triangle) that share a zone. */
export interface HitMeshRegion<Z extends string=string> {start:number;count:number;zone:Z}
export interface HitMeshSource<Z extends string=string> {
 /** x, y, z of each vertex, in order. */
 positions:ArrayLike<number>;
 /** Three vertex indices per triangle, or null when every 3 vertices are a triangle. */
 indices:ArrayLike<number>|null;
 regions:readonly HitMeshRegion<Z>[];
}
export interface TriangleHitMesh<Z extends string=string> {
 positions:ArrayLike<number>;indices:ArrayLike<number>|null;
 bounds:Box3;triangleZones:readonly Z[];tree:HitMeshNode;triangleCount:number;bvhNodes:number;bvhLeaves:number;
}
const a=new Vec3(),b=new Vec3(),c=new Vec3(),candidate=new Vec3(),boxHit=new Vec3(),stack:HitMeshNode[]=[];
function corner(positions:ArrayLike<number>,indices:ArrayLike<number>|null,i:number,out:Vec3){
 const v=(indices?indices[i]:i)*3;return out.set(positions[v],positions[v+1],positions[v+2]);
}

/** Leaves hold up to 10 triangles; each split halves the triangles along the
 * widest axis of their centres. */
export function buildTriangleHitMesh<Z extends string>(source:HitMeshSource<Z>):TriangleHitMesh<Z>{
 const {positions,indices,regions}=source,count=(indices?indices.length:positions.length/3)/3;
 const triangleZones:Z[]=[],bounds:Box3[]=[],centers:Vec3[]=[];
 let region=0,bvhNodes=0,bvhLeaves=0;
 for(let t=0;t<count;t++){
  while(region+1<regions.length&&t*3>=regions[region].start+regions[region].count)region++;
  triangleZones.push(regions[region].zone);
  const box=new Box3();
  for(let k=0;k<3;k++)box.expandByPoint(corner(positions,indices,t*3+k,a));
  bounds.push(box);centers.push(box.getCenter(new Vec3()));
 }
 const build=(triangles:number[]):HitMeshNode=>{
  bvhNodes++;const box=new Box3(),centerBox=new Box3();for(const t of triangles){box.union(bounds[t]);centerBox.expandByPoint(centers[t]);}
  if(triangles.length<=10){bvhLeaves++;return {bounds:box,left:null,right:null,triangles};}
  const span=centerBox.getSize(new Vec3()),axis=span.x>=span.y&&span.x>=span.z?'x':span.y>=span.z?'y':'z';
  triangles.sort((x,y)=>centers[x][axis]-centers[y][axis]);const half=Math.floor(triangles.length/2);
  return {bounds:box,left:build(triangles.slice(0,half)),right:build(triangles.slice(half)),triangles:null};
 };
 const tree=build(Array.from({length:count},(_,i)=>i));
 return {positions,indices,bounds:tree.bounds,triangleZones,tree,triangleCount:count,bvhNodes,bvhLeaves};
}

const result:{zone:string;distance:number;triangle:number}={zone:'miss',distance:Infinity,triangle:-1};
/** Nearest front-face hit, or null. Writes the hit point to `out`. The
 * returned object is reused by the next call. */
export function intersectTriangleHitMesh<Z extends string>(mesh:TriangleHitMesh<Z>,ray:Ray,out:Vec3Like):{zone:Z;distance:number;triangle:number}|null{
 const {positions,indices}=mesh;let nearest=Infinity,triangle=-1,top=0;stack[top++]=mesh.tree;
 while(top>0){
  const node=stack[--top];if(!ray.intersectBox(node.bounds,boxHit))continue;
  const triangles=node.triangles;
  if(triangles){for(let k=0;k<triangles.length;k++){
   const t=triangles[k],i=t*3;
   corner(positions,indices,i,a);corner(positions,indices,i+1,b);corner(positions,indices,i+2,c);
   if(!ray.intersectTriangle(a,b,c,true,candidate))continue;const d=ray.origin.distanceToSquared(candidate);
   if(d<nearest){nearest=d;triangle=t;out.x=candidate.x;out.y=candidate.y;out.z=candidate.z;}
  }}else{stack[top++]=node.left!;stack[top++]=node.right!;}
 }
 if(triangle<0)return null;
 result.zone=mesh.triangleZones[triangle];result.distance=Math.sqrt(nearest);result.triangle=triangle;
 return result as {zone:Z;distance:number;triangle:number};
}

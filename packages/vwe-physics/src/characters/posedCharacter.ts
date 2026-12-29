import {Mat4,type MatrixLike} from '../math/mat4';
import {Ray} from '../math/ray';
import {Vec3,type Vec3Like} from '../math/vec3';
import {intersectTriangleHitMesh,type TriangleHitMesh} from './hitMesh';

/**
 * VWE 11.4: shooting a posed character. A character is a list of rigid parts,
 * each a hit mesh in its own space and a matrix that places it. The part meshes
 * are shared by every character; only the matrices differ, and they may be the
 * live pose or one that was on screen earlier (poseHistory.ts).
 */
const BOUNDS=new WeakMap<object,Float64Array>();
/** Centre and half size of a hit mesh: [cx,cy,cz,hx,hy,hz]. */
export function hitMeshBounds(mesh:Pick<TriangleHitMesh,'positions'>):Float64Array{
 const known=BOUNDS.get(mesh);if(known)return known;
 const p=mesh.positions,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i+2<p.length;i+=3)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[i+k]);hi[k]=Math.max(hi[k],p[i+k]);}
 const out=Float64Array.from([0,1,2,3,4,5],k=>k<3?(lo[k]+hi[k])/2:(hi[k-3]-lo[k-3])/2);BOUNDS.set(mesh,out);return out;
}
/** Slack on the bounding sphere (m), far above the rounding of the full test. */
const BOUND_SLACK=1e-4;
/** True when the ray's line passes clear of the sphere round a part posed by `model`
 * (scaled by `size` when given). It only ever skips a part the full test would
 * miss, and spares that test's matrix inversion. */
export function missesPosedPart(cast:{origin:Vec3Like;direction:Vec3Like},model:MatrixLike,size:Vec3Like|null,b:ArrayLike<number>):boolean{
 const e=model.elements,o=cast.origin,d=cast.direction,sx=size?size.x:1,sy=size?size.y:1,sz=size?size.z:1,cx=b[0]*sx,cy=b[1]*sy,cz=b[2]*sz;
 const x=e[0]*cx+e[4]*cy+e[8]*cz+e[12]-o.x,y=e[1]*cx+e[5]*cy+e[9]*cz+e[13]-o.y,z=e[2]*cx+e[6]*cy+e[10]*cz+e[14]-o.z;
 const r=Math.sqrt(e[0]*e[0]+e[1]*e[1]+e[2]*e[2])*Math.abs(b[3]*sx)+Math.sqrt(e[4]*e[4]+e[5]*e[5]+e[6]*e[6])*Math.abs(b[4]*sy)
  +Math.sqrt(e[8]*e[8]+e[9]*e[9]+e[10]*e[10])*Math.abs(b[5]*sz)+BOUND_SLACK;
 // Distance from the line, by the cross product; a degenerate ray compares false and takes the full test.
 const ux=y*d.z-z*d.y,uy=z*d.x-x*d.z,uz=x*d.y-y*d.x;
 return ux*ux+uy*uy+uz*uz>r*r*(d.x*d.x+d.y*d.y+d.z*d.z);
}
const local=new Ray(),localHit=new Vec3(),model=new Mat4(),inverse=new Mat4(),result:{zone:string;distance:number;part:number}={zone:'miss',distance:Infinity,part:-1};
/**
 * Nearest front face the ray meets on a posed character, or null. Part `i` is
 * `meshes[i]` placed by `poses[i]`, scaled by `sizes[i]` when sizes are given;
 * a part without a pose is not there. Where two parts meet within a micrometre,
 * `prefer` wins. Writes the hit point to `out`; the returned object is reused.
 */
export function castCharacter<Z extends string>(ray:{origin:Vec3Like;direction:Vec3Like},meshes:readonly TriangleHitMesh<Z>[],poses:readonly (MatrixLike|undefined)[],
 sizes:readonly Vec3Like[]|null,out:Vec3Like,prefer:Z):{zone:Z;distance:number;part:number}|null{
 let distance=Infinity,zone:Z|null=null,part=-1;
 for(let i=0;i<meshes.length;i++){
  const pose=poses[i],size=sizes?sizes[i]:null;if(!pose||missesPosedPart(ray,pose,size,hitMeshBounds(meshes[i])))continue;
  model.copy(pose);if(size)model.scale(size);
  inverse.copy(model).invert().ray(local.set(ray.origin,ray.direction));
  const hit=intersectTriangleHitMesh(meshes[i],local,localHit);if(!hit)continue;
  model.point(localHit);const dx=ray.origin.x-localHit.x,dy=ray.origin.y-localHit.y,dz=ray.origin.z-localHit.z,d=Math.sqrt(dx*dx+dy*dy+dz*dz);
  if(d<distance-1e-6||Math.abs(d-distance)<1e-6&&hit.zone===prefer){distance=d;zone=hit.zone;part=i;out.x=localHit.x;out.y=localHit.y;out.z=localHit.z;}
 }
 if(zone===null)return null;result.zone=zone;result.distance=distance;result.part=part;return result as {zone:Z;distance:number;part:number};
}

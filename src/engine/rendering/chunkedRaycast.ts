import * as T from 'three';

/** Triangles per chunk. Neighbours in the index are neighbours on the part, so a run of them has tight bounds. */
const CHUNK=8,SLACK=1e-7;
type Caster={_computeIntersections:(raycaster:T.Raycaster,hits:T.Intersection[],local:T.Ray)=>void};
const inverse=new T.Matrix4(),local=new T.Ray(),world=new T.Sphere(),near=new T.Ray(),at=new T.Vector3();

/** Bounds of each run of CHUNK triangles: min xyz, max xyz. */
function chunkBounds(geometry:T.BufferGeometry):Float64Array{
 const p=geometry.attributes.position,index=geometry.index,count=index?index.count:p.count,step=CHUNK*3,out=new Float64Array(Math.ceil(count/step)*6);
 for(let start=0,o=0;start<count;start+=step,o+=6){
  const end=Math.min(count,start+step);let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
  for(let i=start;i<end;i++){const k=index?index.getX(i):i,x=p.getX(k),y=p.getY(k),z=p.getZ(k);
   if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;if(z>z1)z1=z;}
  // A hair wider, so rounding never drops a triangle the ray grazes.
  out[o]=x0-SLACK;out[o+1]=y0-SLACK;out[o+2]=z0-SLACK;out[o+3]=x1+SLACK;out[o+4]=y1+SLACK;out[o+5]=z1+SLACK;
 }
 return out;
}
/**
 * Fitting a hand casts a few thousand rays, and three.js tests every triangle of each part a ray may touch. While the hand
 * is built, parts test only the runs of triangles whose bounds the ray meets. The hits are the ones three.js finds itself:
 * its own test runs on those triangles. Returns the call that puts the normal cast back.
 */
export function chunkRaycasts(meshes:Iterable<T.Mesh>):()=>void{
 const changed:T.Mesh[]=[];
 for(const mesh of meshes){
  const geometry=mesh.geometry,position=geometry.attributes.position,count=geometry.index?.count??position?.count??0;
  if(count<=CHUNK*6||Object.hasOwn(mesh,'raycast')||geometry.drawRange.start!==0||geometry.drawRange.count!==Infinity||mesh.morphTargetInfluences?.length)continue;
  let bounds:Float64Array|undefined;
  const cast=(mesh as unknown as Caster)._computeIntersections;
  mesh.raycast=function(this:T.Mesh,raycaster:T.Raycaster,hits:T.Intersection[]){
   if(!geometry.boundingSphere)geometry.computeBoundingSphere();
   world.copy(geometry.boundingSphere!).applyMatrix4(this.matrixWorld);near.copy(raycaster.ray).recast(raycaster.near);
   if(!world.containsPoint(near.origin)&&(near.intersectSphere(world,at)===null||near.origin.distanceToSquared(at)>(raycaster.far-raycaster.near)**2))return;
   local.copy(raycaster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert());
   bounds??=chunkBounds(geometry);
   const {origin:o,direction:d}=local,ix=1/(d.x||1e-30),iy=1/(d.y||1e-30),iz=1/(d.z||1e-30),range=geometry.drawRange,step=CHUNK*3;
   try{for(let k=0,start=0;k<bounds.length;k+=6,start+=step){
    // Slab test. A ray parallel to an axis divides by a tiny number instead of zero, so no bound is undefined.
    const ax=(bounds[k]-o.x)*ix,bx=(bounds[k+3]-o.x)*ix,ay=(bounds[k+1]-o.y)*iy,by=(bounds[k+4]-o.y)*iy,az=(bounds[k+2]-o.z)*iz,bz=(bounds[k+5]-o.z)*iz;
    let enter=0,leave=Infinity;
    if(ax<bx){if(ax>enter)enter=ax;if(bx<leave)leave=bx;}else{if(bx>enter)enter=bx;if(ax<leave)leave=ax;}
    if(ay<by){if(ay>enter)enter=ay;if(by<leave)leave=by;}else{if(by>enter)enter=by;if(ay<leave)leave=ay;}
    if(az<bz){if(az>enter)enter=az;if(bz<leave)leave=bz;}else{if(bz>enter)enter=bz;if(az<leave)leave=az;}
    if(enter>leave)continue;
    range.start=start;range.count=step;cast.call(this,raycaster,hits,local);
   }}finally{range.start=0;range.count=Infinity;}
  };
  changed.push(mesh);
 }
 return ()=>{for(const mesh of changed)delete (mesh as {raycast?:unknown}).raycast;};
}

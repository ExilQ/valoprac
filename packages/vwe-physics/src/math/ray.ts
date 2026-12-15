import {Vec3,type Vec3Like} from './vec3';
import type {Box3} from './box3';
/**
 * Ray with origin and direction. `intersectBox` is the three.js r180 slab test
 * kept expression for expression (including its NaN handling), so hit points
 * match the reference bit for bit.
 * Portions derived from three.js, MIT License, Copyright © 2010-2025 three.js authors.
 */
export class Ray {
 constructor(public origin=new Vec3(),public direction=new Vec3(0,0,-1)){}
 set(origin:Vec3Like,direction:Vec3Like){this.origin.copy(origin);this.direction.copy(direction);return this;}
 at(t:number,target:Vec3){return target.copy(this.origin).addScaledVector(this.direction,t);}
 intersectBox(box:Box3,target:Vec3):Vec3|null{
  let tmin:number,tmax:number,tymin:number,tymax:number,tzmin:number,tzmax:number;
  const invdirx=1/this.direction.x,invdiry=1/this.direction.y,invdirz=1/this.direction.z,origin=this.origin;
  if(invdirx>=0){tmin=(box.min.x-origin.x)*invdirx;tmax=(box.max.x-origin.x)*invdirx;}
  else{tmin=(box.max.x-origin.x)*invdirx;tmax=(box.min.x-origin.x)*invdirx;}
  if(invdiry>=0){tymin=(box.min.y-origin.y)*invdiry;tymax=(box.max.y-origin.y)*invdiry;}
  else{tymin=(box.max.y-origin.y)*invdiry;tymax=(box.min.y-origin.y)*invdiry;}
  if(tmin>tymax||tymin>tmax)return null;
  if(tymin>tmin||isNaN(tmin))tmin=tymin;
  if(tymax<tmax||isNaN(tmax))tmax=tymax;
  if(invdirz>=0){tzmin=(box.min.z-origin.z)*invdirz;tzmax=(box.max.z-origin.z)*invdirz;}
  else{tzmin=(box.max.z-origin.z)*invdirz;tzmax=(box.min.z-origin.z)*invdirz;}
  if(tmin>tzmax||tzmin>tmax)return null;
  if(tzmin>tmin||tmin!==tmin)tmin=tzmin;
  if(tzmax<tmax||tmax!==tmax)tmax=tzmax;
  if(tmax<0)return null;
  return this.at(tmin>=0?tmin:tmax,target);
 }
}

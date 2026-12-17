import {Vec3,type Vec3Like} from './vec3';
const edge1=new Vec3(),edge2=new Vec3(),normal=new Vec3(),diff=new Vec3();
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
 /** three.js r180 Moller-Trumbore test, expression for expression. With
  * backfaceCulling a triangle is hit only from its front (counter-clockwise) side. */
 intersectTriangle(a:Vec3Like,b:Vec3Like,c:Vec3Like,backfaceCulling:boolean,target:Vec3):Vec3|null{
  edge1.subVectors(b,a);edge2.subVectors(c,a);normal.crossVectors(edge1,edge2);
  let DdN=this.direction.dot(normal),sign:number;
  if(DdN>0){if(backfaceCulling)return null;sign=1;}
  else if(DdN<0){sign=-1;DdN=-DdN;}
  else return null;
  diff.subVectors(this.origin,a);
  const DdQxE2=sign*this.direction.dot(edge2.crossVectors(diff,edge2));
  if(DdQxE2<0)return null;
  const DdE1xQ=sign*this.direction.dot(edge1.cross(diff));
  if(DdE1xQ<0)return null;
  if(DdQxE2+DdE1xQ>DdN)return null;
  const QdN=-sign*diff.dot(normal);
  if(QdN<0)return null;
  return this.at(QdN/DdN,target);
 }
}

import type {Ray} from './ray';
import type {Vec3Like} from './vec3';
/**
 * Column-major 4x4 matrix, the layout WebGL and three.js use. Only what posing
 * a shape needs. Every method follows three.js r180 operation for operation, so
 * a cast through a pose gives the same bits as the game's own matrices did.
 * Portions derived from three.js, MIT License, Copyright © 2010-2025 three.js authors.
 */
export interface MatrixLike {readonly elements:ArrayLike<number>;}
export class Mat4 implements MatrixLike {
 readonly elements:number[]=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
 copy(m:MatrixLike){const a=this.elements,b=m.elements;for(let i=0;i<16;i++)a[i]=b[i];return this;}
 clone(){return new Mat4().copy(this);}
 /** Scales the matrix's own axes, as a mesh with that scale would be drawn. */
 scale(v:Vec3Like){const e=this.elements,{x,y,z}=v;for(let i=0;i<4;i++){e[i]*=x;e[i+4]*=y;e[i+8]*=z;}return this;}
 /** Becomes the inverse; all zeros when there is none. */
 invert(){
  const e=this.elements,n11=e[0],n21=e[1],n31=e[2],n41=e[3],n12=e[4],n22=e[5],n32=e[6],n42=e[7],n13=e[8],n23=e[9],n33=e[10],n43=e[11],n14=e[12],n24=e[13],n34=e[14],n44=e[15];
  const t11=n23*n34*n42-n24*n33*n42+n24*n32*n43-n22*n34*n43-n23*n32*n44+n22*n33*n44;
  const t12=n14*n33*n42-n13*n34*n42-n14*n32*n43+n12*n34*n43+n13*n32*n44-n12*n33*n44;
  const t13=n13*n24*n42-n14*n23*n42+n14*n22*n43-n12*n24*n43-n13*n22*n44+n12*n23*n44;
  const t14=n14*n23*n32-n13*n24*n32-n14*n22*n33+n12*n24*n33+n13*n22*n34-n12*n23*n34;
  const det=n11*t11+n21*t12+n31*t13+n41*t14;if(det===0){e.fill(0);return this;}
  const k=1/det;
  e[0]=t11*k;
  e[1]=(n24*n33*n41-n23*n34*n41-n24*n31*n43+n21*n34*n43+n23*n31*n44-n21*n33*n44)*k;
  e[2]=(n22*n34*n41-n24*n32*n41+n24*n31*n42-n21*n34*n42-n22*n31*n44+n21*n32*n44)*k;
  e[3]=(n23*n32*n41-n22*n33*n41-n23*n31*n42+n21*n33*n42+n22*n31*n43-n21*n32*n43)*k;
  e[4]=t12*k;
  e[5]=(n13*n34*n41-n14*n33*n41+n14*n31*n43-n11*n34*n43-n13*n31*n44+n11*n33*n44)*k;
  e[6]=(n14*n32*n41-n12*n34*n41-n14*n31*n42+n11*n34*n42+n12*n31*n44-n11*n32*n44)*k;
  e[7]=(n12*n33*n41-n13*n32*n41+n13*n31*n42-n11*n33*n42-n12*n31*n43+n11*n32*n43)*k;
  e[8]=t13*k;
  e[9]=(n14*n23*n41-n13*n24*n41-n14*n21*n43+n11*n24*n43+n13*n21*n44-n11*n23*n44)*k;
  e[10]=(n12*n24*n41-n14*n22*n41+n14*n21*n42-n11*n24*n42-n12*n21*n44+n11*n22*n44)*k;
  e[11]=(n13*n22*n41-n12*n23*n41-n13*n21*n42+n11*n23*n42+n12*n21*n43-n11*n22*n43)*k;
  e[12]=t14*k;
  e[13]=(n13*n24*n31-n14*n23*n31+n14*n21*n33-n11*n24*n33-n13*n21*n34+n11*n23*n34)*k;
  e[14]=(n14*n22*n31-n12*n24*n31-n14*n21*n32+n11*n24*n32+n12*n21*n34-n11*n22*n34)*k;
  e[15]=(n12*n23*n31-n13*n22*n31+n13*n21*n32-n11*n23*n32-n12*n21*n33+n11*n22*n33)*k;
  return this;
 }
 /** Moves a point through the matrix, in place. */
 point<T extends Vec3Like>(v:T):T{
  const e=this.elements,{x,y,z}=v,w=1/(e[3]*x+e[7]*y+e[11]*z+e[15]);
  v.x=(e[0]*x+e[4]*y+e[8]*z+e[12])*w;v.y=(e[1]*x+e[5]*y+e[9]*z+e[13])*w;v.z=(e[2]*x+e[6]*y+e[10]*z+e[14])*w;return v;
 }
 /** Moves a ray through the matrix, in place; its direction stays a unit vector. */
 ray(r:Ray):Ray{
  this.point(r.origin);const e=this.elements,{x,y,z}=r.direction;
  r.direction.set(e[0]*x+e[4]*y+e[8]*z,e[1]*x+e[5]*y+e[9]*z,e[2]*x+e[6]*y+e[10]*z).normalize();return r;
 }
}

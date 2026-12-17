/**
 * Minimal mutable 3D vector. The method subset and the arithmetic of every
 * method follow three.js r180 operation for operation (normalize divides by
 * multiplying with 1/length, distanceTo is sqrt of the squared sum), so ported
 * simulation code produces the same bits without depending on a renderer.
 * Portions derived from three.js, MIT License, Copyright © 2010-2025 three.js authors.
 */
export interface Vec3Like {x:number;y:number;z:number;}
export class Vec3 implements Vec3Like {
 constructor(public x=0,public y=0,public z=0){}
 set(x:number,y:number,z:number){this.x=x;this.y=y;this.z=z;return this;}
 copy(v:Vec3Like){this.x=v.x;this.y=v.y;this.z=v.z;return this;}
 clone(){return new Vec3(this.x,this.y,this.z);}
 add(v:Vec3Like){this.x+=v.x;this.y+=v.y;this.z+=v.z;return this;}
 sub(v:Vec3Like){this.x-=v.x;this.y-=v.y;this.z-=v.z;return this;}
 addVectors(a:Vec3Like,b:Vec3Like){this.x=a.x+b.x;this.y=a.y+b.y;this.z=a.z+b.z;return this;}
 subVectors(a:Vec3Like,b:Vec3Like){this.x=a.x-b.x;this.y=a.y-b.y;this.z=a.z-b.z;return this;}
 min(v:Vec3Like){this.x=Math.min(this.x,v.x);this.y=Math.min(this.y,v.y);this.z=Math.min(this.z,v.z);return this;}
 max(v:Vec3Like){this.x=Math.max(this.x,v.x);this.y=Math.max(this.y,v.y);this.z=Math.max(this.z,v.z);return this;}
 cross(v:Vec3Like){return this.crossVectors(this,v);}
 /** Reads every component first, so `a` or `b` may be this vector. */
 crossVectors(a:Vec3Like,b:Vec3Like){const ax=a.x,ay=a.y,az=a.z,bx=b.x,by=b.y,bz=b.z;
  this.x=ay*bz-az*by;this.y=az*bx-ax*bz;this.z=ax*by-ay*bx;return this;}
 addScaledVector(v:Vec3Like,s:number){this.x+=v.x*s;this.y+=v.y*s;this.z+=v.z*s;return this;}
 multiplyScalar(s:number){this.x*=s;this.y*=s;this.z*=s;return this;}
 divideScalar(s:number){return this.multiplyScalar(1/s);}
 negate(){this.x=-this.x;this.y=-this.y;this.z=-this.z;return this;}
 dot(v:Vec3Like){return this.x*v.x+this.y*v.y+this.z*v.z;}
 lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z;}
 length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z);}
 normalize(){return this.divideScalar(this.length()||1);}
 distanceToSquared(v:Vec3Like){const dx=this.x-v.x,dy=this.y-v.y,dz=this.z-v.z;return dx*dx+dy*dy+dz*dz;}
 distanceTo(v:Vec3Like){return Math.sqrt(this.distanceToSquared(v));}
 equals(v:Vec3Like){return v.x===this.x&&v.y===this.y&&v.z===this.z;}
 toArray(array:number[]=[],offset=0){array[offset]=this.x;array[offset+1]=this.y;array[offset+2]=this.z;return array;}
}
export const plain=(v:Vec3Like):Vec3Like=>({x:v.x,y:v.y,z:v.z});

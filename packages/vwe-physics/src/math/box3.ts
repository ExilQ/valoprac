import {Vec3,type Vec3Like} from './vec3';
/** Axis-aligned box. `min` and `max` are owned vectors; edit them in place and
 * re-register the obstacle list with the broadphase afterwards. The growth and
 * measure methods follow three.js r180 operation for operation. */
export class Box3 {
 constructor(public min=new Vec3(Infinity,Infinity,Infinity),public max=new Vec3(-Infinity,-Infinity,-Infinity)){}
 static fromCenter(x:number,y:number,z:number,w:number,h:number,d:number){return new Box3(new Vec3(x-w/2,y-h/2,z-d/2),new Vec3(x+w/2,y+h/2,z+d/2));}
 clone(){return new Box3(this.min.clone(),this.max.clone());}
 isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y||this.max.z<this.min.z;}
 expandByPoint(point:Vec3Like){this.min.min(point);this.max.max(point);return this;}
 union(box:Box3){this.min.min(box.min);this.max.max(box.max);return this;}
 getCenter(target:Vec3){return this.isEmpty()?target.set(0,0,0):target.addVectors(this.min,this.max).multiplyScalar(.5);}
 getSize(target:Vec3){return this.isEmpty()?target.set(0,0,0):target.subVectors(this.max,this.min);}
}

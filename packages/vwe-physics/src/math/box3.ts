import {Vec3} from './vec3';
/** Axis-aligned box. `min` and `max` are owned vectors; edit them in place and
 * re-register the obstacle list with the broadphase afterwards. */
export class Box3 {
 constructor(public min=new Vec3(Infinity,Infinity,Infinity),public max=new Vec3(-Infinity,-Infinity,-Infinity)){}
 static fromCenter(x:number,y:number,z:number,w:number,h:number,d:number){return new Box3(new Vec3(x-w/2,y-h/2,z-d/2),new Vec3(x+w/2,y+h/2,z+d/2));}
 clone(){return new Box3(this.min.clone(),this.max.clone());}
}

import {Box3} from '../math/box3';
import {Vec3} from '../math/vec3';
import type {Obstacle} from '../world/obstacle';
import {emptyScene,facesAgree,type Scene,type SceneObject,type SceneSettings,type Triple} from './scene';

/** One static scene object in the engine's collision form. */
export function obstacleOf(o:SceneObject):Obstacle{
 const [x,y,z]=o.position,[w,h,d]=o.size,f=o.faces&&facesAgree(o.position,o.size,o.faces)?o.faces:null;
 const box=f?new Box3(new Vec3(...f.min),new Vec3(...f.max)):Box3.fromCenter(x,y,z,w,h,d),out:Obstacle={box,kind:o.kind??'wall'};
 if(o.material)out.material=o.material;if(o.surface)out.surfaceId=o.surface;
 if(o.type==='ramp'&&o.ramp)out.ramp={axis:o.ramp.axis,low:box.min.y,high:box.max.y,ascending:o.ramp.ascending};return out;
}
/** The static map of a scene, in the order of its objects. */
export const sceneObstacles=(scene:Scene):Obstacle[]=>scene.objects.filter(o=>o.motion==='static').map(obstacleOf);

/** Centre and size of one span. Rounded to a readable number when that gives the same two ends. */
function fitSpan(min:number,max:number):[number,number,boolean]{
 const centre=(min+max)/2,size=max-min,exact=(c:number,s:number)=>c-s/2===min&&c+s/2===max;
 for(const k of [1e3,1e4,1e6]){const c=Math.round(centre*k)/k,s=Math.round(size*k)/k;if(exact(c,s))return[c,s,true];}
 return[centre,size,exact(centre,size)];
}
/** A box given by two corners, as a scene writes it. `faces` is there only when centre and size alone would not give
 * the corners back bit for bit. */
export function fitBox(min:Triple,max:Triple):Pick<SceneObject,'position'|'size'|'faces'>{
 const [x,y,z]=[0,1,2].map(k=>fitSpan(min[k],max[k]));
 return{position:[x[0],y[0],z[0]],size:[x[1],y[1],z[1]],...(x[2]&&y[2]&&z[2]?{}:{faces:{min,max}})};
}
export interface SolidOptions extends Pick<SceneObject,'kind'|'surface'|'material'|'color'|'name'> {/** Makes it a wedge that rises to the box top. */ramp?:SceneObject['ramp'];}
/** Writes a scene's static map from code. Solids keep the order they are added in, which decides equal-distance hits. */
export class SceneBuilder<T extends SceneObject=SceneObject> {
 readonly scene:Omit<Scene,'objects'>&{objects:T[]};private readonly counts=new Map<string,number>();
 constructor(name:string,settings:Partial<SceneSettings>={}){const empty=emptyScene(name);this.scene={...empty,settings:{...empty.settings,...settings},objects:[]};}
 private id(kind:string){const n=(this.counts.get(kind)??0)+1;this.counts.set(kind,n);return`${kind}-${n}`;}
 private add(at:Pick<SceneObject,'position'|'size'|'faces'>,{ramp,...rest}:SolidOptions):T{
  const o={id:this.id(ramp?'ramp':rest.kind??'wall'),type:ramp?'ramp':'box',motion:'static',...at,...(ramp?{ramp}:{}),...rest} as T;this.scene.objects.push(o);return o;
 }
 /** A solid from corner to corner, in any order. The object may be changed until the scene is built. */
 solid(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,options:SolidOptions={}):T{
  return this.add(fitBox([Math.min(x1,x2),Math.min(y1,y2),Math.min(z1,z2)],[Math.max(x1,x2),Math.max(y1,y2),Math.max(z1,z2)]),options);
 }
 /** A solid from its centre and size. */
 block(x:number,y:number,z:number,w:number,h:number,d:number,options:SolidOptions={}):T{return this.add({position:[x,y,z],size:[w,h,d]},options);}
}

import {SURFACES,type SurfaceId} from '../config/surfaces';
/**
 * A scene is everything the engine needs to build a playable map, as plain JSON.
 * Lengths are metres, y is up, the floor is y=0, positions are centres.
 */
export type Triple=[number,number,number];
export type Quad=[number,number,number,number];
export type SceneObjectType='box'|'ramp'|'sphere'|'capsule';
export type SceneMotion='static'|'dynamic'|'mover';
export type SceneJointType='ball'|'hinge'|'rod'|'rope';
export type SceneZoneType='jump'|'speed'|'wind'|'gravity'|'teleport'|'goal';
export interface SceneObject {
 id:string;name?:string;type:SceneObjectType;motion:SceneMotion;position:Triple;
 /** Width, height, depth. A sphere uses the width; a capsule its width and whole height. */
 size:Triple;
 /** Quaternion x, y, z, w. Dynamic objects only: the map itself is axis-aligned. */
 rotation?:Quad;
 ramp?:{axis:'x'|'z';ascending:1|-1};
 /** Static solids: the exact faces, for a map measured from edge to edge whose centre and size round differently in the
  * last bit. Used only while they agree with position and size, so an editor that moves the solid may leave them behind. */
 faces?:{min:Triple;max:Triple};
 /** Static solids. 'cover' is what a walking body may use as a floor (see groundNear); the default is 'wall'. */
 kind?:'cover'|'wall';
 surface?:SurfaceId;/** Bullet material when it is not the one the surface has. */material?:SurfaceId;color?:string;
 /** kg/m3; the default is 300, a wooden crate. */
 density?:number;friction?:number;restitution?:number;gravityScale?:number;
 /** Counts hits, for shooting targets. */
 target?:boolean;
 /** A mover travels to `to` (a centre) and back, waiting at both ends. */
 path?:{to:Triple;seconds:number;wait:number};
}
export interface SceneJoint {id:string;type:SceneJointType;/** Object ids; null is the world. */a:string;b:string|null;anchorA:Triple;anchorB?:Triple;axis?:Triple;length?:number;}
export interface SceneZone {
 id:string;name?:string;type:SceneZoneType;position:Triple;size:Triple;
 /** jump: launch speed (m/s); speed: run speed factor; wind: acceleration (m/s2); gravity: factor. */
 strength?:number;/** wind */direction?:Triple;/** teleport */target?:Triple;
}
export interface SceneSettings {
 /** m/s2 for bodies and the player. */
 gravity:number;movement:'valorant'|'cs2'|'sourceClassic';runSpeed:number;jumpSpeed:number;/** Newtons the player pushes crates with. */pushForce:number;
}
export interface Scene {format:'vwe-scene';version:1;name:string;settings:SceneSettings;spawn:{position:Triple;yaw:number};objects:SceneObject[];joints:SceneJoint[];zones:SceneZone[];}
export const SCENE_LIMITS=Object.freeze({objects:3000,dynamic:600,movers:40,joints:300,zones:100,extent:500,minSize:.05,maxSize:200,bytes:4_000_000});
export const DEFAULT_SCENE_SETTINGS:Readonly<SceneSettings>=Object.freeze({gravity:20.45,movement:'valorant',runSpeed:5.4,jumpSpeed:6.902,pushForce:900});
export type SceneErrorCode='json'|'format'|'version'|'type'|'range'|'choice'|'duplicate'|'missing'|'limit';
export interface SceneError {/** Where, such as objects[3].size[1]. */path:string;code:SceneErrorCode;message:string;}
export type SceneResult={ok:true;scene:Scene}|{ok:false;errors:SceneError[]};
export const emptyScene=(name='Untitled'):Scene=>({format:'vwe-scene',version:1,name,settings:{...DEFAULT_SCENE_SETTINGS},spawn:{position:[0,0,6],yaw:0},objects:[],joints:[],zones:[]});

const ID=/^[A-Za-z0-9_-]{1,40}$/,COLOR=/^#[0-9a-fA-F]{6}$/,MAX_ERRORS=20;
type Record_=Record<string,unknown>;
class Reader {
 errors:SceneError[]=[];
 fail(path:string,code:SceneErrorCode,message:string){if(this.errors.length<MAX_ERRORS)this.errors.push({path,code,message});}
 object(v:unknown,path:string):Record_|null{if(v===null||typeof v!=='object'||Array.isArray(v)){this.fail(path,'type','expected an object');return null;}return v as Record_;}
 number(v:unknown,path:string,min:number,max:number,fallback:number):number{
  if(typeof v!=='number'||!Number.isFinite(v)){this.fail(path,'type','expected a finite number');return fallback;}
  if(v<min||v>max){this.fail(path,'range',`expected ${min} to ${max}`);return fallback;}return v;}
 optional(o:Record_,key:string,path:string,min:number,max:number):number|undefined{return o[key]===undefined?undefined:this.number(o[key],`${path}.${key}`,min,max,min);}
 choice<T extends string>(v:unknown,path:string,choices:readonly T[]):T{if(typeof v==='string'&&(choices as readonly string[]).includes(v))return v as T;this.fail(path,'choice',`expected one of ${choices.join(', ')}`);return choices[0];}
 triple(v:unknown,path:string,min:number,max:number):Triple{
  if(!Array.isArray(v)||v.length!==3){this.fail(path,'type','expected three numbers');return[min,min,min];}
  return[this.number(v[0],`${path}[0]`,min,max,min),this.number(v[1],`${path}[1]`,min,max,min),this.number(v[2],`${path}[2]`,min,max,min)];}
 text(v:unknown,path:string):string{if(typeof v!=='string'){this.fail(path,'type','expected text');return'';}
  // Control characters have no place in a name and could garble a log or a file list.
  return [...v].filter(c=>c.codePointAt(0)!>31&&c.codePointAt(0)!==127).join('').slice(0,60);}
 id(v:unknown,path:string,seen:Set<string>):string{
  if(typeof v!=='string'||!ID.test(v)){this.fail(path,'type','expected an id of 1 to 40 letters, digits, - or _');return'';}
  if(seen.has(v))this.fail(path,'duplicate',`the id ${v} is used twice`);seen.add(v);return v;}
 list(v:unknown,path:string,limit:number):unknown[]{if(v===undefined)return[];if(!Array.isArray(v)){this.fail(path,'type','expected a list');return[];}
  if(v.length>limit){this.fail(path,'limit',`at most ${limit} entries`);return v.slice(0,limit);}return v;}
}
/** Checks untrusted input and returns a clean scene: unknown keys are dropped and
 * every number is finite and in range. All problems are listed, not only the first. */
export function parseScene(input:unknown):SceneResult{
 const r=new Reader(),L=SCENE_LIMITS,E=L.extent;let value=input;
 if(typeof input==='string'){if(input.length>L.bytes)return{ok:false,errors:[{path:'',code:'limit',message:'the file is too large'}]};
  try{value=JSON.parse(input);}catch{return{ok:false,errors:[{path:'',code:'json',message:'not valid JSON'}]};}}
 const o=r.object(value,'scene');if(!o)return{ok:false,errors:r.errors};
 if(o.format!=='vwe-scene')return{ok:false,errors:[{path:'format',code:'format',message:'not a VWE scene'}]};
 if(o.version!==1)return{ok:false,errors:[{path:'version',code:'version',message:'made with a newer version'}]};
 const scene=emptyScene(o.name===undefined?undefined:r.text(o.name,'name')),s=o.settings===undefined?{}:r.object(o.settings,'settings')??{},d=DEFAULT_SCENE_SETTINGS;
 scene.settings={gravity:r.number(s.gravity??d.gravity,'settings.gravity',0,100,d.gravity),movement:r.choice(s.movement??d.movement,'settings.movement',['valorant','cs2','sourceClassic']),
  runSpeed:r.number(s.runSpeed??d.runSpeed,'settings.runSpeed',1,20,d.runSpeed),jumpSpeed:r.number(s.jumpSpeed??d.jumpSpeed,'settings.jumpSpeed',0,30,d.jumpSpeed),pushForce:r.number(s.pushForce??d.pushForce,'settings.pushForce',0,20000,d.pushForce)};
 if(o.spawn!==undefined){const p=r.object(o.spawn,'spawn');if(p)scene.spawn={position:r.triple(p.position,'spawn.position',-E,E),yaw:r.number(p.yaw??0,'spawn.yaw',-1e4,1e4,0)};
  if(scene.spawn.position[1]<0)r.fail('spawn.position[1]','range','the floor is at 0');}
 const ids=new Set<string>(),objects=new Set<string>();let dynamic=0,movers=0;
 r.list(o.objects,'objects',L.objects).forEach((v,i)=>{const path=`objects[${i}]`,q=r.object(v,path);if(!q)return;
  const type=r.choice(q.type,`${path}.type`,['box','ramp','sphere','capsule']),motion=r.choice(q.motion??'static',`${path}.motion`,['static','dynamic','mover']);
  const out:SceneObject={id:r.id(q.id,`${path}.id`,ids),type,motion,position:r.triple(q.position,`${path}.position`,-E,E),size:r.triple(q.size,`${path}.size`,L.minSize,L.maxSize)};objects.add(out.id);
  if(q.name!==undefined)out.name=r.text(q.name,`${path}.name`);
  if(motion==='dynamic'){dynamic++;if(type==='ramp')r.fail(`${path}.motion`,'choice','a ramp cannot be dynamic');}
  else if(type==='sphere'||type==='capsule')r.fail(`${path}.motion`,'choice','spheres and capsules are always dynamic');
  if(motion==='mover'){movers++;if(type!=='box')r.fail(`${path}.motion`,'choice','only a box can be a mover');}
  if(type==='capsule'&&out.size[1]<out.size[0])r.fail(`${path}.size[1]`,'range','a capsule is at least as tall as it is wide');
  if(q.rotation!==undefined&&motion==='dynamic'){const a=q.rotation;if(!Array.isArray(a)||a.length!==4)r.fail(`${path}.rotation`,'type','expected four numbers');
   else{const n=a.map((c,k)=>r.number(c,`${path}.rotation[${k}]`,-1.001,1.001,0)) as Quad;const l=Math.sqrt(n[0]*n[0]+n[1]*n[1]+n[2]*n[2]+n[3]*n[3]);if(l<.5)r.fail(`${path}.rotation`,'range','not a rotation');else out.rotation=[n[0]/l,n[1]/l,n[2]/l,n[3]/l];}}
  if(type==='ramp'){const a=r.object(q.ramp,`${path}.ramp`);if(a){const up=a.ascending;if(up!==1&&up!==-1)r.fail(`${path}.ramp.ascending`,'choice','expected 1 or -1');out.ramp={axis:r.choice(a.axis,`${path}.ramp.axis`,['x','z']),ascending:up===-1?-1:1};}}
  if(motion==='static'){
   if(q.kind!==undefined)out.kind=r.choice<'cover'|'wall'>(q.kind,`${path}.kind`,['cover','wall']);
   if(q.material!==undefined)out.material=r.choice(q.material,`${path}.material`,Object.keys(SURFACES) as SurfaceId[]);
   if(q.faces!==undefined){const f=r.object(q.faces,`${path}.faces`);if(f){const faces={min:r.triple(f.min,`${path}.faces.min`,-2*E,2*E),max:r.triple(f.max,`${path}.faces.max`,-2*E,2*E)};if(facesAgree(out.position,out.size,faces))out.faces=faces;}}}
  if(q.surface!==undefined)out.surface=r.choice(q.surface,`${path}.surface`,Object.keys(SURFACES) as SurfaceId[]);
  if(q.color!==undefined){if(typeof q.color==='string'&&COLOR.test(q.color))out.color=q.color.toLowerCase();else r.fail(`${path}.color`,'type','expected a color such as #44aa88');}
  for(const [key,min,max] of [['density',1,20000],['friction',0,2],['restitution',0,1],['gravityScale',-2,4]] as const){const n=r.optional(q,key,path,min,max);if(n!==undefined)out[key]=n;}
  if(q.target===true)out.target=true;
  if(motion==='mover'){const p=r.object(q.path,`${path}.path`);if(p)out.path={to:r.triple(p.to,`${path}.path.to`,-E,E),seconds:r.number(p.seconds,`${path}.path.seconds`,.2,120,1),wait:r.number(p.wait??0,`${path}.path.wait`,0,60,0)};}
  scene.objects.push(out);});
 if(dynamic>L.dynamic)r.fail('objects','limit',`at most ${L.dynamic} dynamic objects`);if(movers>L.movers)r.fail('objects','limit',`at most ${L.movers} movers`);
 const movable=new Map(scene.objects.map(q=>[q.id,q.motion!=='static']));
 r.list(o.joints,'joints',L.joints).forEach((v,i)=>{const path=`joints[${i}]`,q=r.object(v,path);if(!q)return;const type=r.choice(q.type,`${path}.type`,['ball','hinge','rod','rope']);
  const end=(value:unknown,key:string)=>{if(typeof value!=='string'||!objects.has(value)){r.fail(`${path}.${key}`,'missing','no object has this id');return'';}if(!movable.get(value))r.fail(`${path}.${key}`,'choice','a joint needs a dynamic object or a mover');return value;};
  const out:SceneJoint={id:r.id(q.id,`${path}.id`,ids),type,a:end(q.a,'a'),b:q.b===null||q.b===undefined?null:end(q.b,'b'),anchorA:r.triple(q.anchorA,`${path}.anchorA`,-E,E)};
  if(out.a&&out.a===out.b)r.fail(`${path}.b`,'choice','a joint needs two different objects');
  if(q.anchorB!==undefined)out.anchorB=r.triple(q.anchorB,`${path}.anchorB`,-E,E);
  if(q.axis!==undefined){out.axis=r.triple(q.axis,`${path}.axis`,-1.001,1.001);if(out.axis[0]*out.axis[0]+out.axis[1]*out.axis[1]+out.axis[2]*out.axis[2]<.1)r.fail(`${path}.axis`,'range','not a direction');}
  const length=r.optional(q,'length',path,0,E);if(length!==undefined)out.length=length;scene.joints.push(out);});
 r.list(o.zones,'zones',L.zones).forEach((v,i)=>{const path=`zones[${i}]`,q=r.object(v,path);if(!q)return;const type=r.choice(q.type,`${path}.type`,['jump','speed','wind','gravity','teleport','goal']);
  const out:SceneZone={id:r.id(q.id,`${path}.id`,ids),type,position:r.triple(q.position,`${path}.position`,-E,E),size:r.triple(q.size,`${path}.size`,L.minSize,L.maxSize)};
  if(q.name!==undefined)out.name=r.text(q.name,`${path}.name`);
  const range=ZONE_STRENGTH[type];if(range)out.strength=r.number(q.strength??range[2],`${path}.strength`,range[0],range[1],range[2]);
  if(type==='wind'){out.direction=r.triple(q.direction??[0,1,0],`${path}.direction`,-1.001,1.001);}
  if(type==='teleport'){out.target=r.triple(q.target,`${path}.target`,-E,E);if(out.target[1]<0)r.fail(`${path}.target[1]`,'range','the floor is at 0');}
  scene.zones.push(out);});
 return r.errors.length?{ok:false,errors:r.errors}:{ok:true,scene};
}
const SAME=1e-9;
/** True when the faces are those of a box of this centre and size, up to rounding. */
export function facesAgree(position:Triple,size:Triple,{min,max}:{min:Triple;max:Triple}):boolean{
 for(let k=0;k<3;k++)if(!(Math.abs(position[k]-size[k]/2-min[k])<=SAME&&Math.abs(position[k]+size[k]/2-max[k])<=SAME))return false;return true;
}
/** Smallest, largest and default strength of each zone that has one. */
export const ZONE_STRENGTH:Readonly<Partial<Record<SceneZoneType,readonly [number,number,number]>>>=Object.freeze({jump:[1,40,12],speed:[.1,5,1.6],wind:[0,100,30],gravity:[-2,4,.3]});
/** Stable text for a file: the same scene always gives the same bytes. */
export const serializeScene=(scene:Scene):string=>JSON.stringify(scene,null,1);

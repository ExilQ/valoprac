import {emptyScene,SCENE_LIMITS,ZONE_STRENGTH,type Scene,type SceneJoint,type SceneObject,type SceneSettings,type SceneZone,type Triple} from '@vwe/physics';

/** The editor's document: a scene, what is selected, and every step back and forth. Scenes are never changed in place. */
export interface EditorState {scene:Scene;selection:readonly string[];canUndo:boolean;canRedo:boolean;/** Counts edits, so savers and views see a change. */revision:number;}
export type Entity={kind:'object';value:SceneObject}|{kind:'zone';value:SceneZone};
const HISTORY=120;

export const add=(a:Triple,b:Triple):Triple=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const clean=(n:number)=>Math.round(n*1e4)/1e4;
/** Keeps a centre inside the scene limits and the object on or above the floor. */
export function fitPosition(position:Triple,size:Triple,half=size[1]/2):Triple{
 const e=SCENE_LIMITS.extent,limit=(n:number)=>clean(Math.max(-e,Math.min(e,n)));
 return[limit(position[0]),clean(Math.max(half,Math.min(e,position[1]))),limit(position[2])];
}
/** Half of how high a thing reaches as it lies, turned or not. */
export function halfHeight({type,size,rotation:q}:{type:string;size:Triple;rotation?:SceneObject['rotation']}):number{
 if(!q||type==='sphere')return size[1]/2;const l=q[0]**2+q[1]**2+q[2]**2+q[3]**2||1,x=q[0],y=q[1],z=q[2],w=q[3];
 const up=[2*(x*y+z*w)/l,1-2*(x*x+z*z)/l,2*(y*z-x*w)/l].map(Math.abs);
 return clean(type==='capsule'?size[0]/2+up[1]*Math.max(0,size[1]-size[0])/2:(up[0]*size[0]+up[1]*size[1]+up[2]*size[2])/2);
}
export function fitSize(size:Triple):Triple{const f=(n:number)=>clean(Math.max(SCENE_LIMITS.minSize,Math.min(SCENE_LIMITS.maxSize,n)));return[f(size[0]),f(size[1]),f(size[2])];}
/** Sizes that make sense for the shape: a ball is round, a capsule is at least as tall as it is wide. */
export function shapeSize(type:SceneObject['type'],size:Triple,changed=0):Triple{
 const s=fitSize(size);if(type==='sphere')return[s[changed],s[changed],s[changed]];
 if(type==='capsule'){const w=changed===2?s[2]:s[0];return[w,Math.max(w,s[1]),w];}
 return s;
}
/** Longest id a scene file may have. */
const ID_LENGTH=40;
export function freshId(scene:Scene,prefix:string):string{
 const used=new Set([...scene.objects,...scene.joints,...scene.zones].map(o=>o.id)),id=(n:number)=>`${prefix.slice(0,ID_LENGTH-1-String(n).length)}-${n}`;
 let n=used.size+1;while(used.has(id(n)))n++;return id(n);
}
/** A group of new things with ids of their own, renamed so they fit into any scene. */
export interface Piece {objects?:SceneObject[];joints?:SceneJoint[];zones?:SceneZone[];}
function place(scene:Scene,piece:Piece,offset:Triple):{scene:Scene;ids:string[]}{
 const ids=new Map<string,string>();let next:Scene={...scene,objects:[...scene.objects],joints:[...scene.joints],zones:[...scene.zones]};const picked:string[]=[];
 const rename=(id:string)=>{const fresh=freshId(next,id.replace(/-\d+$/,''));ids.set(id,fresh);return fresh;};
 for(const o of piece.objects??[]){const id=rename(o.id);picked.push(id);
  const position=add(o.position,offset);next.objects.push({...o,id,position,...(o.path?{path:{...o.path,to:add(o.path.to,offset)}}:{})});}
 for(const z of piece.zones??[]){const id=rename(z.id);picked.push(id);next.zones.push({...z,id,position:add(z.position,offset),...(z.target?{target:add(z.target,offset)}:{})});}
 for(const j of piece.joints??[]){const a=ids.get(j.a),b=j.b===null?null:ids.get(j.b);if(!a||b===undefined)continue;
  next.joints.push({...j,id:rename(j.id),a,b,anchorA:add(j.anchorA,offset),...(j.anchorB?{anchorB:add(j.anchorB,offset)}:{})});}
 next={...next};return{scene:next,ids:picked};
}
/** The free place nearest to a point, so a click on the toolbar never puts one thing inside another. Zones may overlap. */
export function clearSpot(scene:Scene,piece:Piece,at:Triple,step=.5):Triple{
 const parts=piece.objects??[],meets=(dx:number,dz:number)=>parts.some(p=>scene.objects.some(o=>[at[0]+dx,at[1],at[2]+dz].every((d,i)=>
  Math.abs(p.position[i]+d-o.position[i])<(p.size[i]+o.size[i])/2-.01)));
 if(!parts.length||!meets(0,0))return at;
 for(let ring=1;ring<=24;ring++){
  let best:Triple|null=null,near=Infinity;
  for(let x=-ring;x<=ring;x++)for(let z=-ring;z<=ring;z++){
   if(Math.max(Math.abs(x),Math.abs(z))!==ring)continue;const far=x*x+z*z;
   if(far<near&&!meets(x*step,z*step)){near=far;best=[clean(at[0]+x*step),at[1],clean(at[2]+z*step)];}}
  if(best)return best;}
 return at;
}
export function overLimit(scene:Scene):boolean{
 const L=SCENE_LIMITS,dynamic=scene.objects.filter(o=>o.motion==='dynamic').length,movers=scene.objects.filter(o=>o.motion==='mover').length;
 return scene.objects.length>L.objects||dynamic>L.dynamic||movers>L.movers||scene.joints.length>L.joints||scene.zones.length>L.zones;
}

/** Whether something lies where a scene file may not have it. Such a map could be saved but not opened again. */
export function outOfRange(scene:Scene):boolean{
 const E=SCENE_LIMITS.extent,off=(p?:Triple)=>p!==undefined&&p.some(n=>!(Math.abs(n)<=E));
 return off(scene.spawn.position)||scene.objects.some(o=>off(o.position)||off(o.path?.to))||scene.zones.some(z=>off(z.position)||off(z.target))||
  scene.joints.some(j=>off(j.anchorA)||off(j.anchorB)||(j.length??0)>E);
}
type Quat=NonNullable<SceneObject['rotation']>;
const fine=(p:Triple):Triple=>p.map(n=>Math.round(n*1e6)/1e6||0) as unknown as Triple,near=(a:Triple,b:Triple)=>a.every((n,k)=>Math.abs(n-b[k])<1e-6);
function turned(p:Triple,q:Quat|undefined,back=false):Triple{
 if(!q)return p;const l=Math.hypot(...q)||1,k=back?-1:1,x=q[0]/l*k,y=q[1]/l*k,z=q[2]/l*k,w=q[3]/l,a=2*(y*p[2]-z*p[1]),b=2*(z*p[0]-x*p[2]),c=2*(x*p[1]-y*p[0]);
 return[p[0]+w*a+y*c-z*b,p[1]+w*b+z*a-x*c,p[2]+w*c+x*b-y*a];
}
const unit=(d:Triple):Triple=>{const l=Math.hypot(...d)||1;return fine([d[0]/l,d[1]/l,d[2]/l]);};
/** Where a point and a direction fixed to a thing go when the thing goes. */
interface Way {point:(p:Triple)=>Triple;direction?:(d:Triple)=>Triple;/** Only its size changed: a pin it shares with another thing stays where it is. */resized?:boolean;}
function wayOf(o:SceneObject,n:SceneObject):Way|null{
 const same=(a?:readonly number[],b?:readonly number[])=>a===b||!!a&&!!b&&a.every((v,k)=>v===b[k]),turn=!same(o.rotation,n.rotation),size=!same(o.size,n.size);
 if(!turn&&!size&&same(o.position,n.position))return null;const direction=(d:Triple)=>turned(turned(d,o.rotation,true),n.rotation);
 return{resized:size&&!turn,direction:turn?d=>fine(direction(d)):undefined,point:p=>{
  const at=turned([p[0]-o.position[0],p[1]-o.position[1],p[2]-o.position[2]],o.rotation,true),k=at.map((v,i)=>v*n.size[i]/o.size[i]) as unknown as Triple;
  return fine(add(turned(k,n.rotation),n.position));}};
}
/** Joint points and hinge axes go along with what they hold. `anchored`: the far end of a rope to the world stays. */
function follow(joints:SceneJoint[],way:(id:string)=>Way|null,anchored:boolean):SceneJoint[]{
 return joints.map(j=>{const soft=j.type==='rope'||j.type==='rod',held=(w:Way|null)=>w?.resized&&!soft&&j.b!==null?null:w;
  const a=held(way(j.a)),b=j.b===null?(soft&&anchored?null:a):held(way(j.b));if(!a&&!b)return j;
  // A joint without a second point holds both things at the first. Once they go different ways, the point parts in two.
  const from=j.anchorB??j.anchorA,anchorA=a?a.point(j.anchorA):j.anchorA,anchorB=b?b.point(from):from,axis=j.axis&&a?.direction?unit(a.direction(j.axis)):j.axis;
  // Files take directions of any length up to one per component, which a turn can pass; the engine wants only the direction.
  return{...j,anchorA,...(j.anchorB||soft||!near(anchorA,anchorB)?{anchorB}:{}),...(axis?{axis}:{})};});
}
export class Editor {
 /** Why the last edit was turned down. */
 refused:'full'|'outside'|null=null;
 private past:{scene:Scene;selection:readonly string[]}[]=[];private future:{scene:Scene;selection:readonly string[]}[]=[];
 private mergeKey='';private listeners=new Set<()=>void>();private state:EditorState;
 constructor(scene:Scene=emptyScene()){this.state={scene,selection:[],canUndo:false,canRedo:false,revision:0};}
 subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
 get=()=>this.state;
 get scene(){return this.state.scene;}
 private publish(next:Partial<EditorState>){this.state={...this.state,...next,canUndo:this.past.length>0,canRedo:this.future.length>0};for(const l of this.listeners)l();}
 /** Replaces the document and forgets its history. */
 open(scene:Scene){this.past=[];this.future=[];this.mergeKey='';this.publish({scene,selection:[],revision:this.state.revision+1});}
 /** One undoable step. Steps with the same non-empty key in a row (a drag, a slider) become one. */
 commit(scene:Scene,selection:readonly string[]=this.state.selection,key=''):boolean{
  if(scene===this.state.scene){this.select(selection);return true;}
  this.refused=overLimit(scene)&&!overLimit(this.state.scene)?'full':outOfRange(scene)&&!outOfRange(this.state.scene)?'outside':null;if(this.refused)return false;
  if(!key||key!==this.mergeKey){this.past.push({scene:this.state.scene,selection:this.state.selection});if(this.past.length>HISTORY)this.past.shift();}
  this.mergeKey=key;this.future=[];this.publish({scene,selection,revision:this.state.revision+1});return true;
 }
 /** Ends a run of merged steps. */
 settle(){this.mergeKey='';}
 undo(){const last=this.past.pop();if(!last)return;this.future.push({scene:this.state.scene,selection:this.state.selection});this.settle();this.publish({...last,revision:this.state.revision+1});}
 redo(){const next=this.future.pop();if(!next)return;this.past.push({scene:this.state.scene,selection:this.state.selection});this.settle();this.publish({...next,revision:this.state.revision+1});}
 select(ids:readonly string[]){if(ids.length===this.state.selection.length&&ids.every((id,i)=>id===this.state.selection[i]))return;this.settle();this.publish({selection:ids});}
 toggle(id:string){const s=this.state.selection;this.select(s.includes(id)?s.filter(x=>x!==id):[...s,id]);}
 entity(id:string):Entity|null{
  const o=this.scene.objects.find(x=>x.id===id);if(o)return{kind:'object',value:o};const z=this.scene.zones.find(x=>x.id===id);return z?{kind:'zone',value:z}:null;}
 get selected():Entity[]{return this.state.selection.map(id=>this.entity(id)).filter((e):e is Entity=>e!==null);}
 insert(piece:Piece,at:Triple):string[]|null{const {scene,ids}=place(this.scene,piece,at);return this.commit(scene,ids)?ids:null;}
 patchObjects(ids:readonly string[],change:(o:SceneObject)=>SceneObject,key=''){
  const set=new Set(ids),ways=new Map<string,Way>();let touched=false;
  const objects=this.scene.objects.map(o=>{if(!set.has(o.id))return o;const n=change(o);if(n!==o)touched=true;const w=wayOf(o,n);if(w)ways.set(o.id,w);return n;});
  if(touched)this.commit({...this.scene,objects,joints:ways.size?follow(this.scene.joints,id=>ways.get(id)??null,true):this.scene.joints},this.state.selection,key);
 }
 patchZones(ids:readonly string[],change:(z:SceneZone)=>SceneZone,
  key=''){const set=new Set(ids);this.commit({...this.scene,zones:this.scene.zones.map(z=>set.has(z.id)?change(z):z)},this.state.selection,key);}
 settings(patch:Partial<SceneSettings>,key=''){this.commit({...this.scene,settings:{...this.scene.settings,...patch}},this.state.selection,key);}
 rename(name:string){this.commit({...this.scene,name:name.slice(0,60)},this.state.selection,'name');}
 spawnAt(position:Triple,yaw:number){this.commit({...this.scene,spawn:{position:[clean(position[0]),clean(Math.max(0,position[1])),clean(position[2])],yaw:clean(yaw)}});}
 /** Moves the selection together; joints and mover paths go along with what they belong to. */
 move(ids:readonly string[],by:Triple,key=''){
  if(!by[0]&&!by[1]&&!by[2])return;const set=new Set(ids),s=this.scene;let drop=by[1];
  // The whole group stops at the floor, so its shape is kept.
  for(const e of [...s.objects,...s.zones])if(set.has(e.id))drop=Math.max(drop,halfHeight(e)-e.position[1]);
  const d:Triple=[by[0],drop,by[2]];this.shift(id=>set.has(id)?d:null,key);
 }
 /** Puts every object at the same coordinate on one axis; each travels its own way there. */
 align(ids:readonly string[],axis:0|1|2,value:number,key=''){
  const ways=new Map<string,Triple>();for(const o of this.scene.objects){if(!ids.includes(o.id))continue;
   const to=[...o.position] as [number,number,number];to[axis]=value;const at=fitPosition(to,o.size,halfHeight(o)),way=at.map((n,k)=>n-o.position[k]) as [number,number,number];
    if(way.some(n=>n))ways.set(o.id,way);}
  if(ways.size)this.shift(id=>ways.get(id)??null,key);
 }
 private shift(way:(id:string)=>Triple|null,key:string){
  const s=this.scene,objects=s.objects.map(o=>{const d=way(o.id);if(!d)return o;
   return{...o,position:fitPosition(add(o.position,d),o.size,halfHeight(o)),...(o.path?{path:{...o.path,to:fitPosition(add(o.path.to,d),o.size)}}:{})};});
  const zones=s.zones.map(z=>{const d=way(z.id);return d?{...z,position:fitPosition(add(z.position,d),z.size)}:z;});
  const joints=follow(s.joints,id=>{const d=way(id);return d&&{point:p=>add(p,d)};},false);
  this.commit({...s,objects,zones,joints},this.state.selection,key);
 }
 remove(ids:readonly string[]=this.state.selection){
  if(!ids.length)return;const set=new Set(ids),s=this.scene;
  this.commit({...s,objects:s.objects.filter(o=>!set.has(o.id)),zones:s.zones.filter(z=>!set.has(z.id)),joints:s.joints.filter(j=>!set.has(j.id)&&!set.has(j.a)&&(j.b===null||!set.has(j.b)))},[]);
 }
 removeJoint(id:string){this.commit({...this.scene,joints:this.scene.joints.filter(j=>j.id!==id)});}
 /** A copy beside the original, selected. */
 duplicate(ids:readonly string[]=this.state.selection):boolean{
  const set=new Set(ids),s=this.scene,objects=s.objects.filter(o=>set.has(o.id)),zones=s.zones.filter(z=>set.has(z.id));if(!objects.length&&!zones.length)return true;
  const joints=s.joints.filter(j=>set.has(j.a)&&(j.b===null||set.has(j.b)));let low=Infinity,high=-Infinity;
  for(const e of [...objects,...zones]){low=Math.min(low,e.position[0]-e.size[0]/2);high=Math.max(high,e.position[0]+e.size[0]/2);}
  // At the edge of the world the copy goes to the other side.
  const width=clean(high-low);return[width,-width].some(x=>this.insert({objects,zones,joints},[x,0,0])!==null);
 }
 /** Turns the selection a quarter around its middle. The static map stays on its axes, so sizes swap instead. */
 quarterTurn(ids:readonly string[]=this.state.selection){
  const set=new Set(ids),s=this.scene,all=[...s.objects,...s.zones].filter(e=>set.has(e.id));if(!all.length)return;
  let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
  for(const e of all){x0=Math.min(x0,e.position[0]-e.size[0]/2);x1=Math.max(x1,e.position[0]+e.size[0]/2);z0=Math.min(z0,e.position[2]-e.size[2]/2);z1=Math.max(z1,e.position[2]+e.size[2]/2);}
  const cx=(x0+x1)/2,cz=(z0+z1)/2,spin=(p:Triple):Triple=>[clean(cx+(p[2]-cz)),p[1],clean(cz-(p[0]-cx))],swap=(q:Triple):Triple=>[q[2],q[1],q[0]],h=Math.SQRT1_2;
  const objects=s.objects.map(o=>{if(!set.has(o.id))return o;const position=spin(o.position);
   if(o.motion==='dynamic'){const [x,y,z,w]=o.rotation??[0,0,0,1];return{...o,position,rotation:[h*(x+z),h*(y+w),h*(z-x),h*(w-y)] as [number,number,number,number]};}
   // A quarter turn takes +x to -z and +z to +x.
   const ramp=o.ramp&&(o.ramp.axis==='x'?{axis:'z' as const,ascending:-o.ramp.ascending as 1|-1}:{axis:'x' as const,ascending:o.ramp.ascending});
   return{...o,position,size:swap(o.size),...(ramp?{ramp}:{}),...(o.path?{path:{...o.path,to:spin(o.path.to)}}:{})};});
  const zones=s.zones.map(z=>set.has(z.id)?{...z,position:spin(z.position),size:swap(z.size),...(z.direction?{direction:[z.direction[2],z.direction[1],-z.direction[0]] as Triple}:{})}:z);
  const spun:Way={point:spin,direction:d=>[d[2],d[1],-d[0]]},joints=follow(s.joints,id=>set.has(id)?spun:null,false);
  this.commit({...s,objects,zones,joints});
 }
 /** `changed` is the axis that was pulled; a round thing takes its size from that one. */
 resize(id:string,size:Triple,position:Triple,key='',changed?:number){
  const e=this.entity(id);if(!e)return;
  if(e.kind==='zone'){const s=fitSize(size);this.patchZones([id],z=>({...z,size:s,position:fitPosition(position,s)}),key);return;}
  const s=shapeSize(e.value.type,size,changed??[0,1,2].find(k=>Math.abs(size[k]-e.value.size[k])>1e-6)??0);
   this.patchObjects([id],o=>({...o,size:s,position:fitPosition(position,s,halfHeight({...o,size:s}))}),key);
 }
 /** Changes how a thing moves and drops what no longer applies. */
 setMotion(ids:readonly string[],motion:SceneObject['motion']){
  const kept=new Set(ids),before=new Map(this.scene.objects.map(o=>[o.id,o]));
  const objects=this.scene.objects.map(o=>{if(!kept.has(o.id)||o.motion===motion||o.type==='sphere'||o.type==='capsule'||o.type==='ramp')return o;
   const {rotation:_turn,path:_path,...rest}=o;void _turn;void _path;
   return{...rest,motion,...(motion==='mover'?{path:{to:fitPosition(add(o.position,[0,3,0]),o.size),seconds:3,wait:1}}:{})};});
  const movable=new Map(objects.filter(o=>o.motion!=='static').map(o=>[o.id,o])),way=(id:string)=>{const o=before.get(id),n=movable.get(id);return o&&n?wayOf(o,n):null;};
  this.commit({...this.scene,objects,joints:follow(this.scene.joints,way,true).filter(j=>movable.has(j.a)&&(j.b===null||movable.has(j.b)))});
 }
 /** Joins two selected things, or hangs one from the world above it. */
 connect(type:SceneJoint['type']):boolean{
  const things=this.selected.filter(e=>e.kind==='object'&&e.value.motion!=='static').map(e=>e.value as SceneObject);if(!things.length||things.length>2)return false;
  const [a,b]=things,id=freshId(this.scene,'joint'),top:Triple=[a.position[0],clean(a.position[1]+a.size[1]/2),a.position[2]];let joint:SceneJoint;
  if(!b){const hang:Triple=[top[0],clean(top[1]+2),top[2]];
   joint=type==='rope'||type==='rod'?{id,type,a:a.id,b:null,anchorA:top,anchorB:hang}:
    {id,type,a:a.id,b:null,anchorA:type==='hinge'?[clean(a.position[0]-a.size[0]/2),a.position[1],a.position[2]]:top,...(type==='hinge'?{axis:[0,1,0] as Triple}:{})};}
  else{const mid=add(a.position,b.position).map(n=>clean(n/2)) as Triple;
   joint=type==='rope'||type==='rod'?{id,type,a:a.id,b:b.id,anchorA:a.position,anchorB:b.position}:{id,type,a:a.id,b:b.id,anchorA:mid,...(type==='hinge'?{axis:[0,1,0] as Triple}:{})};}
  return this.commit({...this.scene,joints:[...this.scene.joints,joint]});
 }
}
/** Weight in kilograms, as the engine works it out. */
export function objectMass(o:SceneObject):number{
 const [w,h,d]=o.size,r=w/2,density=o.density??300;
 if(o.type==='sphere')return density*4/3*Math.PI*r**3;if(o.type==='capsule')return density*(Math.PI*r*r*Math.max(0,h-w)+4/3*Math.PI*r**3);return density*w*h*d;
}
export const zoneStrength=(z:SceneZone)=>z.strength??ZONE_STRENGTH[z.type]?.[2]??0;

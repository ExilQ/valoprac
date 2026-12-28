import {
 AmbientLight,BoxGeometry,BufferAttribute,BufferGeometry,Color,ConeGeometry,CylinderGeometry,DirectionalLight,DynamicDrawUsage,EdgesGeometry,Fog,Group,HemisphereLight,InstancedMesh,
 LineBasicMaterial,LineSegments,Matrix4,Mesh,MeshBasicMaterial,MeshStandardMaterial,Object3D,PCFSoftShadowMap,PerspectiveCamera,PlaneGeometry,Quaternion,Scene as ThreeScene,SphereGeometry,
 SRGBColorSpace,Vector2,Vector3,WebGLRenderer,type Material,
} from 'three';
import {halfHeight,shapeSize} from './model';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {TransformControls} from 'three/examples/jsm/controls/TransformControls.js';
import type {Sandbox,Scene,SceneObject,SceneZone,Triple} from '@vwe/physics';
import {pickScene,groundPoint,SPAWN} from './pick';

export type GizmoMode='translate'|'rotate'|'scale';
export interface Overlays {shapes:boolean;contacts:boolean;velocity:boolean;}
export const ZONE_COLORS:Record<SceneZone['type'],string>={jump:'#2fa36b',speed:'#d08a2e',wind:'#4a9fd8',gravity:'#8a6fd0',teleport:'#c0569a',goal:'#d8b52e'};
const DEFAULTS:Record<SceneObject['type'],string>={box:'#8f9aa5',ramp:'#9aa9a0',sphere:'#d86f5a',capsule:'#7a8fd0'};
type Slot='box'|'wedge'|'sphere'|'tube';
interface Part {slot:Slot;index:number;/** Part matrix in the object's frame. */local:Matrix4;}

/** A right-angled wedge in the unit cube, rising towards +x. */
function wedgeGeometry():BufferGeometry{
 const a=[-.5,-.5,-.5],b=[.5,-.5,-.5],c=[.5,.5,-.5],d=[-.5,-.5,.5],e=[.5,-.5,.5],f=[.5,.5,.5];
 const tris=[a,c,b, d,e,f, a,b,e,a,e,d, b,c,f,b,f,e, a,d,f,a,f,c],g=new BufferGeometry();
 g.setAttribute('position',new BufferAttribute(new Float32Array(tris.flat()),3));g.computeVertexNormals();return g;
}
/** Metre lines and dark edges in the object's own frame, so size and rolling can be read at a glance. */
function measured(material:MeshStandardMaterial,round:boolean):MeshStandardMaterial{
 material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 vCell;varying vec3 vSize;varying vec3 vFace;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   vSize=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vCell=position*vSize;vFace=normal;`);
  shader.fragmentShader='varying vec3 vCell;varying vec3 vSize;varying vec3 vFace;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   ${round?`diffuseColor.rgb*=vCell.x*vCell.y*vCell.z>0.?1.:.72;`:`
   vec3 f=abs(vFace);vec2 q,s;if(f.y>.6){q=vCell.xz;s=vSize.xz;}else if(f.x>f.z){q=vCell.zy;s=vSize.zy;}else{q=vCell.xy;s=vSize.xy;}
   vec2 w=fwidth(q)+1e-4,edge=s*.5-abs(q),corner=q+s*.5,cell=abs(fract(corner-.5)-.5);
   float rim=1.-min(smoothstep(.0,1.,(edge.x-.006)/(w.x*1.5)),smoothstep(.0,1.,(edge.y-.006)/(w.y*1.5)));
   float grid=1.-min(smoothstep(.0,1.,cell.x/(w.x*1.2)),smoothstep(.0,1.,cell.y/(w.y*1.2)));
   grid*=1.-smoothstep(.12,.4,max(w.x,w.y));
   diffuseColor.rgb*=1.-.14*grid;diffuseColor.rgb*=1.-.5*rim;`}`);
 };
 // Three.js tells patched materials apart by the text of the patch, which is the same for both kinds.
 material.customProgramCacheKey=()=>round?'measured-round':'measured-flat';
 return material;
}
function floorMaterial():MeshStandardMaterial{
 const m=new MeshStandardMaterial({color:'#c9ced3',roughness:.95});
 m.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 vGround;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGround=(modelMatrix*vec4(position,1.)).xyz;');
  shader.fragmentShader='varying vec3 vGround;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   vec2 p=vGround.xz,w=fwidth(p)+1e-5,a=abs(fract(p-.5)-.5)/w,b=abs(fract(p/5.-.5)-.5)/(w/5.);
   float thin=(1.-min(min(a.x,a.y),1.))*(1.-smoothstep(.1,.45,max(w.x,w.y))),thick=(1.-min(min(b.x,b.y)/1.3,1.))*(1.-smoothstep(.5,2.,max(w.x,w.y)));
   diffuseColor.rgb*=1.-.1*thin-.2*thick;`);
 };
 return m;
}
/** Line segments that are rewritten in place. */
class Lines {
 readonly mesh:LineSegments;private at=0;private position:Float32Array;private color:Float32Array;
 constructor(private capacity:number,over:boolean){
  this.position=new Float32Array(capacity*6);this.color=new Float32Array(capacity*6);
  this.mesh=new LineSegments(this.geometry(),new LineBasicMaterial({vertexColors:true,depthTest:!over,transparent:true}));this.mesh.frustumCulled=false;this.mesh.renderOrder=over?10:2;
 }
 private geometry(){const g=new BufferGeometry();
  for(const [name,data] of [['position',this.position],['color',this.color]] as const){const a=new BufferAttribute(data,3);a.setUsage(DynamicDrawUsage);g.setAttribute(name,a);}return g;}
 begin(){this.at=0;}
 add(ax:number,ay:number,az:number,bx:number,by:number,bz:number,c:Color){
  if(this.at>=this.capacity){this.capacity*=2;const p=new Float32Array(this.capacity*6),q=new Float32Array(this.capacity*6);p.set(this.position);q.set(this.color);this.position=p;
   this.color=q;this.mesh.geometry.dispose();this.mesh.geometry=this.geometry();}
  const i=this.at++*6;this.position.set([ax,ay,az,bx,by,bz],i);this.color.set([c.r,c.g,c.b,c.r,c.g,c.b],i);}
 /** The twelve edges of a box given by its matrix. */
 box(m:Matrix4,c:Color){for(let i=0;i<8;i++)corners[i].set(i&1?.5:-.5,i&2?.5:-.5,i&4?.5:-.5).applyMatrix4(m);
  for(const [a,b] of BOX_EDGES)this.add(corners[a].x,corners[a].y,corners[a].z,corners[b].x,corners[b].y,corners[b].z,c);}
 end(){const g=this.mesh.geometry;g.setDrawRange(0,this.at*2);g.attributes.position.needsUpdate=true;g.attributes.color.needsUpdate=true;this.mesh.visible=this.at>0;}
}
const corners=Array.from({length:8},()=>new Vector3());
const BOX_EDGES=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]] as const;
const ONE=new Vector3(1,1,1),scratch=new Matrix4(),body=new Matrix4(),quaternion=new Quaternion(),point=new Vector3(),other=new Vector3();
const PICKED=new Color('#ff8a1f'),AWAKE=new Color('#1fb36b'),ASLEEP=new Color('#6b7680'),CONTACT=new Color('#e0402f'),SPEED=new Color('#2f7fe0'),ROPE=new Color('#4a4f55'),PATH=new Color('#2f8fc0');

export interface ViewEvents {
 /** The gizmo moved the selection by this much since the last call. */
 onMove(by:Triple):void;onTurn(rotation:[number,number,number,number]):void;onResize(size:Triple,position:Triple,/** The axis that was pulled. */changed:number):void;onDragEnd():void;
}
/** Everything drawn: the scene, the editor's handles and the running simulation. */
export class EngineView {
 readonly renderer:WebGLRenderer;readonly camera=new PerspectiveCamera(60,1,.05,900);readonly orbit:OrbitControls;
 private three=new ThreeScene();private sun=new DirectionalLight('#fff4e2',2.6);private root=new Group();private helpers=new Group();
 private meshes={} as Record<Slot,InstancedMesh>;private materials:Material[]=[];private parts=new Map<string,Part[]>();private counts:Record<Slot,number>={box:0,wedge:0,sphere:0,tube:0};
 private free:Record<Slot,number[]>={box:[],wedge:[],sphere:[],tube:[]};private dropped=new Set<string>();
 private zones=new Group();private zoneBox=new BoxGeometry(1,1,1);private zoneEdges=new EdgesGeometry(this.zoneBox);
 private marker=new Group();private outline=new Lines(64,true);private wires=new Lines(256,false);private debug=new Lines(256,true);private flashes=new Lines(32,false);
 private gizmo:TransformControls;private pivot=new Object3D();private grabbed:{type:string;size:Triple;at:Triple;rotation?:SceneObject['rotation']}|null=null;private last=new Vector3();
 private scene:Scene|null=null;private selection:readonly string[]=[];private mode:GizmoMode='translate';
 private shots:{from:Vector3;to:Vector3;left:number}[]=[];private blasts:{mesh:Mesh;left:number;radius:number}[]=[];private disposed=false;
 dragging=false;editing=true;
 constructor(private canvas:HTMLCanvasElement,private events:ViewEvents){
  this.renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});this.renderer.outputColorSpace=SRGBColorSpace;
  this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=PCFSoftShadowMap;
  this.three.background=new Color('#cfdbe6');this.three.fog=new Fog('#cfdbe6',70,420);
  this.sun.castShadow=true;this.sun.shadow.mapSize.set(2048,2048);this.sun.shadow.bias=-.0004;this.sun.shadow.normalBias=.03;
  const cam=this.sun.shadow.camera;cam.left=cam.bottom=-26;cam.right=cam.top=26;cam.near=1;cam.far=140;
  const ground=new Mesh(new PlaneGeometry(1600,1600).rotateX(-Math.PI/2),floorMaterial());ground.receiveShadow=true;this.materials.push(ground.material);
  this.three.add(new HemisphereLight('#dbe9f7','#8d8a80',1.5),new AmbientLight('#ffffff',.25),this.sun,this.sun.target,ground,this.root,this.helpers,this.wires.mesh,this.flashes.mesh,this.debug.mesh);
  const material=(round:boolean)=>{const m=measured(new MeshStandardMaterial({roughness:.8,metalness:.02}),round);this.materials.push(m);return m;};const flat=material(false),round=material(true);
  this.geometries={box:new BoxGeometry(1,1,1),wedge:wedgeGeometry(),sphere:new SphereGeometry(.5,28,18),tube:new CylinderGeometry(.5,.5,1,24,1,true)};
  for(const slot of SLOTS)this.meshes[slot]=this.instanced(slot,slot==='sphere'||slot==='tube'?round:flat,64);
  this.root.add(this.zones);this.buildMarker();
  this.orbit=new OrbitControls(this.camera,canvas);this.orbit.enableDamping=true;this.orbit.dampingFactor=.12;this.orbit.maxPolarAngle=Math.PI*.495;this.orbit.minDistance=1;this.orbit.maxDistance=250;
  this.gizmo=new TransformControls(this.camera,canvas);this.gizmo.setSize(.85);this.helpers.add(this.pivot,this.outline.mesh,this.gizmo.getHelper());
  this.gizmo.addEventListener('dragging-changed',e=>{const on=Boolean((e as unknown as {value:boolean}).value);this.dragging=on;this.orbit.enabled=!on;
   if(on)this.beginDrag();else{this.grabbed=null;this.events.onDragEnd();this.syncGizmo();}});
  this.gizmo.addEventListener('objectChange',()=>this.dragged());
  this.home();
 }
 private geometries:Record<Slot,BufferGeometry>;
 private instanced(slot:Slot,material:Material,capacity:number){
  const mesh=new InstancedMesh(this.geometries[slot],material,capacity);mesh.instanceMatrix.setUsage(DynamicDrawUsage);mesh.castShadow=true;mesh.receiveShadow=true;
   mesh.frustumCulled=false;mesh.count=0;
  mesh.setColorAt(0,new Color('#fff'));this.root.add(mesh);return mesh;
 }
 private buildMarker(){
  const tint=new MeshStandardMaterial({color:'#1f9a90',transparent:true,opacity:.55,roughness:.6});this.materials.push(tint);
  const post=new Mesh(new CylinderGeometry(.28,.28,1.85,20),tint),nose=new Mesh(new ConeGeometry(.16,.5,14),tint);post.position.y=.925;nose.rotation.x=-Math.PI/2;
   nose.position.set(0,1.5,-.5);this.marker.add(post,nose);this.helpers.add(this.marker);
 }
 /** Looks at the whole scene from the front. */
 home(){this.camera.position.set(12,12,19);this.orbit.target.set(0,1,0);this.orbit.update();}
 focus(ids:readonly string[]){
  const s=this.scene;if(!s)return;const all=[...s.objects,...s.zones].filter(e=>ids.length?ids.includes(e.id):true);if(!all.length){this.home();return;}
  const low=new Vector3(Infinity,Infinity,Infinity),high=low.clone().negate();
   for(const e of all){low.min(point.set(...e.position).sub(other.set(...e.size).multiplyScalar(.5)));high.max(point.set(...e.position).add(other));}
  const center=low.clone().add(high).multiplyScalar(.5),radius=Math.max(1.5,high.distanceTo(low)/2),away=this.camera.position.clone().sub(this.orbit.target).normalize();
  if(away.y<.15)away.setY(.35).normalize();this.orbit.target.copy(center);
   this.camera.position.copy(center).addScaledVector(away,Math.min(220,radius*1.7*Math.max(1,1.6/this.camera.aspect)));this.orbit.update();
 }
 resize(){
  const w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!w||!h)return;const size=this.renderer.getSize(new Vector2()),ratio=Math.min(2,window.devicePixelRatio||1);
  if(size.x!==w||size.y!==h||this.renderer.getPixelRatio()!==ratio){this.renderer.setPixelRatio(ratio);this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
 }
 // ------------------------------------------------------------- scene content
 setScene(scene:Scene,selection:readonly string[]){
  const changed=scene!==this.scene;this.scene=scene;this.selection=selection;
  if(changed){this.reset();for(const o of scene.objects)this.place(o);this.finish();this.buildZones(scene);
   const s=scene.spawn;this.marker.position.set(...s.position);this.marker.rotation.y=s.yaw;}
  this.drawEditorLines();if(!this.dragging)this.syncGizmo();
 }
 private reset(){this.parts.clear();this.dropped.clear();for(const slot of SLOTS){this.counts[slot]=0;this.free[slot]=[];}}
 private put(id:string,slot:Slot,local:Matrix4,world:Matrix4,color:Color){
  let mesh=this.meshes[slot];const index=this.free[slot].pop()??this.counts[slot]++;
  if(index>=mesh.instanceMatrix.count){const bigger=this.instanced(slot,mesh.material as Material,mesh.instanceMatrix.count*2);bigger.instanceMatrix.array.set(mesh.instanceMatrix.array);
   bigger.instanceColor!.array.set(mesh.instanceColor!.array);this.root.remove(mesh);mesh.dispose();this.meshes[slot]=mesh=bigger;}
  mesh.setMatrixAt(index,scratch.multiplyMatrices(world,local));mesh.setColorAt(index,color);const list=this.parts.get(id);
   if(list)list.push({slot,index,local});else this.parts.set(id,[{slot,index,local}]);
 }
 place(o:SceneObject){
  const [w,h,d]=o.size,world=new Matrix4().compose(point.set(...o.position),o.rotation?quaternion.set(...o.rotation):quaternion.identity(),ONE),color=new Color(o.color??DEFAULTS[o.type]);
  if(o.type==='box')this.put(o.id,'box',new Matrix4().makeScale(w,h,d),world,color);
  else if(o.type==='sphere')this.put(o.id,'sphere',new Matrix4().makeScale(w,w,w),world,color);
  else if(o.type==='ramp'){const r=o.ramp??{axis:'x',ascending:1},turn=r.axis==='x'?(r.ascending===1?0:Math.PI):(r.ascending===1?-Math.PI/2:Math.PI/2),along=r.axis==='x';
   this.put(o.id,'wedge',new Matrix4().makeRotationY(turn).multiply(new Matrix4().makeScale(along?w:d,h,along?d:w)),world,color);}
  else{const straight=Math.max(0,h-w);this.put(o.id,'tube',new Matrix4().makeScale(w,Math.max(.001,straight),w),world,color);
   for(const s of [-1,1])this.put(o.id,'sphere',new Matrix4().makeTranslation(0,s*straight/2,0).multiply(new Matrix4().makeScale(w,w,w)),world,color);}
 }
 finish(){for(const slot of SLOTS){const m=this.meshes[slot];m.count=this.counts[slot];m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}}
 private buildZones(scene:Scene){
  for(const child of [...this.zones.children]){this.zones.remove(child);((child as Mesh).material as Material).dispose();}
  for(const z of scene.zones){const color=ZONE_COLORS[z.type],fill=new Mesh(this.zoneBox,new MeshBasicMaterial({color,transparent:true,opacity:.2,depthWrite:false})),
   edge=new LineSegments(this.zoneEdges,new LineBasicMaterial({color}));
   for(const m of [fill,edge]){m.position.set(...z.position);m.scale.set(...z.size);this.zones.add(m);}}
 }
 /** Outlines of the selection, mover paths, teleport arrows and joints as designed. */
 private drawEditorLines(){
  const s=this.scene!;this.outline.begin();this.wires.begin();const picked=new Set(this.selection);
  for(const o of s.objects){
   if(picked.has(o.id))this.outline.box(scratch.compose(point.set(...o.position),o.rotation?quaternion.set(...o.rotation):quaternion.identity(),other.set(...o.size)),PICKED);
   if(o.path){const [x,y,z]=o.position,[a,b,c]=o.path.to;this.wires.add(x,y,z,a,b,c,PATH);this.wires.box(scratch.compose(point.set(a,b,c),quaternion.identity(),other.set(...o.size)),PATH);}}
  for(const z of s.zones){if(picked.has(z.id))this.outline.box(scratch.compose(point.set(...z.position),quaternion.identity(),other.set(...z.size)),PICKED);
   const [x,y,q]=z.position,color=new Color(ZONE_COLORS[z.type]);
   if(z.target){const [a,b,c]=z.target;this.wires.add(x,y,q,a,b+.1,c,color);this.wires.add(a-.4,b+.05,c,a+.4,b+.05,c,color);this.wires.add(a,b+.05,c-.4,a,b+.05,c+.4,color);}
   if(z.type==='wind'){const d=z.direction??[0,1,0];this.wires.add(x,y,q,x+d[0]*1.5,y+d[1]*1.5,q+d[2]*1.5,color);}}
  if(picked.has(SPAWN)){const [x,y,z]=s.spawn.position;this.outline.box(scratch.compose(point.set(x,y+.925,z),quaternion.identity(),other.set(.6,1.85,.6)),PICKED);}
  for(const j of s.joints){const a=j.anchorA,b=j.anchorB??a;
   if(j.anchorB)this.wires.add(...a,...b,ROPE);else this.cross(this.wires,a[0],a[1],a[2],.12,ROPE);if(j.b===null)this.cross(this.wires,b[0],b[1],b[2],.2,ROPE);}
  this.outline.end();this.wires.end();
 }
 private cross(l:Lines,x:number,y:number,z:number,r:number,c:Color){l.add(x-r,y,z,x+r,y,z,c);l.add(x,y-r,z,x,y+r,z,c);l.add(x,y,z-r,x,y,z+r,c);}
 // ------------------------------------------------------------- the gizmo
 setMode(mode:GizmoMode){this.mode=mode;this.syncGizmo();}
 setSnap(step:number){this.gizmo.setTranslationSnap(step||null);this.gizmo.setScaleSnap(null);this.gizmo.setRotationSnap(step?Math.PI/12:null);this.snap=step;}
 private snap=.25;
 private syncGizmo(){
  const s=this.scene;if(!s||!this.editing||!this.selection.length){this.gizmo.detach();return;}
  const all=[...s.objects,...s.zones].filter(e=>this.selection.includes(e.id)),spawn=this.selection.includes(SPAWN);if(!all.length&&!spawn){this.gizmo.detach();return;}
  const single=all.length===1&&!spawn?all[0]:null;this.pivot.position.set(0,0,0);for(const e of all)this.pivot.position.add(point.set(...e.position));
  if(spawn)this.pivot.position.set(...s.spawn.position);else this.pivot.position.divideScalar(all.length);
  const rotation=single&&'rotation'in single?single.rotation:undefined;this.pivot.quaternion.set(...(rotation??[0,0,0,1]));this.pivot.scale.set(1,1,1);
  const canTurn=!!single&&'motion'in single&&single.motion==='dynamic',mode=this.mode==='rotate'&&!canTurn||this.mode==='scale'&&!single?'translate':this.mode;
  this.gizmo.setMode(mode);this.gizmo.setSpace(mode==='translate'?'world':'local');this.gizmo.attach(this.pivot);
 }
 /** Which handles the selection really gets: turning needs one loose object, sizing one thing. */
 private beginDrag(){
  this.last.copy(this.pivot.position);const s=this.scene,id=this.selection[0],e=s&&(s.objects.find(o=>o.id===id)??s.zones.find(z=>z.id===id));
  this.grabbed=e?{type:e.type,size:e.size,at:e.position,rotation:'rotation'in e?e.rotation:undefined}:null;
 }
 private dragged(){
  if(this.gizmo.mode==='translate'){const p=this.pivot.position,by:Triple=[p.x-this.last.x,p.y-this.last.y,p.z-this.last.z];if(by.some(n=>n!==0)){this.last.copy(p);this.events.onMove(by);}return;}
  if(this.gizmo.mode==='rotate'){const q=this.pivot.quaternion;this.events.onTurn([q.x,q.y,q.z,q.w]);return;}
  const g=this.grabbed;if(!g)return;const k=this.pivot.scale,pulls=[k.x,k.y,k.z].map(n=>Math.abs(Math.abs(n)-1)),changed=pulls.indexOf(Math.max(...pulls)),
   round=(n:number)=>this.snap?Math.max(this.snap,Math.round(n/this.snap)*this.snap):Math.max(.05,n),
   size:Triple=[round(g.size[0]*Math.abs(k.x)),round(g.size[1]*Math.abs(k.y)),round(g.size[2]*Math.abs(k.z))];
  // An axis nobody pulled keeps its exact size, and things grow upwards from where they stand.
  for(const i of [0,1,2])if(Math.abs([k.x,k.y,k.z][i]-1)<1e-6)size[i]=g.size[i];
  const full=g.type==='sphere'||g.type==='capsule'?shapeSize(g.type,size,changed):size;
  this.events.onResize(size,[g.at[0],g.at[1]+halfHeight({...g,size:full})-halfHeight(g),g.at[2]],changed);
 }
 /** True while the pointer is over a gizmo handle, so a click there does not change the selection. */
 get onHandle(){return this.gizmo.object!==undefined&&this.gizmo.axis!==null;}
 // ------------------------------------------------------------- picking
 private ray(clientX:number,clientY:number):[Triple,Triple]{
  const r=this.canvas.getBoundingClientRect();point.set((clientX-r.left)/r.width*2-1,1-(clientY-r.top)/r.height*2,.5).unproject(this.camera).sub(this.camera.position).normalize();
  const o=this.camera.position;return[[o.x,o.y,o.z],[point.x,point.y,point.z]];
 }
 pick(clientX:number,clientY:number){return this.scene?pickScene(this.scene,...this.ray(clientX,clientY)):null;}
 /** Where a new thing goes when it is added from the toolbar: the middle of the picture. */
 dropPoint(clientX?:number,clientY?:number):Triple{
  const r=this.canvas.getBoundingClientRect();if(!this.scene)return[0,0,0];const p=groundPoint(this.scene,...this.ray(clientX??r.left+r.width/2,clientY??r.top+r.height*.55));
  const s=this.snap||.01;return[Math.round(p[0]/s)*s,p[1],Math.round(p[2]/s)*s];
 }
 // ------------------------------------------------------------- the running scene
 setEditing(on:boolean){this.editing=on;if(on){this.debug.begin();this.debug.end();}this.helpers.visible=on;this.orbit.enabled=on;
  if(on)this.syncGizmo();else this.gizmo.detach();this.gizmo.enabled=on;}
 /** Objects dropped while playing come and go; the rest of the scene stays as it was built. */
 private followDropped(s:Sandbox){
  let changed=false;
  for(const [id,b] of s.bodies)if(!this.parts.has(id)){this.place({...(b.userData as SceneObject),id});this.dropped.add(id);changed=true;}
  for(const id of this.dropped)if(!s.bodies.has(id)){
   for(const p of this.parts.get(id)??[]){this.meshes[p.slot].setMatrixAt(p.index,NOTHING);this.free[p.slot].push(p.index);}
   this.parts.delete(id);this.dropped.delete(id);}
  if(changed)this.finish();
 }
 updateBodies(s:Sandbox,alpha:number,over:Overlays){
  this.followDropped(s);
  for(const [id,b] of s.bodies){const parts=this.parts.get(id);if(!parts)continue;b.interpolated(alpha,point,quaternion);body.compose(point,quaternion,ONE);
   for(const p of parts)this.meshes[p.slot].setMatrixAt(p.index,scratch.multiplyMatrices(body,p.local));}
  for(const slot of SLOTS)this.meshes[slot].instanceMatrix.needsUpdate=true;
  this.wires.begin();for(const j of s.joints){if(j.removed)continue;s.dynamics.jointAnchors(j,point,other);
   if(j.kind)this.wires.add(point.x,point.y,point.z,other.x,other.y,other.z,ROPE);}this.wires.end();
  this.debug.begin();
  if(over.shapes||over.velocity)for(const [id,b] of s.bodies){const o=b.userData as SceneObject;b.interpolated(alpha,point,quaternion);if(!this.parts.has(id))continue;
   if(over.shapes&&o.type!=='box')this.rounded(o,b.awake?AWAKE:ASLEEP);
   else if(over.shapes)this.debug.box(scratch.compose(point,quaternion,other.set(...o.size)),b.awake?AWAKE:ASLEEP);
   if(over.velocity&&b.awake){b.velocity(other);this.debug.add(point.x,point.y,point.z,point.x+other.x*.25,point.y+other.y*.25,point.z+other.z*.25,SPEED);}}
  if(over.contacts)s.dynamics.contacts((x,y,z,nx,ny,nz,j)=>{const l=Math.min(1.2,.08+j*.02);this.debug.add(x,y,z,x-nx*l,y-ny*l,z-nz*l,CONTACT);this.cross(this.debug,x,y,z,.03,CONTACT);});
  this.debug.end();
 }
 /** Rings around a ball or a capsule, at the pose held in point and quaternion. */
 private rounded(o:SceneObject,color:Color){
  const r=o.size[0]/2,half=o.type==='capsule'?Math.max(0,o.size[1]-o.size[0])/2:0,steps=20;scratch.compose(point,quaternion,ONE);
  for(const plane of ['xz','xy','zy'] as const)for(let i=0;i<steps;i++){
   const at=(k:number,out:Vector3)=>{const a=k/steps*Math.PI*2,u=Math.cos(a)*r,v=Math.sin(a)*r;
    // The straight sides belong to the lower half until the ring crosses the middle.
    if(plane==='xz')out.set(u,half,v);else out.set(plane==='xy'?u:0,v+(k<steps/2||k===steps?half:-half),plane==='zy'?u:0);return out.applyMatrix4(scratch);};
   at(i,ringFrom);at(i+1,ringTo);this.debug.add(ringFrom.x,ringFrom.y,ringFrom.z,ringTo.x,ringTo.y,ringTo.z,color);}
 }
 shot(from:Triple,to:Triple){this.shots.push({from:new Vector3(...from),to:new Vector3(...to),left:.09});if(this.shots.length>24)this.shots.shift();}
 blast(at:Triple,radius:number){const mesh=new Mesh(this.geometries.sphere,new MeshBasicMaterial({color:'#ffb44a',transparent:true,opacity:.5,depthWrite:false}));
  mesh.position.set(...at);this.three.add(mesh);this.blasts.push({mesh,left:.35,radius});}
 private effects(dt:number){
  this.flashes.begin();for(const s of this.shots){s.left-=dt;if(s.left<=0)continue;const k=s.left/.09;
   this.flashes.add(s.from.x,s.from.y,s.from.z,s.to.x,s.to.y,s.to.z,tracer.setRGB(1,.75*k+.2,.3*k));this.cross(this.flashes,s.to.x,s.to.y,s.to.z,.08,tracer);}
  this.shots=this.shots.filter(s=>s.left>0);this.flashes.end();
  for(const b of this.blasts){b.left-=dt;const k=Math.max(0,b.left/.35);b.mesh.scale.setScalar(b.radius*1.2*(1-k*k));(b.mesh.material as MeshBasicMaterial).opacity=.5*k;}
  for(const b of this.blasts.filter(b=>b.left<=0)){this.three.remove(b.mesh);(b.mesh.material as Material).dispose();}this.blasts=this.blasts.filter(b=>b.left>0);
 }
 render(dt:number){
  if(this.disposed)return;this.resize();if(this.editing||this.orbit.enabled)this.orbit.update();this.effects(dt);
  // The shadow follows what is looked at, in whole texels so edges do not crawl.
  const c=this.orbit.enabled?this.orbit.target:this.camera.position,t=52/2048*8;this.sun.target.position.set(Math.round(c.x/t)*t,0,Math.round(c.z/t)*t);
   this.sun.position.copy(this.sun.target.position).add(point.set(28,52,22));
  this.renderer.render(this.three,this.camera);
 }
 dispose(){
  this.disposed=true;this.orbit.dispose();this.gizmo.dispose();for(const b of this.blasts)(b.mesh.material as Material).dispose();
  this.three.traverse(o=>{const m=o as Mesh;m.geometry?.dispose();});
   for(const m of this.materials)m.dispose();for(const s of SLOTS){this.meshes[s].dispose();this.geometries[s].dispose();}this.renderer.dispose();
 }
}
const ringFrom=new Vector3(),ringTo=new Vector3();
const NOTHING=new Matrix4().makeScale(0,0,0);
const SLOTS=['box','wedge','sphere','tube'] as const,tracer=new Color();

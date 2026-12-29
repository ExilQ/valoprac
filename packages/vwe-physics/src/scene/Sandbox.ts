import {Box3} from '../math/box3';
import {Ray} from '../math/ray';
import {Vec3,type Vec3Like} from '../math/vec3';
import {PORTABLE_MATH_LIB} from '../math/mathlib';
import {CS2_PHYSICS,SOURCE_CLASSIC_PHYSICS,VALORANT_PHYSICS} from '../config/movement';
import type {MoveInput} from '../movement/input';
import {Movement,type MovementState} from '../movement/Movement';
import type {Obstacle} from '../world/obstacle';
import {environmentOccluded,nearestEnvironmentHit} from '../world/queries';
import {registerStaticObstacles} from '../world/broadphase';
import {traceBallisticRay,type BallisticTrace} from '../ballistics/ballistics';
import {CURRENT_SIMULATION_RULES} from '../rules';
import {DynamicsWorld,type BodyShape,type DynamicsSnapshot,type Joint,type RigidBody} from '../dynamics/DynamicsWorld';
import type {Scene,SceneObject,SceneZone,Triple} from './scene';

export interface SandboxInput extends MoveInput {yaw:number;pitch:number;}
export type SandboxEvent=
 |{type:'impact';position:Vec3Like;impulse:number;speed:number;object:string|null}
 |{type:'shot';from:Vec3Like;to:Vec3Like;object:string|null;normal:Vec3Like|null}
 |{type:'target';object:string;hits:number}
 |{type:'blast';position:Vec3Like;radius:number}
 |{type:'zone';zone:string;kind:SceneZone['type'];object:string|null}
 |{type:'goal';seconds:number}
 |{type:'respawn';reason:'asked'|'crushed'|'lost'};
interface Mover {body:RigidBody;obstacle:Obstacle;from:Triple;to:Triple;seconds:number;wait:number;dx:number;dy:number;dz:number;}
interface Zone {def:SceneZone;min:Triple;max:Triple;/** Bodies inside at the last tick. */inside:Set<number>;player:boolean;}
export interface SandboxSnapshot {ticks:number;startedAt:number;finished:boolean;dynamics:DynamicsSnapshot;player:MovementState;zones:{inside:number[];player:boolean}[];hits:[string,number][];}

const RATE=120,PLAYER_MASS=80,REACH=2.4,STAND_ON=.35,GRAB_REACH=6;
/** Scene obstacles in the engine's static form. */
export function sceneObstacles(scene:Scene):Obstacle[]{
 return scene.objects.filter(o=>o.motion==='static').map(o=>obstacleOf(o));
}
function obstacleOf(o:SceneObject):Obstacle{
 const [x,y,z]=o.position,[w,h,d]=o.size,box=Box3.fromCenter(x,y,z,w,h,d),out:Obstacle={box,kind:'wall'};if(o.surface)out.surfaceId=o.surface;
 if(o.type==='ramp'&&o.ramp)out.ramp={axis:o.ramp.axis,low:box.min.y,high:box.max.y,ascending:o.ramp.ascending};return out;
}
export function sceneShape(o:SceneObject):BodyShape{
 const [w,h,d]=o.size;if(o.type==='sphere')return{type:'sphere',radius:w/2};
 if(o.type==='capsule')return{type:'capsule',radius:w/2,halfHeight:Math.max(0,h/2-w/2)};return{type:'box',half:{x:w/2,y:h/2,z:d/2}};
}
/**
 * A running scene: the player's movement, rigid bodies, movers and zones on one
 * 120 Hz clock. Call the actions (shoot, blast, grab ...) between ticks. Equal
 * scenes with equal calls give equal bits, and snapshots resume exactly.
 */
export class Sandbox {
 readonly dt=1/RATE;ticks=0;
 readonly obstacles:Obstacle[];readonly dynamics:DynamicsWorld;readonly player:Movement;
 /** Rigid bodies by scene object id. Spawned bodies get ids of their own. */
 readonly bodies=new Map<string,RigidBody>();
 /** Joints of the scene, for drawing ropes and rods. */
 readonly joints:Joint[]=[];
 /** Events since the last clearEvents(); the host reads them for sound, effects and score. */
 readonly events:SandboxEvent[]=[];readonly hits=new Map<string,number>();
 /** Tick the current run started at, for goal times. */
 startedAt=0;finished=false;
 private movers:Mover[]=[];private zones:Zone[];private proxy:RigidBody;private pool:Obstacle[]=[];private near:Obstacle[]=[];private nearBodies:RigidBody[]=[];
 private held:RigidBody|null=null;private holdDistance=2.5;private yaw=0;private pitch=0;private runFactor=1;private spawned=0;
 constructor(readonly scene:Scene){
  this.obstacles=sceneObstacles(scene);registerStaticObstacles(this.obstacles);const s=scene.settings;
  this.dynamics=new DynamicsWorld(this.obstacles,{gravity:s.gravity});
  for(const o of scene.objects)if(o.motion!=='static')this.create(o);
  for(const j of scene.joints){const a=this.bodies.get(j.a),b=j.b===null?null:this.bodies.get(j.b);if(!a||b===undefined)continue;
   this.joints.push(this.dynamics.createJoint({type:j.type,a,b,anchorA:vec(j.anchorA),anchorB:j.anchorB&&vec(j.anchorB),axis:j.axis&&vec(j.axis),length:j.length}));}
  this.zones=scene.zones.map(def=>({def,min:def.position.map((p,k)=>p-def.size[k]/2) as Triple,max:def.position.map((p,k)=>p+def.size[k]/2) as Triple,inside:new Set<number>(),player:false}));
  const base=s.movement==='cs2'?CS2_PHYSICS:s.movement==='sourceClassic'?SOURCE_CLASSIC_PHYSICS:VALORANT_PHYSICS,ratio=s.runSpeed/base.maxSpeed;
  this.player=new Movement({...base},this.obstacles,PORTABLE_MATH_LIB);this.player.setSimulationRules(CURRENT_SIMULATION_RULES);
  // The profile keeps its ratios at another run speed. Pushes may exceed the run
  // caps: an ordinary jump is still bounded by the takeoff budget.
  const p=this.player.profile;p.maxSpeed=s.runSpeed;p.airMaxSpeed*=ratio;if(p.jumpSpeedLimit!==null)p.jumpSpeedLimit*=ratio;p.gravity=s.gravity;p.jumpImpulse=s.jumpSpeed;
  if(p.airModel==='tactical'){p.airSpeedLimit=100;p.hopSpeedCap=100;}
  this.player.setWeaponContext('hands',s.runSpeed,false);
  // The player's weight and momentum, as rigid bodies feel them. Walls and the
  // floor are the movement solver's business, so the proxy meets bodies only.
  this.proxy=this.dynamics.createBody({shape:{type:'box',half:{x:p.radius,y:.925,z:p.radius}},position:vec(scene.spawn.position),mass:PLAYER_MASS,fixedRotation:true,dynamicOnly:true,friction:.3});
  this.respawn('asked');this.events.length=0;
 }
 get time(){return this.ticks*this.dt;}
 get holding(){return this.held;}
 private create(o:SceneObject){
  const mover=o.motion==='mover',body=this.dynamics.createBody({shape:sceneShape(o),position:vec(o.position),rotation:o.rotation?{x:o.rotation[0],y:o.rotation[1],z:o.rotation[2],w:o.rotation[3]}:undefined,density:o.density,friction:o.friction,restitution:o.restitution,gravityScale:o.gravityScale,motion:mover?'kinematic':'dynamic'});
  body.userData=o;this.bodies.set(o.id,body);
  if(mover){const path=o.path??{to:o.position,seconds:1,wait:0};this.movers.push({body,obstacle:obstacleOf(o),from:o.position,to:path.to,seconds:path.seconds,wait:path.wait,dx:0,dy:0,dz:0});}
  return body;
 }
 /** Adds a dynamic object while the scene runs and returns its id. */
 spawnObject(o:Omit<SceneObject,'id'|'motion'>):string{let id:string;do id=`spawned-${++this.spawned}`;while(this.bodies.has(id)||this.scene.objects.some(q=>q.id===id));this.create({...o,id,motion:'dynamic'});return id;}
 removeObject(id:string){const b=this.bodies.get(id);if(!b||b.motion==='kinematic')return;if(this.held===b)this.held=null;this.dynamics.remove(b);this.bodies.delete(id);}
 clearEvents(){this.events.length=0;}
 respawn(reason:'asked'|'crushed'|'lost'='asked'){
  const s=this.scene.spawn;this.held=null;this.player.setMovers([]);this.player.reset(vec(s.position),this.time);this.player.grounded=false;this.yaw=s.yaw;this.pitch=0;
  this.startedAt=this.ticks;this.finished=false;for(const z of this.zones)z.player=false;this.placeProxy();this.events.push({type:'respawn',reason});
 }
 /** Eye position of the current tick. */
 eye(out=new Vec3()):Vec3{return out.set(this.player.position.x,this.player.position.y+this.player.eyeHeight,this.player.position.z);}
 aim(out=new Vec3(),yaw=this.yaw,pitch=this.pitch):Vec3{const m=PORTABLE_MATH_LIB,c=m.cos(pitch);return out.set(-m.sin(yaw)*c,m.sin(pitch),-m.cos(yaw)*c);}
 /** As tall as the movement solver takes the player to be. */
 private get height(){return this.player.crouch>.5?1.35:1.85;}
 private tall=1.85;
 private placeProxy(){const p=this.player,height=this.height;if(height!==this.tall){this.tall=height;this.proxy.setHalfHeight(height/2);}
  this.proxy.follow(p.position.x,p.position.y+height/2,p.position.z,p.velocity.x,p.velocity.y,p.velocity.z);}

 step(input:SandboxInput){
  const dt=this.dt,player=this.player;this.ticks++;const time=this.time;this.yaw=input.yaw;this.pitch=input.pitch;
  const px=player.position.x,py=player.position.y,pz=player.position.z;
  this.gatherNear();const ground=player.groundObstacle();this.moveMovers(ground);this.rideCrate(ground);
  player.speedModifier=this.runFactor;player.step(input,input.yaw,dt,time);
  // Rendering interpolates from where the body really was, not from after the ride.
  player.previous.set(px,py,pz);
  this.weighBodies();this.pushCrates();this.carryHeld();this.stepBodies();this.stepZones();
  const p=player.position,far=this.outside(p);if(far)this.respawn('lost');
 }
 private outside(p:Vec3Like){return !(Math.abs(p.x)<1000&&Math.abs(p.z)<1000&&p.y<1000);}
 private moveMovers(ground:Obstacle|null){
  const player=this.player,p=player.position,radius=player.profile.radius;
  for(const m of this.movers){
   const b=m.obstacle.box,center=moverCenter(m,this.time),half=(k:'x'|'y'|'z')=>(b.max[k]-b.min[k])/2,hx=half('x'),hy=half('y'),hz=half('z');
   m.dx=center[0]-(b.min.x+hx);m.dy=center[1]-(b.min.y+hy);m.dz=center[2]-(b.min.z+hz);
   m.body.setVelocity(m.dx*RATE,m.dy*RATE,m.dz*RATE);
   b.min.set(center[0]-hx,center[1]-hy,center[2]-hz);b.max.set(center[0]+hx,center[1]+hy,center[2]+hz);
   if(ground===m.obstacle){player.carry(m.dx,m.dy,m.dz);if(player.grounded&&Math.abs(p.y-b.max.y)<.05)p.y=b.max.y;continue;}
   // A mover that runs into the player shoves them out along its own motion.
   const height=this.height,ox=Math.min(p.x+radius-b.min.x,b.max.x-p.x+radius),oy=Math.min(p.y+height-b.min.y,b.max.y-p.y),oz=Math.min(p.z+radius-b.min.z,b.max.z-p.z+radius);
   if(ox<=1e-6||oy<=1e-6||oz<=1e-6||!(m.dx||m.dy||m.dz))continue;
   const free=Math.abs(m.dx)>=Math.max(Math.abs(m.dy),Math.abs(m.dz))?player.carry(Math.sign(m.dx)*(ox+1e-4),0,0):Math.abs(m.dz)>=Math.abs(m.dy)?player.carry(0,0,Math.sign(m.dz)*(oz+1e-4)):m.dy>0&&b.max.y-p.y<.6?player.carry(0,b.max.y-p.y+1e-4,0):false;
   if(!free&&Math.min(ox,oy,oz)>.15)this.respawn('crushed');
  }
 }
 /** Crates close to the player become obstacles for the movement solver. */
 private gatherNear(){
  const p=this.player.position,near=this.near;near.length=0;let used=0;
  this.nearBodies.length=0;
  for(const m of this.movers)near.push(m.obstacle);
  for(const body of this.dynamics.bodies()){
   if(body.motion==='kinematic'||body===this.proxy||body===this.held||near.length>=48)continue;
   const b=body.bounds(bounds);if(b[0]>p.x+REACH||b[3]<p.x-REACH||b[2]>p.z+REACH||b[5]<p.z-REACH||b[1]>p.y+3.5||b[4]<p.y-1.5)continue;
   const w=b[3]-b[0],h=b[4]-b[1],d=b[5]-b[2];
   // Small things are kicked aside rather than stepped on.
   if(Math.max(w,h,d)<STAND_ON||Math.min(w,d)<.12)continue;
   const o=this.pool[used]??(this.pool[used]={box:new Box3(new Vec3(),new Vec3()),kind:'cover'}),shrink=body.shape.type==='box'&&upright(body)?1:.72,cx=(b[0]+b[3])/2,cz=(b[2]+b[5])/2;
   o.box.min.set(cx-w/2*shrink,b[1],cz-d/2*shrink);o.box.max.set(cx+w/2*shrink,b[4],cz+d/2*shrink);
   // Overlapping already (thrown or fallen on the player): the rigid contact parts them.
   const r=this.player.profile.radius,deep=Math.min(p.x+r-o.box.min.x,o.box.max.x-p.x+r,p.z+r-o.box.min.z,o.box.max.z-p.z+r,p.y+this.height-o.box.min.y,o.box.max.y-p.y);
   if(deep>.04)continue;
   this.nearBodies[used++]=body;near.push(o);
  }
  this.player.setMovers(near);
 }
 /** A crate that slides under the feet takes the player along. */
 private rideCrate(ground:Obstacle|null){
  const i=ground?this.pool.indexOf(ground):-1;if(i<0||i>=this.nearBodies.length)return;
  const v=this.nearBodies[i].velocity(scratch);if(v.x*v.x+v.z*v.z>1e-6)this.player.carry(v.x*this.dt,0,v.z*this.dt);
 }
 private pushCrates(){
  const p=this.player,wish=p.desiredDirection,amount=Math.sqrt(wish.x*wish.x+wish.z*wish.z);if(amount<.05)return;const r=p.profile.radius+.02,at=p.position;
  for(let i=0;i<this.nearBodies.length;i++){const body=this.nearBodies[i],b=this.pool[i].box;
   if(at.y+this.height-.15<b.min.y||at.y>b.max.y-.05||at.x+r<b.min.x||at.x-r>b.max.x||at.z+r<b.min.z||at.z-r>b.max.z)continue;
   // The face the player leans on is the one with the smallest gap.
   const left=Math.abs(at.x+r-b.min.x),right=Math.abs(b.max.x-at.x+r),back=Math.abs(at.z+r-b.min.z),front=Math.abs(b.max.z-at.z+r),least=Math.min(left,right,back,front);
   const nx=least===left?1:least===right?-1:0,nz=nx?0:least===back?1:-1,into=(wish.x*nx+wish.z*nz)/amount;if(into<=.1)continue;
   const v=body.velocity(scratch),speed=v.x*nx+v.z*nz,limit=Math.max(0,p.profile.maxSpeed*.6*amount-speed)*body.mass,j=Math.min(this.scene.settings.pushForce*into*this.dt,limit);
   // Push at chest height, but never above the crate's middle: people do not topple what they shove.
   if(j>0)body.applyImpulse(nx*j,0,nz*j);}
 }
 private stepBodies(){
  const p=this.player,v=p.velocity;this.placeProxy();const bx=v.x,by=v.y,bz=v.z;this.dynamics.step(this.dt);
  const after=this.proxy.velocity(scratch),gravity=this.scene.settings.gravity*this.dt,dx=after.x-bx,dz=after.z-bz,dy=after.y-(by-gravity);
  // What the bodies did to the proxy reaches the player, within reason. Standing
  // weight is taken by the ground contact, so only a real upward hit counts.
  const hard=Math.sqrt(dx*dx+dz*dz);if(hard>.25){const k=Math.min(1,6/hard);p.push(dx*k,0,dz*k);}
  if(!p.grounded&&dy>gravity*2+.5&&by<=0)p.push(0,Math.min(8,dy),0);
  for(const hit of this.dynamics.impacts){const o=hit.a===this.proxy?hit.b:hit.a;if(!o)continue;this.events.push({type:'impact',position:{x:hit.x,y:hit.y,z:hit.z},impulse:hit.impulse,speed:hit.speed,object:(o.userData as SceneObject|null)?.id??null});}
 }
 /** Gravity zones scale what each body already feels, so a floating one stays afloat and nothing drifts between ticks. */
 private weighBodies(){
  if(!this.zones.some(z=>z.def.type==='gravity'))return;
  for(const body of this.dynamics.bodies()){if(body===this.proxy||body.motion==='kinematic')continue;
   let k=(body.userData as SceneObject|null)?.gravityScale??1;for(const z of this.zones)if(z.def.type==='gravity'&&z.inside.has(body.slot))k*=z.def.strength??0;
   if(body.gravityScale!==k)body.gravityScale=k;}
 }
 private stepZones(){
  const p=this.player,at=p.position;this.runFactor=1;
  for(const z of this.zones){const {def,min,max}=z,s=def.strength??0,on=at.x>min[0]&&at.x<max[0]&&at.y+1.6>min[1]&&at.y<max[1]&&at.z>min[2]&&at.z<max[2],entered=on&&!z.player;z.player=on;
   if(entered)this.events.push({type:'zone',zone:def.id,kind:def.type,object:null});
   if(on)switch(def.type){
    case'jump':if(entered)p.push(0,s-Math.min(p.velocity.y,s),0);else if(p.grounded)z.player=false;break;
    case'speed':this.runFactor=s;break;
    case'wind':{const d=def.direction??[0,1,0],k=s*this.dt;p.push(d[0]*k,d[1]*k+(p.grounded&&d[1]*s>this.scene.settings.gravity?.05:0),d[2]*k);break;}
    case'gravity':if(!p.grounded||s<0)p.push(0,(1-s)*this.scene.settings.gravity*this.dt,0);break;
    case'teleport':{const t=def.target??def.position;p.position.set(t[0],t[1],t[2]);p.previous.copy(p.position);p.grounded=false;this.placeProxy();break;}
    case'goal':if(!this.finished){this.finished=true;this.events.push({type:'goal',seconds:(this.ticks-this.startedAt)*this.dt});}break;
   }
   if(def.type==='speed'||def.type==='goal')continue;
   for(const body of this.dynamics.bodies()){if(body===this.proxy||body.motion==='kinematic')continue;const c=body.position(scratch),inside=c.x>min[0]&&c.x<max[0]&&c.y>min[1]&&c.y<max[1]&&c.z>min[2]&&c.z<max[2],was=z.inside.has(body.slot);
    if(!inside){if(was)z.inside.delete(body.slot);continue;}
    if(!was)z.inside.add(body.slot);const v=body.velocity(scratch2);
    if(def.type==='jump'){if(!was)body.setVelocity(v.x,Math.max(v.y,s),v.z);else if(Math.abs(v.y)<.2)z.inside.delete(body.slot);}
    else if(def.type==='wind'){const d=def.direction??[0,1,0],k=s*this.dt;body.setVelocity(v.x+d[0]*k,v.y+d[1]*k,v.z+d[2]*k);}
    else if(def.type==='teleport'){const t=def.target??def.position;body.teleport({x:t[0],y:t[1]+(c.y-min[1]),z:t[2]});z.inside.delete(body.slot);}}
  }
 }
 // ------------------------------------------------------------------ actions
 /** A bullet from the eye: it passes thin walls as in the game and shoves what it hits. */
 shoot(impulse=40):BallisticTrace{
  const ray=new Ray(this.eye(),this.aim()),hit=this.dynamics.raycast(ray,150,this.held),trace=traceBallisticRay(ray,'medium',hit?{distance:hit.distance,zone:'body',point:hit.point}:null,this.obstacles,150,CURRENT_SIMULATION_RULES);
  const body=trace.zone==='body'?hit!.body:null,o=body?.userData as SceneObject|undefined;
  this.events.push({type:'shot',from:{x:ray.origin.x,y:ray.origin.y,z:ray.origin.z},to:{x:trace.point.x,y:trace.point.y,z:trace.point.z},object:o?.id??null,normal:body?hit!.normal:trace.segments.length?trace.segments[trace.segments.length-1].entryNormal:null});
  if(body){const j=impulse*trace.damageScale;body.applyImpulse(ray.direction.x*j,ray.direction.y*j,ray.direction.z*j,trace.point);
   if(o?.target){const n=(this.hits.get(o.id)??0)+1;this.hits.set(o.id,n);this.events.push({type:'target',object:o.id,hits:n});}}
  return trace;
 }
 /** Where the player is looking, up to `reach` metres away. */
 lookPoint(reach=60):Vec3{const ray=new Ray(this.eye(),this.aim()),out=new Vec3(),wall=nearestEnvironmentHit(ray,reach,out,this.obstacles),hit=this.dynamics.raycast(ray,Math.min(reach,wall));
  if(hit)return out.set(hit.point.x,hit.point.y,hit.point.z);return Number.isFinite(wall)?out:ray.at(reach,out);}
 /** Pressure wave: strength is the impulse per square metre at the centre (N s/m2). */
 blast(at:Vec3Like,radius=5,strength=2000){
  const ray=new Ray(),from=new Vec3(at.x,at.y+.05,at.z);this.events.push({type:'blast',position:{x:at.x,y:at.y,z:at.z},radius});
  const reach=(x:number,y:number,z:number):number=>{ray.origin.copy(from);ray.direction.set(x-from.x,y-from.y,z-from.z);const d=ray.direction.length();if(d>=radius)return 0;if(d<1e-6)return 1;ray.direction.divideScalar(d);
   return(1-d/radius)*(environmentOccluded(ray,d,this.obstacles,CURRENT_SIMULATION_RULES)?.15:1);};
  for(const body of [...this.dynamics.bodies()]){if(body===this.proxy||body.motion==='kinematic')continue;const c=body.position(new Vec3()),k=reach(c.x,c.y,c.z);if(k<=0)continue;
   const b=body.bounds(bounds),area=((b[3]-b[0])*(b[4]-b[1])+(b[5]-b[2])*(b[4]-b[1])+(b[3]-b[0])*(b[5]-b[2]))/3,dx=c.x-at.x,dy=c.y-at.y+.35,dz=c.z-at.z,l=Math.sqrt(dx*dx+dy*dy+dz*dz)||1,j=Math.min(strength*k*area,body.mass*25)/l;
   // Off-centre, so things tumble: the wave meets the lower half first.
   body.applyImpulse(dx*j,dy*j,dz*j,{x:c.x,y:c.y-(b[4]-b[1])*.15,z:c.z});}
  const p=this.player.position,mid=p.y+.9,k=reach(p.x,mid,p.z);if(k>0){const dx=p.x-at.x,dy=mid-at.y+.3,dz=p.z-at.z,l=Math.sqrt(dx*dx+dy*dy+dz*dz)||1,v=Math.min(16,strength*k*.0065)/l;this.player.push(dx*v,dy*v,dz*v);}
 }
 /** Takes hold of the body in view, or lets go of the one held. Returns the held body's id. */
 grab():string|null{
  if(this.held){this.held=null;return null;}const ray=new Ray(this.eye(),this.aim()),hit=this.dynamics.raycast(ray,GRAB_REACH);if(!hit||hit.body.motion==='kinematic')return null;
  if(environmentOccluded(ray,hit.distance-.01,this.obstacles,CURRENT_SIMULATION_RULES))return null;
  this.held=hit.body;const b=hit.body.bounds(bounds);this.holdDistance=Math.max(1.2+Math.max(b[3]-b[0],b[4]-b[1],b[5]-b[2])/2,Math.min(hit.distance,3.2));return(hit.body.userData as SceneObject).id;
 }
 throwHeld(speed=14){const b=this.held;if(!b)return;this.held=null;const d=this.aim(),v=this.player.velocity,k=speed*Math.min(1,PLAYER_MASS*.6/b.mass+.25);b.setVelocity(d.x*k+v.x,d.y*k+v.y,d.z*k+v.z);}
 /** The held body follows the aim like a stiff spring with limited strength. */
 private carryHeld(){
  const b=this.held;if(!b)return;if(b.removed){this.held=null;return;}
  const eye=this.eye(),aim=this.aim(),p=b.position(scratch),x=eye.x+aim.x*this.holdDistance-p.x,y=eye.y+aim.y*this.holdDistance-p.y,z=eye.z+aim.z*this.holdDistance-p.z,distance=Math.sqrt(x*x+y*y+z*z);
  if(distance>GRAB_REACH){this.held=null;return;}
  const v=b.velocity(scratch2),k=Math.min(16,18/(distance||1)),dx=x*k-v.x,dy=y*k-v.y+this.scene.settings.gravity*b.gravityScale*this.dt,dz=z*k-v.z,size=Math.sqrt(dx*dx+dy*dy+dz*dz),most=6000*this.dt/b.mass,f=size>most?most/size:1;
  b.setVelocity(v.x+dx*f,v.y+dy*f,v.z+dz*f);const w=b.angularVelocity(scratch2);b.setAngularVelocity(w.x*.9,w.y*.9,w.z*.9);
 }
 // ---------------------------------------------------------------- snapshots
 save():SandboxSnapshot{return{ticks:this.ticks,startedAt:this.startedAt,finished:this.finished,dynamics:this.dynamics.snapshot(),player:this.player.createState(),zones:this.zones.map(z=>({inside:[...z.inside].sort((a,b)=>a-b),player:z.player})),hits:[...this.hits]};}
 /** Goes back to a snapshot taken from this sandbox with the same bodies. Lets go of what is held. */
 restore(s:SandboxSnapshot){
  this.dynamics.restore(s.dynamics);this.player.loadState(s.player);this.ticks=s.ticks;this.startedAt=s.startedAt;this.finished=s.finished;this.held=null;this.runFactor=1;
  s.zones.forEach((z,i)=>{this.zones[i].inside=new Set(z.inside);this.zones[i].player=z.player;if(z.player&&this.zones[i].def.type==='speed')this.runFactor=this.zones[i].def.strength??1;});
  this.hits.clear();for(const [id,n] of s.hits)this.hits.set(id,n);
  for(const m of this.movers){const b=m.obstacle.box,c=moverCenter(m,this.time),hx=(b.max.x-b.min.x)/2,hy=(b.max.y-b.min.y)/2,hz=(b.max.z-b.min.z)/2;b.min.set(c[0]-hx,c[1]-hy,c[2]-hz);b.max.set(c[0]+hx,c[1]+hy,c[2]+hz);}
  this.nearBodies.length=0;this.player.setMovers([]);
 }
}
const scratch=new Vec3(),scratch2=new Vec3(),bounds=new Float64Array(6),turned={x:0,y:0,z:0,w:1};
const vec=(t:Triple):Vec3Like=>({x:t[0],y:t[1],z:t[2]});
/** A box resting on one of its faces, whatever its heading. */
function upright(b:RigidBody){const q=b.rotation(turned),x=2*(q.x*q.y+q.z*q.w),y=1-2*(q.x*q.x+q.z*q.z),z=2*(q.y*q.z-q.x*q.w);return Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>.97;}
/** Centre of a mover: out, wait, back, wait, with smooth starts and stops. */
export function moverCenter(m:{from:Triple;to:Triple;seconds:number;wait:number},time:number):Triple{
 const half=m.seconds+m.wait,cycle=2*half,t=time-Math.floor(time/cycle)*cycle,back=t>=half,u=Math.min(1,(back?t-half:t)/m.seconds),s=u*u*(3-2*u),k=back?1-s:s;
 return[m.from[0]+(m.to[0]-m.from[0])*k,m.from[1]+(m.to[1]-m.from[1])*k,m.from[2]+(m.to[2]-m.from[2])*k];
}

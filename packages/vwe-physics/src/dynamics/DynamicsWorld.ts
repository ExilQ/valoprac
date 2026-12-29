import type {Vec3Like} from '../math/vec3';
import type {Ray} from '../math/ray';
import type {Obstacle} from '../world/obstacle';
import {staticBroadphaseFor,registerStaticObstacles,type StaticBroadphase} from '../world/broadphase';
import {Hull} from './hull';
import {contact,hullFloor,hullHull,roundFloor,roundHull,roundRound} from './collide';

/**
 * Deterministic rigid bodies: spheres, boxes and capsules against each other, the
 * static map (boxes and ramps) and the y=0 floor, with joints, sleeping and
 * kinematic movers.
 *
 * Solver: sequential impulses with substeps, soft contacts and a relax pass (the
 * "soft step" scheme published with Box2D v3), warm-started from the previous
 * tick. Only + - * / and sqrt touch the state, bodies and contacts are processed
 * in slot order, and nothing reads a clock, so equal inputs give equal bits.
 */
export type BodyShape={type:'sphere';radius:number}|{type:'box';half:Vec3Like}|{type:'capsule';radius:number;/** Half length of the core segment, along local y. */halfHeight:number};
export interface QuatLike {x:number;y:number;z:number;w:number;}
export interface BodyOptions {
 shape:BodyShape;position:Vec3Like;rotation?:QuatLike;velocity?:Vec3Like;angularVelocity?:Vec3Like;
 /** Kilograms. Defaults to `density` (kg/m3, 300) times the volume. */
 mass?:number;density?:number;friction?:number;restitution?:number;gravityScale?:number;
 linearDamping?:number;angularDamping?:number;
 /** 'kinematic' bodies follow the velocity they are given and push everything. */
 motion?:'dynamic'|'kinematic';
 fixedRotation?:boolean;
 /** Collide only with dynamic bodies (a character that has its own controller). */
 dynamicOnly?:boolean;
}
export interface JointOptions {
 /** 'ball' pins two points together, 'hinge' leaves one axis free, 'rod' keeps a distance, 'rope' limits it. */
 type:'ball'|'hinge'|'rod'|'rope';a:RigidBody;/** null attaches to the world. */b:RigidBody|null;
 /** World anchor on each body at creation; anchorB defaults to anchorA. */
 anchorA:Vec3Like;anchorB?:Vec3Like;/** World axis of a hinge. */axis?:Vec3Like;/** Defaults to the current distance. */length?:number;
 /** Let the two bodies collide with each other. */collide?:boolean;
}
export interface DynamicsOptions {gravity?:number;substeps?:number;/** Collide with the y=0 plane. */floor?:boolean;staticFriction?:number;staticRestitution?:number;}
export interface Impact {a:RigidBody;b:RigidBody|null;x:number;y:number;z:number;/** Newton seconds. */impulse:number;/** Approach speed in m/s. */speed:number;}
export interface BodyHit {body:RigidBody;distance:number;point:Vec3Like;normal:Vec3Like;}

const S=68; // float64 slots per body
const PX=0,PY=1,PZ=2,QX=3,QY=4,QZ=5,QW=6,VX=7,VY=8,VZ=9,WX=10,WY=11,WZ=12,IM=13,LX=14,LY=15,LZ=16;
const I00=17,I01=18,I02=19,I11=20,I12=21,I22=22,R=23,DX=32,DY=33,DZ=34,TX=35,TY=36,TZ=37;
const MINX=38,MINY=39,MINZ=40,MAXX=41,MAXY=42,MAXZ=43,REST=44,GS=45,CORE=46,OX=47,OY=48,OZ=49,OQX=50,OQY=51,OQZ=52,OQW=53,HX=54,HY=55,HZ=56,FR=57,RE=58,LD=59,AD=60,MASS=61,RADIUS=62,EX=63,EY=64,EZ=65;
/** Slots a snapshot has to keep; the rest is derived or configuration. */
const STATE_END=13;
const SPHERE=0,BOX=1,CAPSULE=2;
const DEAD=0,DYNAMIC=1,KINEMATIC=2,GROUND=3;
const P=20; // float64 slots per contact point
const MARGIN=.02,SLEEP_SECONDS=.5,SLEEP_LINEAR=.05,SLEEP_ANGULAR=.12,PUSH_SPEED=3,BOUNCE_SPEED=1,MAX_SPEED=150,MAX_SPIN=60;
const KEY=1048576,STATIC_KEY=KEY*KEY/2;

class Manifold {
 a=0;b=0;stamp=0;count=0;friction=0;restitution=0;rolling=0;
 readonly n=new Float64Array(9);readonly p=new Float64Array(4*P);readonly roll=new Float64Array(3);
 bounced=false;
}
/** Handle to one body. It stays valid until the body is removed. */
export class RigidBody {
 /** Free for the game: an id, a tag, an entity. */
 userData:unknown=null;removed=false;
 constructor(private readonly world:DynamicsWorld,readonly slot:number,readonly shape:BodyShape,readonly motion:'dynamic'|'kinematic'){}
 private get at(){return this.slot*S;}
 position<T extends Vec3Like>(out:T):T{const f=this.world.f,i=this.at;out.x=f[i+PX];out.y=f[i+PY];out.z=f[i+PZ];return out;}
 rotation<T extends QuatLike>(out:T):T{const f=this.world.f,i=this.at;out.x=f[i+QX];out.y=f[i+QY];out.z=f[i+QZ];out.w=f[i+QW];return out;}
 velocity<T extends Vec3Like>(out:T):T{const f=this.world.f,i=this.at;out.x=f[i+VX];out.y=f[i+VY];out.z=f[i+VZ];return out;}
 angularVelocity<T extends Vec3Like>(out:T):T{const f=this.world.f,i=this.at;out.x=f[i+WX];out.y=f[i+WY];out.z=f[i+WZ];return out;}
 /** Pose between the last two ticks, for rendering at any frame rate. */
 interpolated<T extends Vec3Like,Q extends QuatLike>(alpha:number,position:T,rotation:Q){
  const f=this.world.f,i=this.at;position.x=f[i+OX]+(f[i+PX]-f[i+OX])*alpha;position.y=f[i+OY]+(f[i+PY]-f[i+OY])*alpha;position.z=f[i+OZ]+(f[i+PZ]-f[i+OZ])*alpha;
  const s=f[i+OQX]*f[i+QX]+f[i+OQY]*f[i+QY]+f[i+OQZ]*f[i+QZ]+f[i+OQW]*f[i+QW]<0?-1:1;
  const x=f[i+OQX]+(s*f[i+QX]-f[i+OQX])*alpha,y=f[i+OQY]+(s*f[i+QY]-f[i+OQY])*alpha,z=f[i+OQZ]+(s*f[i+QZ]-f[i+OQZ])*alpha,w=f[i+OQW]+(s*f[i+QW]-f[i+OQW])*alpha,k=1/(Math.sqrt(x*x+y*y+z*z+w*w)||1);
  rotation.x=x*k;rotation.y=y*k;rotation.z=z*k;rotation.w=w*k;
 }
 /** Tight world bounds: [min x, y, z, max x, y, z]. */
 bounds(out:number[]|Float64Array){const f=this.world.f,i=this.at;for(let k=0;k<3;k++){out[k]=f[i+PX+k]-f[i+EX+k]+MARGIN;out[k+3]=f[i+PX+k]+f[i+EX+k]-MARGIN;}return out;}
 get mass(){return this.world.f[this.at+MASS];}
 get awake(){return this.world.isAwake(this.slot);}
 get speed(){const f=this.world.f,i=this.at;return Math.sqrt(f[i+VX]*f[i+VX]+f[i+VY]*f[i+VY]+f[i+VZ]*f[i+VZ]);}
 get friction(){return this.world.f[this.at+FR];}set friction(v:number){this.world.f[this.at+FR]=v;}
 get restitution(){return this.world.f[this.at+RE];}set restitution(v:number){this.world.f[this.at+RE]=v;}
 get gravityScale(){return this.world.f[this.at+GS];}set gravityScale(v:number){this.world.f[this.at+GS]=v;this.wake();}
 /** Sets `gravityScale` on a body that keeps sleeping if it does: for putting back a state it already had. */
 restoreGravityScale(v:number){this.world.f[this.at+GS]=v;}
 wake(){this.world.wake(this.slot);}
 setVelocity(x:number,y:number,z:number){const f=this.world.f,i=this.at;f[i+VX]=x;f[i+VY]=y;f[i+VZ]=z;this.wake();}
 setAngularVelocity(x:number,y:number,z:number){const f=this.world.f,i=this.at;f[i+WX]=x;f[i+WY]=y;f[i+WZ]=z;this.wake();}
 /** Moves the body without sweeping; rendering does not interpolate across it. */
 teleport(p:Vec3Like,q?:QuatLike){this.world.place(this.slot,p,q);}
 /** For a body another controller moves: sets where it is and how fast, and
  * leaves sleeping neighbours alone until it really moves into them. */
 follow(x:number,y:number,z:number,vx:number,vy:number,vz:number){this.world.follow(this.slot,x,y,z,vx,vy,vz);}
 /** New height of an upright box that does not turn (a character that crouches); `follow` places it next. */
 setHalfHeight(y:number){this.world.setHalfHeight(this.slot,y);}
 /** Impulse in newton seconds, at a world point (the centre when omitted). */
 applyImpulse(x:number,y:number,z:number,at?:Vec3Like){this.world.impulse(this.slot,x,y,z,at);}
}
/** One joint; `kind` 0 pins points, 1 keeps a distance, 2 limits it. */
export class Joint {
 removed=false;
 /** Per pinned point: local anchors (6), then solver scratch. */
 readonly data:Float64Array;
 constructor(readonly options:JointOptions,readonly a:number,readonly b:number,readonly kind:0|1|2,readonly points:number,readonly length:number){this.data=new Float64Array(points*J);}
}
const J=32; // la(3) lb(3) ra(3) rb(3) c(3) kinv(9) impulse(3)
/** Everything a later tick reads. Restore it into a world with the same bodies and joints. */
export interface DynamicsSnapshot {tick:number;bodies:Float64Array;rest:Float64Array;asleep:Uint8Array;island:Int32Array;contacts:Float64Array;joints:Float64Array;}

export class DynamicsWorld {
 /** Body storage; use the RigidBody handles instead of reading it. @internal */
 f=new Float64Array(16*S);
 private kind=new Uint8Array(16);private form=new Uint8Array(16);private flags=new Uint8Array(16);private asleep=new Uint8Array(16);private island=new Int32Array(16);private parent=new Int32Array(16);
 private handles:(RigidBody|null)[]=[null];private hulls:(Hull|null)[]=[null];private cores:(Float64Array|null)[]=[null];private free:number[]=[];
 /** One past the highest slot in use; slot 0 is the immovable world. */
 private top=1;private order:number[]=[];
 private manifolds=new Map<number,Manifold>();private pool:Manifold[]=[];private active:Manifold[]=[];private activeCount=0;
 private joints:Joint[]=[];private apart=new Set<number>();
 private candidates:number[]=[];private staticHulls=new Map<number,Hull>();private index:StaticBroadphase|null=null;
 private stamp=0;
 gravity:number;substeps:number;floor:boolean;staticFriction:number;staticRestitution:number;ticks=0;
 /** Hits of the last tick above `impactThreshold` m/s, for sounds and effects. Reused every tick. */
 readonly impacts:Impact[]=[];impactThreshold=1;
 /** Last tick: bodies simulated, contact points solved. */
 readonly stats={bodies:0,awake:0,contacts:0,pairs:0};
 constructor(public obstacles:readonly Obstacle[]=[],options:DynamicsOptions={}){
  this.gravity=options.gravity??20.45;this.substeps=Math.max(1,Math.floor(options.substeps??2));this.floor=options.floor??true;
  this.staticFriction=options.staticFriction??.6;this.staticRestitution=options.staticRestitution??0;
  this.kind[0]=GROUND;this.f[QW]=1;this.f[OQW]=1;this.f[FR]=this.staticFriction;
  this.setObstacles(obstacles);
 }
 /** Replaces the static map and wakes every body. */
 setObstacles(obstacles:readonly Obstacle[]){
  this.obstacles=obstacles;this.index=staticBroadphaseFor(obstacles)??registerStaticObstacles(obstacles);this.staticHulls.clear();
  for(const [key,m] of this.manifolds)if(key>=STATIC_KEY){this.manifolds.delete(key);this.pool.push(m);}
  this.wakeAll();
 }
 get bodyCount(){let n=0;for(let i=1;i<this.top;i++)if(this.kind[i])n++;return n;}
 *bodies():IterableIterator<RigidBody>{for(let i=1;i<this.top;i++){const h=this.handles[i];if(h)yield h;}}
 isAwake(slot:number){return this.asleep[slot]===0;}
 private grow(){
  const n=this.kind.length*2,f=new Float64Array(n*S);f.set(this.f);this.f=f;
  const u8=(a:Uint8Array)=>{const b=new Uint8Array(n);b.set(a);return b;},i32=(a:Int32Array)=>{const b=new Int32Array(n);b.set(a);return b;};
  this.kind=u8(this.kind);this.form=u8(this.form);this.flags=u8(this.flags);this.asleep=u8(this.asleep);this.island=i32(this.island);this.parent=i32(this.parent);
 }
 createBody(o:BodyOptions):RigidBody{
  const slot=this.free.length?this.free.pop()!:this.top++;if(slot>=this.kind.length)this.grow();
  const f=this.f,i=slot*S,s=o.shape,motion=o.motion??'dynamic';f.fill(0,i,i+S);
  let volume=0,ix=0,iy=0,iz=0;
  if(s.type==='sphere'){const r=s.radius;this.form[slot]=SPHERE;f[i+HX]=r;f[i+RADIUS]=r;f[i+CORE]=r;volume=4/3*PI*r*r*r;ix=iy=iz=.4*r*r;}
  else if(s.type==='box'){const h=s.half;this.form[slot]=BOX;f[i+HX]=h.x;f[i+HY]=h.y;f[i+HZ]=h.z;f[i+RADIUS]=Math.sqrt(h.x*h.x+h.y*h.y+h.z*h.z);f[i+CORE]=Math.min(h.x,h.y,h.z);volume=8*h.x*h.y*h.z;
   ix=(h.y*h.y+h.z*h.z)/3;iy=(h.x*h.x+h.z*h.z)/3;iz=(h.x*h.x+h.y*h.y)/3;}
  else{const r=s.radius,h=s.halfHeight;this.form[slot]=CAPSULE;f[i+HX]=r;f[i+HY]=h;f[i+RADIUS]=r+h;f[i+CORE]=r;
   const vc=PI*r*r*2*h,vs=4/3*PI*r*r*r;volume=vc+vs;const c=vc/volume,e=vs/volume;
   iy=c*.5*r*r+e*.4*r*r;ix=iz=c*(r*r/4+h*h/3)+e*(.4*r*r+h*h+.75*h*r);}
  const mass=o.mass??(o.density??300)*volume;f[i+MASS]=mass;
  if(motion==='dynamic'){if(!(mass>0)||!Number.isFinite(mass))throw new RangeError('a dynamic body needs a positive mass');
   f[i+IM]=1/mass;if(!o.fixedRotation){f[i+LX]=1/(mass*ix);f[i+LY]=1/(mass*iy);f[i+LZ]=1/(mass*iz);}}
  this.kind[slot]=motion==='dynamic'?DYNAMIC:KINEMATIC;this.flags[slot]=o.dynamicOnly?1:0;this.asleep[slot]=0;this.island[slot]=0;
  f[i+GS]=o.gravityScale??1;f[i+FR]=o.friction??.6;f[i+RE]=o.restitution??0;f[i+LD]=o.linearDamping??0;f[i+AD]=o.angularDamping??.05;
  if(o.velocity){f[i+VX]=o.velocity.x;f[i+VY]=o.velocity.y;f[i+VZ]=o.velocity.z;}
  if(o.angularVelocity){f[i+WX]=o.angularVelocity.x;f[i+WY]=o.angularVelocity.y;f[i+WZ]=o.angularVelocity.z;}
  const handle=new RigidBody(this,slot,s.type==='box'?{type:'box',half:{x:s.half.x,y:s.half.y,z:s.half.z}}:{...s},motion);this.handles[slot]=handle;this.hulls[slot]=s.type==='box'?new Hull():null;this.cores[slot]=s.type==='box'?null:new Float64Array(6);
  this.order.push(slot);this.place(slot,o.position,o.rotation??{x:0,y:0,z:0,w:1});return handle;
 }
 remove(body:RigidBody){
  if(body.removed||this.handles[body.slot]!==body)return;const slot=body.slot;
  for(const j of [...this.joints])if(j.a===slot||j.b===slot)this.removeJoint(j);
  this.wakeTouching(slot);
  for(const [key,m] of this.manifolds)if(m.a===slot||m.b===slot){this.manifolds.delete(key);this.pool.push(m);}
  body.removed=true;this.handles[slot]=null;this.kind[slot]=DEAD;this.order.splice(this.order.indexOf(slot),1);
  this.free.push(slot);this.free.sort((a,b)=>b-a);
 }
 /** @internal */
 place(slot:number,p:Vec3Like,q?:QuatLike){
  const f=this.f,i=slot*S;f[i+PX]=f[i+OX]=p.x;f[i+PY]=f[i+OY]=p.y;f[i+PZ]=f[i+OZ]=p.z;
  if(q){const k=1/(Math.sqrt(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w)||1);f[i+QX]=q.x*k;f[i+QY]=q.y*k;f[i+QZ]=q.z*k;f[i+QW]=q.w*k;}
  f[i+OQX]=f[i+QX];f[i+OQY]=f[i+QY];f[i+OQZ]=f[i+QZ];f[i+OQW]=f[i+QW];
  this.wakeTouching(slot);this.wake(slot);this.refresh(slot);
 }
 /** @internal */
 follow(slot:number,x:number,y:number,z:number,vx:number,vy:number,vz:number){const f=this.f,i=slot*S;this.asleep[slot]=0;f[i+PX]=x;f[i+PY]=y;f[i+PZ]=z;f[i+VX]=vx;f[i+VY]=vy;f[i+VZ]=vz;this.refresh(slot);}
 /** @internal */
 setHalfHeight(slot:number,y:number){
  const f=this.f,i=slot*S,x=f[i+HX],z=f[i+HZ];if(this.form[slot]!==BOX||f[i+LX]||f[i+LY]||f[i+LZ])throw new Error('only a box with fixed rotation changes height');
  if(!(y>0)||!Number.isFinite(y))throw new RangeError('height must be positive');
  const shape=this.handles[slot]!.shape;if(shape.type==='box')shape.half={x:shape.half.x,y,z:shape.half.z};
  f[i+HY]=y;f[i+RADIUS]=Math.sqrt(x*x+y*y+z*z);f[i+CORE]=Math.min(x,y,z);this.refresh(slot);
 }
 /** @internal */
 impulse(slot:number,x:number,y:number,z:number,at?:Vec3Like){
  const f=this.f,i=slot*S;if(this.kind[slot]!==DYNAMIC)return;this.wake(slot);
  f[i+VX]+=x*f[i+IM];f[i+VY]+=y*f[i+IM];f[i+VZ]+=z*f[i+IM];
  if(at){const rx=at.x-f[i+PX],ry=at.y-f[i+PY],rz=at.z-f[i+PZ];spin(f,i,ry*z-rz*y,rz*x-rx*z,rx*y-ry*x,1);}
 }
 /** Wakes a body and everything that fell asleep together with it. */
 wake(slot:number){
  const f=this.f;f[slot*S+REST]=0;if(!this.asleep[slot])return;const id=this.island[slot];
  for(let i=1;i<this.top;i++)if(this.asleep[i]&&this.island[i]===id){this.asleep[i]=0;f[i*S+REST]=0;}
 }
 wakeAll(){for(let i=1;i<this.top;i++){this.asleep[i]=0;this.f[i*S+REST]=0;}}
 private wakeTouching(slot:number){for(const m of this.manifolds.values()){if(!m.count)continue;if(m.a===slot&&m.b)this.wake(m.b);else if(m.b===slot)this.wake(m.a);}}

 createJoint(o:JointOptions):Joint{
  const a=o.a.slot,b=o.b?o.b.slot:0,pb=o.anchorB??o.anchorA,kind=o.type==='rod'?1:o.type==='rope'?2:0,points=o.type==='hinge'?2:1;
  const dx=pb.x-o.anchorA.x,dy=pb.y-o.anchorA.y,dz=pb.z-o.anchorA.z,j=new Joint(o,a,b,kind,points,o.length??Math.sqrt(dx*dx+dy*dy+dz*dz));
  let ax=0,ay=0,az=0;
  if(points===2){const v=o.axis??{x:0,y:1,z:0},k=.25/(Math.sqrt(v.x*v.x+v.y*v.y+v.z*v.z)||1);ax=v.x*k;ay=v.y*k;az=v.z*k;}
  for(let p=0;p<points;p++){const s=points===2?p*2-1:0,d=j.data,i=p*J;
   this.toLocal(a,o.anchorA.x+ax*s,o.anchorA.y+ay*s,o.anchorA.z+az*s,d,i);this.toLocal(b,pb.x+ax*s,pb.y+ay*s,pb.z+az*s,d,i+3);}
  this.joints.push(j);if(b&&!o.collide)this.apart.add(pairKey(a,b));this.wake(a);if(b)this.wake(b);return j;
 }
 removeJoint(j:Joint){const i=this.joints.indexOf(j);if(i<0)return;this.joints.splice(i,1);j.removed=true;
  if(j.b&&!this.joints.some(k=>pairKey(k.a,k.b)===pairKey(j.a,j.b)&&!k.options.collide))this.apart.delete(pairKey(j.a,j.b));this.wake(j.a);if(j.b)this.wake(j.b);}
 /** World positions of a joint's two anchors, for drawing. */
 jointAnchors(j:Joint,a:Vec3Like,b:Vec3Like){
  let ax=0,ay=0,az=0,bx=0,by=0,bz=0;const n=j.points;
  for(let p=0;p<n;p++){this.toWorld(j.a,j.data,p*J,t3);ax+=t3[0]/n;ay+=t3[1]/n;az+=t3[2]/n;this.toWorld(j.b,j.data,p*J+3,t3);bx+=t3[0]/n;by+=t3[1]/n;bz+=t3[2]/n;}
  a.x=ax;a.y=ay;a.z=az;b.x=bx;b.y=by;b.z=bz;
 }
 private toLocal(slot:number,x:number,y:number,z:number,out:Float64Array,at:number){const f=this.f,i=slot*S;if(!slot){out[at]=x;out[at+1]=y;out[at+2]=z;return;}
  const dx=x-f[i+PX],dy=y-f[i+PY],dz=z-f[i+PZ];for(let k=0;k<3;k++)out[at+k]=f[i+R+k]*dx+f[i+R+3+k]*dy+f[i+R+6+k]*dz;}
 private toWorld(slot:number,v:Float64Array,at:number,out:Float64Array){const f=this.f,i=slot*S;if(!slot){out[0]=v[at];out[1]=v[at+1];out[2]=v[at+2];return;}
  for(let k=0;k<3;k++)out[k]=f[i+PX+k]+f[i+R+k*3]*v[at]+f[i+R+k*3+1]*v[at+1]+f[i+R+k*3+2]*v[at+2];}

 /** Everything derived from a pose: rotation matrix, world inverse inertia, collision shape, bounds. */
 private refresh(slot:number){
  const f=this.f,i=slot*S,x=f[i+QX],y=f[i+QY],z=f[i+QZ],w=f[i+QW],r=i+R;
  const m0=f[r]=1-2*(y*y+z*z),m1=f[r+1]=2*(x*y-z*w),m2=f[r+2]=2*(x*z+y*w),m3=f[r+3]=2*(x*y+z*w),m4=f[r+4]=1-2*(x*x+z*z),m5=f[r+5]=2*(y*z-x*w),m6=f[r+6]=2*(x*z-y*w),m7=f[r+7]=2*(y*z+x*w),m8=f[r+8]=1-2*(x*x+y*y);
  const a=f[i+LX],b=f[i+LY],c=f[i+LZ];
  f[i+I00]=m0*m0*a+m1*m1*b+m2*m2*c;f[i+I01]=m0*m3*a+m1*m4*b+m2*m5*c;f[i+I02]=m0*m6*a+m1*m7*b+m2*m8*c;
  f[i+I11]=m3*m3*a+m4*m4*b+m5*m5*c;f[i+I12]=m3*m6*a+m4*m7*b+m5*m8*c;f[i+I22]=m6*m6*a+m7*m7*b+m8*m8*c;
  const hx=f[i+HX],hy=f[i+HY],hz=f[i+HZ],px=f[i+PX],py=f[i+PY],pz=f[i+PZ],form=this.form[slot];let ex=hx,ey=hx,ez=hx;
  if(form===BOX){ex=Math.abs(m0)*hx+Math.abs(m1)*hy+Math.abs(m2)*hz;ey=Math.abs(m3)*hx+Math.abs(m4)*hy+Math.abs(m5)*hz;ez=Math.abs(m6)*hx+Math.abs(m7)*hy+Math.abs(m8)*hz;
   this.hulls[slot]!.setBox(px,py,pz,f,r,hx,hy,hz);}
  else{const k=form===CAPSULE?hy:0,ux=m1*k,uy=m4*k,uz=m7*k,core=this.cores[slot]!;core[0]=px-ux;core[1]=py-uy;core[2]=pz-uz;core[3]=px+ux;core[4]=py+uy;core[5]=pz+uz;ex+=Math.abs(ux);ey+=Math.abs(uy);ez+=Math.abs(uz);}
  f[i+EX]=ex+MARGIN;f[i+EY]=ey+MARGIN;f[i+EZ]=ez+MARGIN;this.reach(slot,0);
 }
 /** Bounds that cover the coming tick's travel, so a pair is seen before it touches. */
 private reach(slot:number,dt:number){
  const f=this.f,i=slot*S,px=f[i+PX],py=f[i+PY],pz=f[i+PZ],ex=f[i+EX],ey=f[i+EY],ez=f[i+EZ];
  const vx=f[i+VX]*dt,vy=f[i+VY]*dt,vz=f[i+VZ]*dt;
  f[i+MINX]=px-ex+Math.min(0,vx);f[i+MAXX]=px+ex+Math.max(0,vx);f[i+MINY]=py-ey+Math.min(0,vy);f[i+MAXY]=py+ey+Math.max(0,vy);f[i+MINZ]=pz-ez+Math.min(0,vz);f[i+MAXZ]=pz+ez+Math.max(0,vz);
 }
 private obstacleHull(i:number){let h=this.staticHulls.get(i);if(!h){h=new Hull().setObstacle(this.obstacles[i]);this.staticHulls.set(i,h);}return h;}

 step(dt:number){
  if(!(dt>0)||!Number.isFinite(dt))return;
  const f=this.f,n=this.top,{kind,asleep}=this;this.ticks++;this.stamp++;this.activeCount=0;
  let bodies=0,awake=0;
  for(let s=1;s<n;s++){if(!kind[s])continue;bodies++;if(asleep[s])continue;if(kind[s]===DYNAMIC)awake++;const i=s*S;
   for(let k=0;k<3;k++)f[i+OX+k]=f[i+PX+k];for(let k=0;k<4;k++)f[i+OQX+k]=f[i+QX+k];this.reach(s,dt);}
  // Nothing awake and nothing moving: the whole world is at rest.
  if(!this.busy()){this.impacts.length=0;this.activeCount=0;this.stats.bodies=bodies;this.stats.awake=this.stats.contacts=this.stats.pairs=0;return;}
  this.collide(dt);this.prepareJoints();
  const h=dt/this.substeps,inverse=1/h;
  // Contact stiffness: as stiff as the substep rate can carry, heavily damped.
  const hertz=Math.min(60,.25*inverse);soften(soft,0,hertz,10,h);soften(soft,3,2*hertz,10,h);soften(soft,6,Math.min(60,.25*inverse),2,h);
  for(let k=0;k<this.substeps;k++){
   this.integrateVelocities(h);this.warmStart();this.warmJoints();this.solveJoints(true,inverse);this.solveContacts(true,inverse);
   this.integratePositions(h);this.solveJoints(false,inverse);this.solveContacts(false,inverse);
  }
  this.bounce();this.finish(dt);this.stats.bodies=bodies;this.stats.awake=awake;
 }
 // ------------------------------------------------------------ contact finding
 private collide(dt:number){
  const f=this.f,order=this.order,{kind,asleep,flags}=this;let pairs=0;
  // Sweep and prune along x. The order barely changes between ticks, so this insertion sort is near linear.
  for(let i=1;i<order.length;i++){const v=order[i],x=f[v*S+MINX];let j=i-1;while(j>=0){const u=order[j],y=f[u*S+MINX];if(y<x||y===x&&u<v)break;order[j+1]=u;j--;}order[j+1]=v;}
  // Bounds in sweep order, packed: the pair loop reads nothing else.
  const n=order.length;if(this.packed.length<n*6)this.packed=new Float64Array(this.kind.length*6);const p=this.packed;
  for(let i=0;i<n;i++){const from=order[i]*S+MINX,to=i*6;for(let k=0;k<6;k++)p[to+k]=f[from+k];}
  // A moving body wakes what it is about to reach, before any contact is made.
  // Waking brings in pairs that were skipped as resting, so the sweep starts over.
  const list=this.pairList;let found=0,again=true;
  while(again){again=false;found=0;
   for(let i=0;i<n&&!again;i++){
    const a=order[i],q=i*6,end=p[q+3],minY=p[q+1],minZ=p[q+2],maxY=p[q+4],maxZ=p[q+5],idle=this.resting(a);
    for(let j=i+1,r=q+6;j<n;j++,r+=6){if(p[r]>end)break;
     if(minY>p[r+4]||p[r+1]>maxY||minZ>p[r+5]||p[r+2]>maxZ)continue;
     const b=order[j],still=this.resting(b);
     if(kind[a]!==DYNAMIC&&kind[b]!==DYNAMIC||flags[a]&&kind[b]!==DYNAMIC||flags[b]&&kind[a]!==DYNAMIC)continue;
     if((asleep[a]&&this.lively(b)||asleep[b]&&this.lively(a))&&!this.together(a,b)){this.wake(asleep[a]?a:b);again=true;break;}
     if(idle&&still||this.together(a,b))continue;
     list[found++]=a<b?a:b;list[found++]=a<b?b:a;}}}
  for(let i=0;i<found;i+=2)this.pair(list[i],list[i+1],-1,dt);
  pairs=found/2;
  for(let s=1;s<this.top;s++){if(kind[s]!==DYNAMIC||asleep[s]||flags[s])continue;const i=s*S;
   if(this.floor&&f[i+MINY]<=0){pairs++;this.pair(s,0,-2,dt);}
   if(this.index?.count){const n=this.index.queryAabbInto(f[i+MINX],f[i+MINY],f[i+MINZ],f[i+MAXX],f[i+MAXY],f[i+MAXZ],this.candidates);
    for(let k=0;k<n;k++){pairs++;this.pair(s,0,this.candidates[k],dt);}}}
  for(const [key,m] of this.manifolds)if(m.stamp!==this.stamp&&!(this.resting(m.a)&&this.resting(m.b))){this.manifolds.delete(key);this.pool.push(m);}
  this.stats.pairs=pairs;
 }
 private packed=new Float64Array(0);private pairList:number[]=[];
 private busy(){for(let s=1;s<this.top;s++)if(this.kind[s]===DYNAMIC?!this.asleep[s]:this.kind[s]===KINEMATIC&&this.lively(s))return true;return false;}
 private together(a:number,b:number){return this.apart.size>0&&this.apart.has(pairKey(a,b));}
 /** Not an awake dynamic body: such pairs keep their contacts without solving them. */
 private resting(s:number){return this.kind[s]!==DYNAMIC||this.asleep[s]!==0;}
 private lively(s:number){const f=this.f,i=s*S;return this.kind[s]===KINEMATIC?f[i+VX]!==0||f[i+VY]!==0||f[i+VZ]!==0:f[i+VX]*f[i+VX]+f[i+VY]*f[i+VY]+f[i+VZ]*f[i+VZ]>SLEEP_LINEAR*SLEEP_LINEAR*4||f[i+WX]*f[i+WX]+f[i+WY]*f[i+WY]+f[i+WZ]*f[i+WZ]>SLEEP_ANGULAR*SLEEP_ANGULAR*4;}
 /** obstacle: -1 for a body pair, -2 for the floor, otherwise the static index. */
 private pair(a:number,b:number,obstacle:number,dt:number){
  const f=this.f,ai=a*S,bi=b*S,boxA=this.form[a]===BOX,ra=f[ai+HX];contact.count=0;
  // Faster pairs are caught earlier, up to half the thinner body.
  const dx=f[bi+VX]-f[ai+VX],dy=f[bi+VY]-f[ai+VY],dz=f[bi+VZ]-f[ai+VZ],thin=b?Math.min(f[ai+CORE],f[bi+CORE]):f[ai+CORE],margin=MARGIN+Math.min(Math.sqrt(dx*dx+dy*dy+dz*dz)*dt,thin*.5);
  if(obstacle===-2){if(boxA)hullFloor(this.hulls[a]!,margin);else roundFloor(this.cores[a]!,ra,margin);}
  else if(obstacle>=0){const h=this.obstacleHull(obstacle);if(boxA)hullHull(this.hulls[a]!,h,margin);else roundHull(this.cores[a]!,ra,h,margin);}
  else{const boxB=this.form[b]===BOX;
   if(boxA&&boxB)hullHull(this.hulls[a]!,this.hulls[b]!,margin);
   else if(boxB)roundHull(this.cores[a]!,ra,this.hulls[b]!,margin);
   else if(boxA){roundHull(this.cores[b]!,f[bi+HX],this.hulls[a]!,margin);const n=contact.n;n[0]=-n[0];n[1]=-n[1];n[2]=-n[2];}
   else roundRound(this.cores[a]!,ra,this.cores[b]!,f[bi+HX],margin);}
  if(!contact.count)return;
  const key=obstacle===-1?a*KEY+b:STATIC_KEY+a*KEY+obstacle+2;let m=this.manifolds.get(key),fresh=false;
  if(!m){m=this.pool.pop()??new Manifold();m.count=0;fresh=true;this.manifolds.set(key,m);}
  m.a=a;m.b=b;m.stamp=this.stamp;m.friction=Math.sqrt(f[ai+FR]*(b?f[bi+FR]:this.staticFriction));m.restitution=Math.max(f[ai+RE],b?f[bi+RE]:this.staticRestitution);
  // Rolling resistance keeps balls and capsules from rolling forever on flat ground.
  m.rolling=boxA&&(b===0||this.form[b]===BOX)?0:.004+.012*m.friction;if(fresh)m.roll.fill(0);
  this.prepare(m,fresh);this.active[this.activeCount++]=m;
 }
 private prepare(m:Manifold,fresh:boolean){
  const f=this.f,ai=m.a*S,bi=m.b*S,n=m.n,p=m.p,nx=contact.n[0],ny=contact.n[1],nz=contact.n[2],old=fresh?0:m.count;
  let tx:number,ty:number,tz:number;
  if(Math.abs(nx)>.57735){const k=1/Math.sqrt(nx*nx+ny*ny);tx=ny*k;ty=-nx*k;tz=0;}else{const k=1/Math.sqrt(ny*ny+nz*nz);tx=0;ty=nz*k;tz=-ny*k;}
  const ux=ny*tz-nz*ty,uy=nz*tx-nx*tz,uz=nx*ty-ny*tx;
  for(let i=0;i<old*P;i++)previous[i]=p[i];
  n[0]=nx;n[1]=ny;n[2]=nz;n[3]=tx;n[4]=ty;n[5]=tz;n[6]=ux;n[7]=uy;n[8]=uz;m.count=contact.count;m.bounced=false;
  const wa=this.moves(m.a)?1:0,wb=this.moves(m.b)?1:0,im=wa*f[ai+IM]+wb*f[bi+IM];
  for(let k=0;k<contact.count;k++){const i=k*P,c=k*4,x=contact.p[c],y=contact.p[c+1],z=contact.p[c+2],s=contact.p[c+3];
   const ax=x-f[ai+PX],ay=y-f[ai+PY],az=z-f[ai+PZ],bx=x-f[bi+PX],by=y-f[bi+PY],bz=z-f[bi+PZ];
   p[i]=ax;p[i+1]=ay;p[i+2]=az;p[i+3]=bx;p[i+4]=by;p[i+5]=bz;p[i+6]=s;
   p[i+10]=1/(im+wa*turn(f,ai,ay*nz-az*ny,az*nx-ax*nz,ax*ny-ay*nx)+wb*turn(f,bi,by*nz-bz*ny,bz*nx-bx*nz,bx*ny-by*nx));
   p[i+11]=1/(im+wa*turn(f,ai,ay*tz-az*ty,az*tx-ax*tz,ax*ty-ay*tx)+wb*turn(f,bi,by*tz-bz*ty,bz*tx-bx*tz,bx*ty-by*tx));
   p[i+12]=1/(im+wa*turn(f,ai,ay*uz-az*uy,az*ux-ax*uz,ax*uy-ay*ux)+wb*turn(f,bi,by*uz-bz*uy,bz*ux-bx*uz,bx*uy-by*ux));
   p[i+13]=(f[bi+VX]+f[bi+WY]*bz-f[bi+WZ]*by-f[ai+VX]-f[ai+WY]*az+f[ai+WZ]*ay)*nx+(f[bi+VY]+f[bi+WZ]*bx-f[bi+WX]*bz-f[ai+VY]-f[ai+WZ]*ax+f[ai+WX]*az)*ny+(f[bi+VZ]+f[bi+WX]*by-f[bi+WY]*bx-f[ai+VZ]-f[ai+WX]*ay+f[ai+WY]*ax)*nz;
   p[i+14]=0;
   // The point in the first body's frame: last tick's impulse belongs to the nearest old point.
   for(let q=0;q<3;q++)p[i+15+q]=f[ai+R+q]*ax+f[ai+R+3+q]*ay+f[ai+R+6+q]*az;
   let from=-1,least=.03*.03;
   for(let o=0;o<old;o++){const j=o*P;if(previous[j+18])continue;const dx=previous[j+15]-p[i+15],dy=previous[j+16]-p[i+16],dz=previous[j+17]-p[i+17],q=dx*dx+dy*dy+dz*dz;if(q<least){least=q;from=j;}}
   if(from>=0){p[i+7]=previous[from+7];p[i+8]=previous[from+8];p[i+9]=previous[from+9];previous[from+18]=1;}else{p[i+7]=0;p[i+8]=0;p[i+9]=0;}
   p[i+18]=0;}
 }
 // ------------------------------------------------------------------- solver
 private integrateVelocities(h:number){
  const f=this.f,g=this.gravity*h;
  for(let s=1;s<this.top;s++){if(this.kind[s]!==DYNAMIC||this.asleep[s])continue;const i=s*S;
   const l=1/(1+h*f[i+LD]),a=1/(1+h*f[i+AD]);f[i+VX]*=l;f[i+VY]=(f[i+VY]-g*f[i+GS])*l;f[i+VZ]*=l;f[i+WX]*=a;f[i+WY]*=a;f[i+WZ]*=a;}
 }
 /** Sleeping bodies stay put, so contacts treat them as part of the world. */
 private moves(slot:number){return this.kind[slot]===DYNAMIC&&this.asleep[slot]===0;}
 private warmStart(){
  const f=this.f;
  for(let c=0;c<this.activeCount;c++){const m=this.active[c],ai=m.a*S,bi=m.b*S,n=m.n,p=m.p,fa=this.moves(m.a),fb=this.moves(m.b);
   for(let k=0;k<m.count;k++){const i=k*P,j=p[i+7],t=p[i+8],u=p[i+9];push(f,ai,bi,p,i,n[0]*j+n[3]*t+n[6]*u,n[1]*j+n[4]*t+n[7]*u,n[2]*j+n[5]*t+n[8]*u,fa,fb);}
   if(m.rolling){if(fa)spin(f,ai,m.roll[0],m.roll[1],m.roll[2],-1);if(fb)spin(f,bi,m.roll[0],m.roll[1],m.roll[2],1);}}
 }
 private solveContacts(bias:boolean,inverse:number){
  const f=this.f;
  for(let c=0;c<this.activeCount;c++){
   const m=this.active[c],ai=m.a*S,bi=m.b*S,n=m.n,p=m.p,fa=this.moves(m.a),fb=this.moves(m.b),q=fa&&fb?0:3;
   const nx=n[0],ny=n[1],nz=n[2],tx=n[3],ty=n[4],tz=n[5],ux=n[6],uy=n[7],uz=n[8];let total=0;
   // Friction first: the normal pass that follows then has the last word.
   for(let k=0;k<m.count;k++){const i=k*P,ax=p[i],ay=p[i+1],az=p[i+2],bx=p[i+3],by=p[i+4],bz=p[i+5];total+=p[i+7];
    const dx=f[bi+VX]+f[bi+WY]*bz-f[bi+WZ]*by-f[ai+VX]-f[ai+WY]*az+f[ai+WZ]*ay,dy=f[bi+VY]+f[bi+WZ]*bx-f[bi+WX]*bz-f[ai+VY]-f[ai+WZ]*ax+f[ai+WX]*az,dz=f[bi+VZ]+f[bi+WX]*by-f[bi+WY]*bx-f[ai+VZ]-f[ai+WX]*ay+f[ai+WY]*ax;
    let t=p[i+8]-p[i+11]*(dx*tx+dy*ty+dz*tz),u=p[i+9]-p[i+12]*(dx*ux+dy*uy+dz*uz);const limit=m.friction*p[i+7],size=t*t+u*u;
    if(size>limit*limit){const r=limit/Math.sqrt(size);t*=r;u*=r;}
    const dt=t-p[i+8],du=u-p[i+9];p[i+8]=t;p[i+9]=u;push(f,ai,bi,p,i,tx*dt+ux*du,ty*dt+uy*du,tz*dt+uz*du,fa,fb);}
   if(m.rolling)this.resistRolling(m,total,fa,fb);
   for(let k=0;k<m.count;k++){const i=k*P,ax=p[i],ay=p[i+1],az=p[i+2],bx=p[i+3],by=p[i+4],bz=p[i+5];
    const s=p[i+6]+(f[bi+DX]+f[bi+TY]*bz-f[bi+TZ]*by-f[ai+DX]-f[ai+TY]*az+f[ai+TZ]*ay)*nx+(f[bi+DY]+f[bi+TZ]*bx-f[bi+TX]*bz-f[ai+DY]-f[ai+TZ]*ax+f[ai+TX]*az)*ny+(f[bi+DZ]+f[bi+TX]*by-f[bi+TY]*bx-f[ai+DZ]-f[ai+TX]*ay+f[ai+TY]*ax)*nz;
    let v=0,mass=1,decay=0;
    if(s>0)v=s*inverse;else if(bias){v=Math.max(soft[q]*s,-PUSH_SPEED);mass=soft[q+1];decay=soft[q+2];}
    const vn=(f[bi+VX]+f[bi+WY]*bz-f[bi+WZ]*by-f[ai+VX]-f[ai+WY]*az+f[ai+WZ]*ay)*nx+(f[bi+VY]+f[bi+WZ]*bx-f[bi+WX]*bz-f[ai+VY]-f[ai+WZ]*ax+f[ai+WX]*az)*ny+(f[bi+VZ]+f[bi+WX]*by-f[bi+WY]*bx-f[ai+VZ]-f[ai+WX]*ay+f[ai+WY]*ax)*nz;
    const next=Math.max(0,p[i+7]-p[i+10]*mass*(vn+v)-decay*p[i+7]),j=next-p[i+7];p[i+7]=next;if(next>p[i+14])p[i+14]=next;
    push(f,ai,bi,p,i,nx*j,ny*j,nz*j,fa,fb);}
  }
 }
 private resistRolling(m:Manifold,total:number,fa:boolean,fb:boolean){
  const f=this.f,ai=m.a*S,bi=m.b*S,r=m.roll,a=fa?f[ai+I00]+f[ai+I11]+f[ai+I22]:0,b=fb?f[bi+I00]+f[bi+I11]+f[bi+I22]:0;if(!(a+b>0))return;
  const k=3/(a+b),limit=m.rolling*total;let x=r[0]-k*(f[bi+WX]-f[ai+WX]),y=r[1]-k*(f[bi+WY]-f[ai+WY]),z=r[2]-k*(f[bi+WZ]-f[ai+WZ]);
  const size=x*x+y*y+z*z;if(size>limit*limit){const c=limit/Math.sqrt(size);x*=c;y*=c;z*=c;}
  const dx=x-r[0],dy=y-r[1],dz=z-r[2];r[0]=x;r[1]=y;r[2]=z;if(fa)spin(f,ai,dx,dy,dz,-1);if(fb)spin(f,bi,dx,dy,dz,1);
 }
 private integratePositions(h:number){
  const f=this.f;
  for(let s=1;s<this.top;s++){if(!this.kind[s]||this.asleep[s])continue;const i=s*S;
   // The caps keep loose bodies stable. A kinematic body goes exactly where its owner sends it.
   const loose=this.kind[s]===DYNAMIC,speed=f[i+VX]*f[i+VX]+f[i+VY]*f[i+VY]+f[i+VZ]*f[i+VZ];if(loose&&speed>MAX_SPEED*MAX_SPEED){const k=MAX_SPEED/Math.sqrt(speed);f[i+VX]*=k;f[i+VY]*=k;f[i+VZ]*=k;}
   const rate=f[i+WX]*f[i+WX]+f[i+WY]*f[i+WY]+f[i+WZ]*f[i+WZ];if(loose&&rate>MAX_SPIN*MAX_SPIN){const k=MAX_SPIN/Math.sqrt(rate);f[i+WX]*=k;f[i+WY]*=k;f[i+WZ]*=k;}
   const dx=f[i+VX]*h,dy=f[i+VY]*h,dz=f[i+VZ]*h;f[i+DX]+=dx;f[i+DY]+=dy;f[i+DZ]+=dz;f[i+PX]+=dx;f[i+PY]+=dy;f[i+PZ]+=dz;
   if(rate===0)continue;
   const a=f[i+WX]*h,b=f[i+WY]*h,c=f[i+WZ]*h;f[i+TX]+=a;f[i+TY]+=b;f[i+TZ]+=c;
   const x=f[i+QX],y=f[i+QY],z=f[i+QZ],w=f[i+QW],qx=x+.5*(a*w+b*z-c*y),qy=y+.5*(b*w+c*x-a*z),qz=z+.5*(c*w+a*y-b*x),qw=w-.5*(a*x+b*y+c*z),k=1/Math.sqrt(qx*qx+qy*qy+qz*qz+qw*qw);
   f[i+QX]=qx*k;f[i+QY]=qy*k;f[i+QZ]=qz*k;f[i+QW]=qw*k;}
 }
 /** Restitution, once per tick from the approach speed before solving. Also collects impacts. */
 private bounce(){
  const f=this.f;let events=0,points=0;
  for(let c=0;c<this.activeCount;c++){const m=this.active[c],ai=m.a*S,bi=m.b*S,n=m.n,p=m.p,fa=this.moves(m.a),fb=this.moves(m.b);points+=m.count;let hard=0,at=0,sum=0;
   for(let k=0;k<m.count;k++){const i=k*P,v0=p[i+13];if(p[i+14]<=0)continue;sum+=p[i+14];if(-v0>hard){hard=-v0;at=i;}
    if(m.restitution===0||v0>-BOUNCE_SPEED)continue;
    const bx=p[i+3],by=p[i+4],bz=p[i+5],ax=p[i],ay=p[i+1],az=p[i+2];
    const vn=(f[bi+VX]+f[bi+WY]*bz-f[bi+WZ]*by-f[ai+VX]-f[ai+WY]*az+f[ai+WZ]*ay)*n[0]+(f[bi+VY]+f[bi+WZ]*bx-f[bi+WX]*bz-f[ai+VY]-f[ai+WZ]*ax+f[ai+WX]*az)*n[1]+(f[bi+VZ]+f[bi+WX]*by-f[bi+WY]*bx-f[ai+VZ]-f[ai+WX]*ay+f[ai+WY]*ax)*n[2];
    const next=Math.max(0,p[i+7]-p[i+10]*(vn+m.restitution*v0)),j=next-p[i+7];p[i+7]=next;push(f,ai,bi,p,i,n[0]*j,n[1]*j,n[2]*j,fa,fb);}
   if(hard>=this.impactThreshold&&sum>0){const e=this.impacts[events]??(this.impacts[events]={a:this.handles[m.a]!,b:null,x:0,y:0,z:0,impulse:0,speed:0});events++;
    e.a=this.handles[m.a]!;e.b=this.handles[m.b];e.x=f[ai+OX]+p[at];e.y=f[ai+OY]+p[at+1];e.z=f[ai+OZ]+p[at+2];e.impulse=sum;e.speed=hard;}}
  this.impacts.length=events;this.stats.contacts=points;
 }
 private finish(dt:number){
  const f=this.f,{kind,asleep,parent}=this;
  for(let s=1;s<this.top;s++){if(!kind[s]||asleep[s])continue;const i=s*S;f[i+DX]=f[i+DY]=f[i+DZ]=f[i+TX]=f[i+TY]=f[i+TZ]=0;
   if(kind[s]===DYNAMIC&&!this.flags[s])this.keepOutside(s);
   this.refresh(s);
   if(kind[s]===KINEMATIC){f[i+REST]=f[i+VX]||f[i+VY]||f[i+VZ]||f[i+WX]||f[i+WY]||f[i+WZ]?0:f[i+REST]+dt;continue;}
   const calm=f[i+VX]*f[i+VX]+f[i+VY]*f[i+VY]+f[i+VZ]*f[i+VZ]<SLEEP_LINEAR*SLEEP_LINEAR&&f[i+WX]*f[i+WX]+f[i+WY]*f[i+WY]+f[i+WZ]*f[i+WZ]<SLEEP_ANGULAR*SLEEP_ANGULAR;f[i+REST]=calm&&!this.flags[s]?f[i+REST]+dt:0;}
  // Bodies that touch or are joined sleep together or not at all.
  for(let s=0;s<this.top;s++)parent[s]=s;
  for(let c=0;c<this.activeCount;c++){const m=this.active[c];if(m.b&&kind[m.b]===DYNAMIC&&kind[m.a]===DYNAMIC&&!asleep[m.a]&&!asleep[m.b])this.union(m.a,m.b);}
  for(const j of this.joints){if(kind[j.a]===DYNAMIC&&kind[j.b]===DYNAMIC){if(!asleep[j.a]&&!asleep[j.b])this.union(j.a,j.b);}
   else if(kind[j.b]===KINEMATIC&&f[j.b*S+REST]===0)f[j.a*S+REST]=0;else if(kind[j.a]===KINEMATIC&&f[j.a*S+REST]===0&&j.b)f[j.b*S+REST]=0;}
  // A body resting on a moving platform keeps its island awake.
  for(let c=0;c<this.activeCount;c++){const m=this.active[c];if(m.b&&(kind[m.a]===KINEMATIC&&f[m.a*S+REST]===0||kind[m.b]===KINEMATIC&&f[m.b*S+REST]===0)){f[m.a*S+REST]=0;f[m.b*S+REST]=0;}}
  const rest=this.scratch(this.top);rest.fill(Infinity,0,this.top);
  for(let s=1;s<this.top;s++)if(kind[s]===DYNAMIC&&!asleep[s]){const r=this.root(s);rest[r]=Math.min(rest[r],f[s*S+REST]);}
  for(let s=1;s<this.top;s++)if(kind[s]===DYNAMIC&&!asleep[s]){const r=this.root(s);if(rest[r]>=SLEEP_SECONDS){asleep[s]=1;this.island[s]=r;const i=s*S;
   f[i+VX]=f[i+VY]=f[i+VZ]=f[i+WX]=f[i+WY]=f[i+WZ]=0;for(let k=0;k<3;k++)f[i+OX+k]=f[i+PX+k];for(let k=0;k<4;k++)f[i+OQX+k]=f[i+QX+k];}}
 }
 private restScratch=new Float64Array(16);
 private scratch(n:number){if(this.restScratch.length<n)this.restScratch=new Float64Array(this.kind.length);return this.restScratch;}
 private root(s:number){const p=this.parent;while(p[s]!==s){p[s]=p[p[s]];s=p[s];}return s;}
 private union(a:number,b:number){a=this.root(a);b=this.root(b);if(a<b)this.parent[b]=a;else this.parent[a]=b;}
 /** A small fast body must not jump over a thin wall between ticks: its centre is
  * swept against the static map and stops short of the first surface. */
 private keepOutside(s:number){
  const f=this.f,i=s*S,dx=f[i+PX]-f[i+OX],dy=f[i+PY]-f[i+OY],dz=f[i+PZ]-f[i+OZ],length=Math.sqrt(dx*dx+dy*dy+dz*dz),core=f[i+CORE];
  if(length<core*.5)return;
  const ux=dx/length,uy=dy/length,uz=dz/length;let hit=length+core*.5,found=false;
  if(this.floor&&uy<0){const t=f[i+OY]/-uy;if(t>=0&&t<hit){hit=t;found=true;}}
  if(this.index?.count){const reach=length+core,ox=f[i+OX],oy=f[i+OY],oz=f[i+OZ],n=this.index.queryAabbInto(Math.min(ox,ox+ux*reach),Math.min(oy,oy+uy*reach),Math.min(oz,oz+uz*reach),Math.max(ox,ox+ux*reach),Math.max(oy,oy+uy*reach),Math.max(oz,oz+uz*reach),this.candidates);
   for(let k=0;k<n;k++){const t=hullRay(this.obstacleHull(this.candidates[k]),ox,oy,oz,ux,uy,uz);if(t>=0&&t<hit){hit=t;found=true;}}}
  if(!found)return;const keep=Math.max(0,hit-core*.5);if(keep>=length)return;
  f[i+PX]=f[i+OX]+ux*keep;f[i+PY]=f[i+OY]+uy*keep;f[i+PZ]=f[i+OZ]+uz*keep;
 }
 // ------------------------------------------------------------------- joints
 private prepareJoints(){
  const f=this.f;
  for(const j of this.joints){
   // A joint works while either end is an awake dynamic body or a moving platform.
   if(this.idle(j.a)&&this.idle(j.b))continue;
   if(this.asleep[j.a])this.wake(j.a);if(this.asleep[j.b])this.wake(j.b);
   const ai=j.a*S,bi=j.b*S,d=j.data;
   for(let p=0;p<j.points;p++){const i=p*J;
    this.toWorld(j.a,d,i,t3);const ax=d[i+6]=t3[0]-f[ai+PX],ay=d[i+7]=t3[1]-f[ai+PY],az=d[i+8]=t3[2]-f[ai+PZ],wx=t3[0],wy=t3[1],wz=t3[2];
    this.toWorld(j.b,d,i+3,t3);const bx=d[i+9]=t3[0]-f[bi+PX],by=d[i+10]=t3[1]-f[bi+PY],bz=d[i+11]=t3[2]-f[bi+PZ];
    d[i+12]=t3[0]-wx;d[i+13]=t3[1]-wy;d[i+14]=t3[2]-wz;
    if(j.kind)continue;
    // K = (ma+mb) I - [ra] Ia [ra] - [rb] Ib [rb], inverted.
    const im=f[ai+IM]+f[bi+IM];k9.fill(0);k9[0]=k9[4]=k9[8]=im;crossInertia(f,ai,ax,ay,az);crossInertia(f,bi,bx,by,bz);invert(k9,d,i+15);}}
 }
 private idle(s:number){return this.kind[s]===DYNAMIC?this.asleep[s]!==0:this.kind[s]!==KINEMATIC||!this.lively(s);}
 private warmJoints(){
  const f=this.f;
  for(const j of this.joints){if(this.idle(j.a)&&this.idle(j.b))continue;const ai=j.a*S,bi=j.b*S,d=j.data;
   for(let p=0;p<j.points;p++){const i=p*J;let x=d[i+24],y=d[i+25],z=d[i+26];
    if(j.kind){const l=Math.sqrt(d[i+12]*d[i+12]+d[i+13]*d[i+13]+d[i+14]*d[i+14]),k=l>1e-9?x/l:0;x=d[i+12]*k;y=d[i+13]*k;z=d[i+14]*k;}
    shove(f,ai,bi,d[i+6],d[i+7],d[i+8],d[i+9],d[i+10],d[i+11],x,y,z);}}
 }
 private solveJoints(bias:boolean,inverse:number){
  const f=this.f,rate=soft[6],mass=bias?soft[7]:1,decay=bias?soft[8]:0;
  for(const j of this.joints){if(this.idle(j.a)&&this.idle(j.b))continue;const ai=j.a*S,bi=j.b*S,d=j.data;
   for(let p=0;p<j.points;p++){const i=p*J,ax=d[i+6],ay=d[i+7],az=d[i+8],bx=d[i+9],by=d[i+10],bz=d[i+11];
    const vx=f[bi+VX]+f[bi+WY]*bz-f[bi+WZ]*by-f[ai+VX]-f[ai+WY]*az+f[ai+WZ]*ay,vy=f[bi+VY]+f[bi+WZ]*bx-f[bi+WX]*bz-f[ai+VY]-f[ai+WZ]*ax+f[ai+WX]*az,vz=f[bi+VZ]+f[bi+WX]*by-f[bi+WY]*bx-f[ai+VZ]-f[ai+WX]*ay+f[ai+WY]*ax;
    const cx=d[i+12]+f[bi+DX]+f[bi+TY]*bz-f[bi+TZ]*by-f[ai+DX]-f[ai+TY]*az+f[ai+TZ]*ay,cy=d[i+13]+f[bi+DY]+f[bi+TZ]*bx-f[bi+TX]*bz-f[ai+DY]-f[ai+TZ]*ax+f[ai+TX]*az,cz=d[i+14]+f[bi+DZ]+f[bi+TX]*by-f[bi+TY]*bx-f[ai+DZ]-f[ai+TX]*ay+f[ai+TY]*ax;
    let x=0,y=0,z=0;
    if(j.kind===0){const b=bias?rate:0,ex=vx+b*cx,ey=vy+b*cy,ez=vz+b*cz,k=i+15;
     x=-mass*(d[k]*ex+d[k+1]*ey+d[k+2]*ez)-decay*d[i+24];y=-mass*(d[k+3]*ex+d[k+4]*ey+d[k+5]*ez)-decay*d[i+25];z=-mass*(d[k+6]*ex+d[k+7]*ey+d[k+8]*ez)-decay*d[i+26];
     d[i+24]+=x;d[i+25]+=y;d[i+26]+=z;}
    else{const length=Math.sqrt(cx*cx+cy*cy+cz*cz);if(length<1e-9)continue;const ux=cx/length,uy=cy/length,uz=cz/length,c=length-j.length;
     const k=1/(f[ai+IM]+f[bi+IM]+turn(f,ai,ay*uz-az*uy,az*ux-ax*uz,ax*uy-ay*ux)+turn(f,bi,by*uz-bz*uy,bz*ux-bx*uz,bx*uy-by*ux)),v=vx*ux+vy*uy+vz*uz;
     // A slack rope only stops the gap from closing faster than one substep allows.
     const slack=j.kind===2&&c<0,b=slack?c*inverse:bias?rate*c:0,m=slack?1:mass,g=slack?0:decay;
     let next=d[i+24]-m*k*(v+b)-g*d[i+24];if(j.kind===2)next=Math.min(0,next);const q=next-d[i+24];d[i+24]=next;x=ux*q;y=uy*q;z=uz*q;}
    shove(f,ai,bi,ax,ay,az,bx,by,bz,x,y,z);}}
 }
 // ------------------------------------------------------------------ queries
 /** Nearest body on a ray with a unit direction, or null. */
 raycast(ray:Ray,max:number,skip?:RigidBody|null):BodyHit|null{
  const f=this.f,o=ray.origin,d=ray.direction;let best=max,at=0;
  for(let s=1;s<this.top;s++){if(!this.kind[s]||this.flags[s]||skip&&s===skip.slot)continue;const i=s*S,x=f[i+PX]-o.x,y=f[i+PY]-o.y,z=f[i+PZ]-o.z,along=x*d.x+y*d.y+z*d.z,r=f[i+RADIUS],q=x*x+y*y+z*z-along*along;
   if(q>r*r+1e-9||along+r<0||along-r>best)continue;
   const t=this.form[s]===BOX?hullRay(this.hulls[s]!,o.x,o.y,o.z,d.x,d.y,d.z):capsuleRay(this.cores[s]!,f[i+HX],o.x,o.y,o.z,d.x,d.y,d.z);
   if(t>=0&&t<best){best=t;at=s;bodyNormal[0]=rayNormal[0];bodyNormal[1]=rayNormal[1];bodyNormal[2]=rayNormal[2];}}
  return at?{body:this.handles[at]!,distance:best,point:{x:o.x+d.x*best,y:o.y+d.y*best,z:o.z+d.z*best},normal:{x:bodyNormal[0],y:bodyNormal[1],z:bodyNormal[2]}}:null;
 }
 /** Contact points of the last tick for debug drawing: calls back with the point, the
  * normal and the normal impulse in newton seconds. Sleeping contacts are not listed. */
 contacts(visit:(x:number,y:number,z:number,nx:number,ny:number,nz:number,impulse:number)=>void){
  for(let c=0;c<this.activeCount;c++){const m=this.active[c],i=m.a*S;for(let k=0;k<m.count;k++){const p=k*P;if(m.p[p+7]>0)visit(this.f[i+OX]+m.p[p],this.f[i+OY]+m.p[p+1],this.f[i+OZ]+m.p[p+2],m.n[0],m.n[1],m.n[2],m.p[p+7]);}}
 }
 // ---------------------------------------------------------------- snapshots
 snapshot():DynamicsSnapshot{
  const n=this.top,bodies=new Float64Array(n*STATE_END),rest=new Float64Array(n);
  for(let s=0;s<n;s++){for(let k=0;k<STATE_END;k++)bodies[s*STATE_END+k]=this.f[s*S+k];rest[s]=this.f[s*S+REST];}
  const keys=[...this.manifolds.keys()].sort((a,b)=>a-b),W=3+P*4,contacts=new Float64Array(keys.length*(W+4));
  keys.forEach((key,k)=>{const m=this.manifolds.get(key)!,i=k*(W+4);contacts[i]=key;contacts[i+1]=m.a;contacts[i+2]=m.b;contacts[i+3]=m.count;contacts.set(m.p,i+4);contacts.set(m.roll,i+4+P*4);});
  const joints=new Float64Array(this.joints.length*6);this.joints.forEach((j,k)=>{for(let p=0;p<j.points;p++)for(let q=0;q<3;q++)joints[k*6+p*3+q]=j.data[p*J+24+q];});
  return{tick:this.ticks,bodies,rest,asleep:this.asleep.slice(0,n),island:this.island.slice(0,n),contacts,joints};
 }
 restore(s:DynamicsSnapshot){
  if(s.asleep.length!==this.top||s.joints.length!==this.joints.length*6)throw new Error('the snapshot belongs to a world with other bodies or joints');
  this.ticks=s.tick;
  for(let b=1;b<this.top;b++){const i=b*S;for(let k=0;k<STATE_END;k++)this.f[i+k]=s.bodies[b*STATE_END+k];this.f[i+REST]=s.rest[b];this.asleep[b]=s.asleep[b];this.island[b]=s.island[b];
   if(this.kind[b]){for(let k=0;k<3;k++)this.f[i+OX+k]=this.f[i+PX+k];for(let k=0;k<4;k++)this.f[i+OQX+k]=this.f[i+QX+k];this.refresh(b);}}
  for(const m of this.manifolds.values())this.pool.push(m);this.manifolds.clear();const W=7+P*4;
  for(let i=0;i<s.contacts.length;i+=W){const m=this.pool.pop()??new Manifold();m.a=s.contacts[i+1];m.b=s.contacts[i+2];m.count=s.contacts[i+3];m.stamp=0;m.p.set(s.contacts.subarray(i+4,i+4+P*4));m.roll.set(s.contacts.subarray(i+4+P*4,i+W));this.manifolds.set(s.contacts[i],m);}
  this.joints.forEach((j,k)=>{for(let p=0;p<j.points;p++)for(let q=0;q<3;q++)j.data[p*J+24+q]=s.joints[k*6+p*3+q];});
 }
}
const PI=3.141592653589793;
const pairKey=(a:number,b:number)=>a<b?a*KEY+b:b*KEY+a;
const previous=new Float64Array(4*P),soft=new Float64Array(9),t3=new Float64Array(3),k9=new Float64Array(9),rayNormal=new Float64Array(3),bodyNormal=new Float64Array(3);
/** Soft constraint: [bias rate, mass scale, impulse scale] for a spring of the given frequency and damping. */
function soften(out:Float64Array,at:number,hertz:number,damping:number,h:number){
 const w=2*PI*hertz,a=2*damping+h*w,b=h*w*a,c=1/(1+b);out[at]=w/a;out[at+1]=b*c;out[at+2]=c;
}
/** n . I^-1 n for the world inverse inertia of body i. */
function turn(f:Float64Array,i:number,x:number,y:number,z:number){return x*(f[i+I00]*x+f[i+I01]*y+f[i+I02]*z)+y*(f[i+I01]*x+f[i+I11]*y+f[i+I12]*z)+z*(f[i+I02]*x+f[i+I12]*y+f[i+I22]*z);}
/** Angular impulse. */
function spin(f:Float64Array,i:number,x:number,y:number,z:number,s:number){
 f[i+WX]+=s*(f[i+I00]*x+f[i+I01]*y+f[i+I02]*z);f[i+WY]+=s*(f[i+I01]*x+f[i+I11]*y+f[i+I12]*z);f[i+WZ]+=s*(f[i+I02]*x+f[i+I12]*y+f[i+I22]*z);
}
/** Equal and opposite impulse on both bodies at contact point i. fa, fb: the body can move. */
function push(f:Float64Array,ai:number,bi:number,p:Float64Array,i:number,x:number,y:number,z:number,fa:boolean,fb:boolean){
 if(fa){const m=f[ai+IM],rx=p[i],ry=p[i+1],rz=p[i+2],a=ry*z-rz*y,b=rz*x-rx*z,c=rx*y-ry*x;f[ai+VX]-=x*m;f[ai+VY]-=y*m;f[ai+VZ]-=z*m;
  f[ai+WX]-=f[ai+I00]*a+f[ai+I01]*b+f[ai+I02]*c;f[ai+WY]-=f[ai+I01]*a+f[ai+I11]*b+f[ai+I12]*c;f[ai+WZ]-=f[ai+I02]*a+f[ai+I12]*b+f[ai+I22]*c;}
 if(fb){const m=f[bi+IM],rx=p[i+3],ry=p[i+4],rz=p[i+5],a=ry*z-rz*y,b=rz*x-rx*z,c=rx*y-ry*x;f[bi+VX]+=x*m;f[bi+VY]+=y*m;f[bi+VZ]+=z*m;
  f[bi+WX]+=f[bi+I00]*a+f[bi+I01]*b+f[bi+I02]*c;f[bi+WY]+=f[bi+I01]*a+f[bi+I11]*b+f[bi+I12]*c;f[bi+WZ]+=f[bi+I02]*a+f[bi+I12]*b+f[bi+I22]*c;}
}
function shove(f:Float64Array,ai:number,bi:number,ax:number,ay:number,az:number,bx:number,by:number,bz:number,x:number,y:number,z:number){
 const m=f[ai+IM],q=f[bi+IM];if(m>0){f[ai+VX]-=x*m;f[ai+VY]-=y*m;f[ai+VZ]-=z*m;spin(f,ai,ay*z-az*y,az*x-ax*z,ax*y-ay*x,-1);}
 if(q>0){f[bi+VX]+=x*q;f[bi+VY]+=y*q;f[bi+VZ]+=z*q;spin(f,bi,by*z-bz*y,bz*x-bx*z,bx*y-by*x,1);}
}
/** Adds -[r] I^-1 [r] to k9. */
function crossInertia(f:Float64Array,i:number,x:number,y:number,z:number){
 const a=f[i+I00],b=f[i+I01],c=f[i+I02],d=f[i+I11],e=f[i+I12],g=f[i+I22];
 k9[0]+=g*y*y-2*e*y*z+d*z*z;k9[4]+=a*z*z-2*c*x*z+g*x*x;k9[8]+=d*x*x-2*b*x*y+a*y*y;
 const xy=-g*x*y+e*x*z+c*y*z-b*z*z,xz=e*x*y-c*y*y-d*x*z+b*y*z,yz=-e*x*x+c*x*y+b*x*z-a*y*z;
 k9[1]+=xy;k9[3]+=xy;k9[2]+=xz;k9[6]+=xz;k9[5]+=yz;k9[7]+=yz;
}
function invert(k:Float64Array,out:Float64Array,at:number){
 const a=k[0],b=k[1],c=k[2],d=k[4],e=k[5],g=k[8],x=d*g-e*e,y=c*e-b*g,z=b*e-c*d,q=a*x+b*y+c*z,s=q!==0?1/q:0;
 out[at]=x*s;out[at+1]=out[at+3]=y*s;out[at+2]=out[at+6]=z*s;out[at+4]=(a*g-c*c)*s;out[at+5]=out[at+7]=(b*c-a*e)*s;out[at+8]=(a*d-b*b)*s;
}
/** Entry distance of a unit ray into a hull, -1 for a miss or a start inside. */
export function hullRay(h:Hull,x:number,y:number,z:number,dx:number,dy:number,dz:number):number{
 let lo=-Infinity,hi=Infinity,face=-1;
 for(let i=0;i<6;i++){const a=h.n[i*3],b=h.n[i*3+1],c=h.n[i*3+2],s=a*x+b*y+c*z-h.d[i],v=a*dx+b*dy+c*dz;
  if(Math.abs(v)<1e-12){if(s>0)return -1;continue;}const t=-s/v;if(v<0){if(t>lo){lo=t;face=i;}}else if(t<hi)hi=t;if(lo>hi)return -1;}
 if(lo<0||face<0)return -1;rayNormal[0]=h.n[face*3];rayNormal[1]=h.n[face*3+1];rayNormal[2]=h.n[face*3+2];return lo;
}
function capsuleRay(c:Float64Array,r:number,x:number,y:number,z:number,dx:number,dy:number,dz:number):number{
 let best=-1;const ax=c[3]-c[0],ay=c[4]-c[1],az=c[5]-c[2],aa=ax*ax+ay*ay+az*az;
 const take=(t:number,cx:number,cy:number,cz:number)=>{if(t<0||best>=0&&t>=best)return;best=t;rayNormal[0]=(x+dx*t-cx)/r;rayNormal[1]=(y+dy*t-cy)/r;rayNormal[2]=(z+dz*t-cz)/r;};
 for(let e=0;e<(aa>0?6:3);e+=3){const ox=x-c[e],oy=y-c[e+1],oz=z-c[e+2],b=ox*dx+oy*dy+oz*dz,q=b*b-(ox*ox+oy*oy+oz*oz-r*r);if(q>=0)take(-b-Math.sqrt(q),c[e],c[e+1],c[e+2]);}
 if(aa>0){const ox=x-c[0],oy=y-c[1],oz=z-c[2],da=dx*ax+dy*ay+dz*az,oa=ox*ax+oy*ay+oz*az,A=aa-da*da,B=aa*(ox*dx+oy*dy+oz*dz)-oa*da,C=aa*(ox*ox+oy*oy+oz*oz)-oa*oa-r*r*aa,q=B*B-A*C;
  if(A>1e-12&&q>=0){const t=(-B-Math.sqrt(q))/A,k=(oa+t*da)/aa;if(k>=0&&k<=1)take(t,c[0]+ax*k,c[1]+ay*k,c[2]+az*k);}}
 return best;
}

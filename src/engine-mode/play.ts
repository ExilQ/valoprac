import {FixedStepper,Sandbox,SCENE_LIMITS,Vec3,type SandboxEvent,type SandboxInput,type Scene,type SceneObject,type Triple} from '@vwe/physics';
import {freshId} from './model';

/** What the left button does while playing. */
export const TOOLS=['gun','hand','blast','drop'] as const;
export type Tool=typeof TOOLS[number];
export const SPEEDS=[1,.5,.25,.1] as const;
export interface PlayKeys {forward:string;backward:string;left:string;right:string;walk:string;crouch:string;jump:string;}
export interface PlayStats {physicsMs:number;bodies:number;awake:number;contacts:number;speed:number;seconds:number;}
const FIRE_SECONDS=.1,DROP:Omit<SceneObject,'id'|'motion'>[]=[
 {type:'box',position:[0,0,0],size:[.6,.6,.6],color:'#c08a4a',surface:'thickWood'},{type:'sphere',position:[0,0,0],size:[.5,.5,.5],color:'#d86f5a',density:120,restitution:.6},
 {type:'capsule',position:[0,0,0],size:[.35,1,.35],color:'#7a8fd0'}];
/** Room between a dropped thing's middle and the player, and what it is dropped in front of. */
const MAX_DROPPED=120,DROP_GAP=.6;

/** The engine's bodies go at most 150 m/s. A platform that eases along its path peaks at 1.5 times its mean speed. */
const PLATFORM_SPEED=140;
function rideable(scene:Scene):Scene{
 return{...scene,objects:scene.objects.map(o=>{
  if(o.motion!=='mover'||!o.path)return o;const [x,y,z]=o.position,[a,b,c]=o.path.to,least=1.5*Math.hypot(a-x,b-y,c-z)/PLATFORM_SPEED;
  return o.path.seconds>=least?o:{...o,path:{...o.path,seconds:least}};})};
}
/** The engine always has a player. Someone who only watches is put out of reach of everything the scene can hold. */
const AWAY:Triple=[900,0,900];
/** The engine's sandbox for a person at the screen. */
class SeenSandbox extends Sandbox {
 private taken:Set<string>;
 constructor(scene:Scene,private view:{yaw:number;pitch:number}){super(rideable(scene));this.taken=new Set(scene.objects.map(o=>o.id));}
 /** Aims where the player looks now. The engine takes the view with each tick, and none comes while paused. */
 override aim(out=new Vec3(),yaw=this.view.yaw,pitch=this.view.pitch){return super.aim(out,yaw,pitch);}
 /** Fixed objects have no body, so the engine alone would hand out their ids again. */
 override spawnObject(o:Omit<SceneObject,'id'|'motion'>){let id=super.spawnObject(o);while(this.taken.has(id)){this.removeObject(id);id=super.spawnObject(o);}return id;}
}

/**
 * One run of a scene. `walk` puts the player inside; `watch` lets the physics run
 * while the editor's camera looks on. The scene file is never changed by a run.
 */
export class PlaySession {
 sandbox:Sandbox;yaw=0;pitch=0;tool:Tool='gun';paused=false;speed:number=1;
 /** Objects dropped while playing, oldest first: the view adds and removes them. */
 readonly dropped:SceneObject[]=[];
 readonly stats:PlayStats={physicsMs:0,bodies:0,awake:0,contacts:0,speed:0,seconds:0};
 private stepper=new FixedStepper(120,8,{maxDebtSeconds:.1});private down=new Set<string>();private jumps=0;private firing=false;private nextShot=0;private alpha=1;private singles=0;private kind=0;
 private input:SandboxInput={forward:0,strafe:0,walk:false,crouch:false,jump:false,jumpPresses:0,yaw:0,pitch:0};
 constructor(readonly scene:Scene,readonly mode:'walk'|'watch',private keys:PlayKeys){this.yaw=scene.spawn.yaw;this.sandbox=this.build();}
 private build(){const s=this.scene;return new SeenSandbox(this.mode==='watch'?{...s,spawn:{...s.spawn,position:AWAY}}:s,this);}
 /** Everything back to how the scene file has it. */
 restart(){this.sandbox=this.build();this.dropped.length=0;this.stepper.reset();this.yaw=this.scene.spawn.yaw;this.pitch=0;this.releaseKeys();this.alpha=1;}
 releaseKeys(){this.down.clear();this.firing=false;this.jumps=0;}
 key(code:string,pressed:boolean):boolean{
  const k=this.keys;if(![k.forward,k.backward,k.left,k.right,k.walk,k.crouch,k.jump].includes(code))return false;
  if(pressed){if(code===k.jump&&!this.down.has(code))this.jumps++;this.down.add(code);}else this.down.delete(code);return true;
 }
 look(dx:number,dy:number,radiansPerCount:number){this.yaw-=dx*radiansPerCount;this.pitch=Math.max(-1.55,Math.min(1.55,this.pitch-dy*radiansPerCount));}
 /** The left button. The gun repeats while it is held; the others act once. False when there is no room to drop a thing. */
 press():boolean{
  const s=this.sandbox;if(this.tool==='gun'){this.firing=true;this.nextShot=Math.min(this.nextShot,s.time);if(this.paused)s.shoot();return true;}
  if(this.tool==='hand'){if(s.holding)s.throwHeld();else s.grab();return true;}
  if(this.tool==='blast'){s.blast(s.lookPoint());return true;}
  return this.drop();
 }
 release(){this.firing=false;}
 /** The right button: lets go of what is held without throwing it. */
 alternate(){if(this.sandbox.holding)this.sandbox.grab();else if(this.tool==='drop')this.kind=(this.kind+1)%DROP.length;}
 private drop():boolean{
  const s=this.sandbox,shape=DROP[this.kind],eye=s.eye(),aim=s.aim(),far=Math.min(4,s.lookPoint(5).distanceTo(eye)-DROP_GAP);
  // Never through what is right in front of the player.
  if(far<DROP_GAP)return false;
  const position:Triple=[eye.x+aim.x*far,Math.max(shape.size[1]/2,eye.y+aim.y*far),eye.z+aim.z*far];
  const id=s.spawnObject({...shape,position});this.dropped.push({...shape,id,position,motion:'dynamic'});
  if(this.dropped.length>MAX_DROPPED)s.removeObject(this.dropped.shift()!.id);
  return true;
 }
 stepOnce(){this.paused=true;this.singles++;}
 private tick=()=>{
  const s=this.sandbox,i=this.input,k=this.keys,on=(code:string)=>this.down.has(code)?1:0,walk=this.mode==='walk';
  i.forward=walk?on(k.forward)-on(k.backward):0;i.strafe=walk?on(k.right)-on(k.left):0;i.walk=walk&&this.down.has(k.walk);i.crouch=walk&&this.down.has(k.crouch);
  i.jump=walk&&this.down.has(k.jump);i.jumpPresses=walk?this.jumps:0;this.jumps=0;i.yaw=this.yaw;i.pitch=this.pitch;s.step(i);
  if(this.firing&&this.tool==='gun'&&s.time>=this.nextShot){s.shoot();this.nextShot=s.time+FIRE_SECONDS;}
 };
 /** Advances by real seconds and returns the blend between the last two ticks for drawing. */
 frame(elapsed:number):number{
  const before=this.sandbox.ticks,start=performance.now();
  if(this.paused){for(;this.singles>0;this.singles--)this.tick();this.alpha=1;}
  else this.alpha=this.stepper.advance(elapsed*this.speed,this.tick);
  const ticks=this.sandbox.ticks-before,d=this.sandbox.dynamics.stats,q=this.stats;
  if(ticks)q.physicsMs+=((performance.now()-start)/ticks-q.physicsMs)*.1;
  q.bodies=d.bodies-1;q.awake=Math.max(0,d.awake-1);q.contacts=d.contacts;q.speed=this.sandbox.player.speed;q.seconds=(this.sandbox.ticks-this.sandbox.startedAt)/120;return this.alpha;
 }
 /** Events since the last call. */
 takeEvents():SandboxEvent[]{return this.sandbox.events.splice(0);}
 eye(alpha:number,out:Vec3):Vec3{
  const p=this.sandbox.player,a=p.previous,b=p.position,jumped=a.distanceToSquared(b)>4,k=jumped?1:alpha;
  return out.set(a.x+(b.x-a.x)*k,a.y+(b.y-a.y)*k+p.previousEyeHeight+(p.eyeHeight-p.previousEyeHeight)*k,a.z+(b.z-a.z)*k);
 }
 /** The scene with its loose objects, dropped ones too, where they lie now. What fell out of the world stays as it was. */
 settled(round=4):Scene{
  const far=(v:Vec3)=>[v.x,v.y,v.z].some(n=>!(Math.abs(n)<=SCENE_LIMITS.extent));
  const k=10**round,r=(n:number)=>Math.round(n*k)/k,p=new Vec3(),q={x:0,y:0,z:0,w:1};
  const objects=this.scene.objects.map(o=>{const b=o.motion==='dynamic'?this.sandbox.bodies.get(o.id):undefined;if(!b)return o;b.position(p);b.rotation(q);if(far(p))return o;
   return{...o,position:[r(p.x),r(p.y),r(p.z)] as Triple,rotation:[q.x,q.y,q.z,q.w] as [number,number,number,number]};});
  // Pins move with what they hold; ropes from the world keep their upper end.
  const moved=new Map(this.scene.objects.map((o,i)=>[o.id,{from:o,to:objects[i]}]));
  const carry=(id:string,a:Triple):Triple=>{const m=moved.get(id);
   if(!m||m.from===m.to)return a;const l=turn(m.from.rotation,[a[0]-m.from.position[0],a[1]-m.from.position[1],a[2]-m.from.position[2]],true),w=turn(m.to.rotation,l,false);
   return[r(w[0]+m.to.position[0]),r(w[1]+m.to.position[1]),r(w[2]+m.to.position[2])];};
  const joints=this.scene.joints.map(j=>{const b=j.anchorB??j.anchorA,stretch=j.type==='rope'||j.type==='rod',
   length=stretch?j.length??Math.hypot(b[0]-j.anchorA[0],b[1]-j.anchorA[1],b[2]-j.anchorA[2]):undefined;
   return{...j,anchorA:carry(j.a,j.anchorA),anchorB:j.b?carry(j.b,b):b,...(length===undefined?{}:{length}),
    ...(j.axis?{axis:unit(turn(moved.get(j.a)!.to.rotation,turn(moved.get(j.a)!.from.rotation,j.axis,true),false))}:{})};});
  const scene={...this.scene,objects,joints};
  for(const o of this.dropped){const b=this.sandbox.bodies.get(o.id);if(!b)continue;b.position(p);b.rotation(q);
   if(!far(p))objects.push({...o,id:freshId(scene,o.type),position:[r(p.x),r(p.y),r(p.z)],rotation:[q.x,q.y,q.z,q.w]});}
  return scene;
 }
}
function unit(v:Triple):Triple{const l=Math.hypot(...v)||1;return[v[0]/l,v[1]/l,v[2]/l];}
function turn(q:readonly number[]|undefined,v:Triple,inverse:boolean):Triple{
 if(!q)return v;const s=inverse?-1:1,[a,b,c,w]=[q[0]*s,q[1]*s,q[2]*s,q[3]],[x,y,z]=v,tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);
 return[x+w*tx+(b*tz-c*ty),y+w*ty+(c*tx-a*tz),z+w*tz+(a*ty-b*tx)];
}

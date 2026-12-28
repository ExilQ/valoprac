import * as THREE from 'three';
import type {Vec3} from '../types';

/**
 * 13.52 dust, sparks and flashes in the world, all in one instanced draw. Every particle is a quad whose whole flight
 * is worked out in the shader from its birth time, so a frame costs one uniform and no buffer write.
 *
 *  - puff: a soft ball of dust that leaves the surface, slows down and thins out;
 *  - spark: a hot streak along its own path that falls and cools;
 *  - flash: a short star that always faces the camera (a bullet hitting a bot, a bot's gun firing).
 *
 * Visual only, and kept small on purpose: a puff is at most PUFF_MAX metres across and gone within half a second,
 * and nothing here is drawn larger than the head it might stand in front of.
 */
export type ImpactKind='puff'|'spark'|'flash';
const KIND:Record<ImpactKind,number>={puff:0,spark:1,flash:2};
/** Largest radius (m) of a puff, and of a flash. */
export const PUFF_MAX=.13,FLASH_MAX=.11;
/** Particles alive at once; the oldest is reused. */
export const IMPACT_CAPACITY=192;
export interface ImpactParticle{kind:ImpactKind;at:Vec3;velocity:Vec3;size:number;life:number;color:number;seed:number;}

const vertexShader=/* glsl */`
attribute vec3 aAt;
attribute vec3 aVelocity;
attribute vec4 aLife;
attribute vec4 aLook;
uniform float uTime;
uniform vec2 uResolution;
varying vec2 vAt;
varying vec4 vLook;
varying float vAge;
varying float vSeed;
void main(){
  float age=(uTime-aLife.x)/aLife.y;
  vAt=position.xy;vLook=aLook;vAge=age;vSeed=aLife.w;
  if(aLife.x<0.0||age<0.0||age>=1.0){gl_Position=vec4(2.0,2.0,2.0,1.0);return;}
  float t=uTime-aLife.x,size=aLife.z;
  if(aLook.w>0.5&&aLook.w<1.5){
    // A streak from where the spark is back to where it was a moment ago.
    vec3 fall=vec3(0.0,-4.9,0.0);float before=max(0.0,t-0.022);
    vec4 head=modelViewMatrix*vec4(aAt+aVelocity*t+fall*t*t,1.0),tail=modelViewMatrix*vec4(aAt+aVelocity*before+fall*before*before,1.0);
    vec4 view=mix(tail,head,position.x*0.5+0.5);
    vec3 along=head.xyz-tail.xyz,side=cross(along,view.xyz);float l=length(side);
    side=l>1e-7?side/l:vec3(1.0,0.0,0.0);
    float pixel=2.0*max(-view.z,0.05)/(projectionMatrix[1][1]*uResolution.y);
    view.xyz+=side*position.y*max(size,0.8*pixel);
    gl_Position=projectionMatrix*view;return;
  }
  // Dust is stopped by the air: most of its way is done in the first third of its life.
  vec3 at=aAt+aVelocity*(aLook.w<0.5?aLife.y*0.45*(1.0-exp(-age*3.5)):0.0);
  vec4 view=modelViewMatrix*vec4(at,1.0);
  float radius=aLook.w<0.5?size*(0.35+0.65*sqrt(age)):size*(0.75+0.25*age);
  // Toward the camera by its own radius, so the wall behind does not cut the quad.
  view.xyz*=1.0-min(0.5,radius/max(length(view.xyz),0.05));
  float turn=vSeed*6.2832,c=cos(turn),s=sin(turn);
  view.xy+=mat2(c,s,-s,c)*position.xy*radius;
  gl_Position=projectionMatrix*view;
}`;
const fragmentShader=/* glsl */`
varying vec2 vAt;
varying vec4 vLook;
varying float vAge;
varying float vSeed;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}
void main(){
  float r=length(vAt),cover=0.0,glow=0.0;vec3 color=vLook.rgb;
  if(vLook.w<0.5){
    float cloud=0.6*noise(vAt*2.3+vSeed*31.0)+0.4*noise(vAt*5.1-vSeed*17.0);
    cover=(1.0-smoothstep(0.25,1.0,r+0.55*(cloud-0.35)))*(1.0-vAge)*(1.0-vAge)*0.62;
    color*=0.82+0.3*cloud;
  }else if(vLook.w<1.5){
    float along=vAt.x*0.5+0.5,across=1.0-vAt.y*vAt.y;
    glow=across*along*(1.0-vAge*vAge);color=mix(vec3(1.0,0.95,0.82),color,smoothstep(0.0,0.6,vAge+0.4*(1.0-along)));
  }else{
    float th=atan(vAt.y,vAt.x),spikes=0.42+0.3*pow(abs(cos(th*2.5+vSeed*9.0)),6.0)+0.2*pow(abs(cos(th*3.5-vSeed*5.0)),10.0);
    float d=r/spikes;glow=(1.0-smoothstep(0.15,1.0,d))*(1.0-vAge)*(1.0-vAge);
    color=mix(vec3(1.0,0.97,0.88),color,smoothstep(0.1,0.75,d));
  }
  float a=max(cover,glow);if(a<0.004)discard;
  gl_FragColor=vec4(color,1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
  // Premultiplied: dust covers what is behind it, light only adds to it.
  gl_FragColor=vec4(gl_FragColor.rgb*(cover+glow*1.5),cover+glow*0.2);
}`;

export class ImpactField{
  readonly mesh:THREE.Mesh;
  private readonly geometry=new THREE.InstancedBufferGeometry();private readonly material:THREE.ShaderMaterial;
  private readonly at:THREE.InstancedBufferAttribute;private readonly velocity:THREE.InstancedBufferAttribute;
  /** Birth time, lifetime, size, seed. */
  private readonly life:THREE.InstancedBufferAttribute;
  /** Linear colour and kind. */
  private readonly look:THREE.InstancedBufferAttribute;
  private readonly color=new THREE.Color();private next=0;private last=-1;
  constructor(readonly capacity=IMPACT_CAPACITY){
    this.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0]),3));
    this.geometry.setIndex([0,1,2,0,2,3]);
    const attribute=(name:string,size:number,fill=0)=>{
      const a=new THREE.InstancedBufferAttribute(new Float32Array(capacity*size).fill(fill),size).setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name,a);return a;};
    this.at=attribute('aAt',3);this.velocity=attribute('aVelocity',3);this.life=attribute('aLife',4,-1);this.look=attribute('aLook',4);
    this.geometry.instanceCount=capacity;
    this.material=new THREE.ShaderMaterial({name:'impact field',vertexShader,fragmentShader,transparent:true,depthWrite:false,premultipliedAlpha:true,
      side:THREE.DoubleSide,fog:false,uniforms:{uTime:{value:0},uResolution:{value:new THREE.Vector2(1920,1080)}}});
    this.mesh=new THREE.Mesh(this.geometry,this.material);this.mesh.name='impact dust and sparks';
    this.mesh.frustumCulled=false;this.mesh.renderOrder=4;this.mesh.visible=false;
  }
  add(p:ImpactParticle,time:number){
    const i=this.next++%this.capacity,size=Math.min(p.size,p.kind==='puff'?PUFF_MAX:p.kind==='flash'?FLASH_MAX:p.size),c=this.color.setHex(p.color);
    this.at.setXYZ(i,p.at.x,p.at.y,p.at.z);this.velocity.setXYZ(i,p.velocity.x,p.velocity.y,p.velocity.z);
    this.life.setXYZW(i,time,p.life,size,p.seed);this.look.setXYZW(i,c.r,c.g,c.b,KIND[p.kind]);
    for(const a of [this.at,this.velocity,this.life,this.look])a.needsUpdate=true;
    this.last=Math.max(this.last,time+p.life);this.mesh.visible=true;
  }
  /** True while anything is still in the air (the frame needs drawing). */
  update(time:number,width:number,height:number){
    const u=this.material.uniforms;u.uTime.value=time;u.uResolution.value.set(Math.max(1,width),Math.max(1,height));
    return this.mesh.visible=time<=this.last;
  }
  clear(){this.life.array.fill(-1);this.life.needsUpdate=true;this.last=-1;this.mesh.visible=false;}
  dispose(){this.geometry.dispose();this.material.dispose();}
}

/** Even spread without a random generator: the same shot always throws the same dust. */
const spread=(n:number)=>{const x=Math.sin(n*12.9898+4.1414)*43758.5453;return x-Math.floor(x);};
export type SurfaceDust='wood-chips'|'metal-sparks'|'masonry-dust'|'glass-shards';
/** Puffs and sparks a bullet knocks out of each kind of surface (on High; Medium halves them). */
export const SURFACE_BURST:Readonly<Record<SurfaceDust,{puffs:number;puffSize:number;puffLife:number;sparks:number;color:number;spark:number}>>={
  'masonry-dust':{puffs:3,puffSize:.13,puffLife:.46,sparks:0,color:0xcfcabb,spark:0},
  'wood-chips':{puffs:2,puffSize:.085,puffLife:.34,sparks:0,color:0xc2a47c,spark:0},
  'metal-sparks':{puffs:1,puffSize:.05,puffLife:.2,sparks:7,color:0x9aa0a2,spark:0xff9c3a},
  'glass-shards':{puffs:1,puffSize:.07,puffLife:.24,sparks:2,color:0xd9ecec,spark:0xd8f4ff},
};
const share=(count:number,detail:number)=>count?Math.max(1,Math.round(count*detail)):0;

/** A bullet entering or leaving a surface at `p` with outward normal `n`. `detail` 0.5 (Medium) to 1. */
export function surfaceBurst(field:ImpactField,dust:SurfaceDust,p:Vec3,n:Vec3,seed:number,time:number,detail:number){
  const b=SURFACE_BURST[dust];
  for(let i=0;i<share(b.puffs,detail);i++){const k=seed*7+i*3,out=.5+.75*i,wide=.32;
    field.add({kind:'puff',at:{x:p.x+n.x*.02,y:p.y+n.y*.02,z:p.z+n.z*.02},seed:spread(k),size:b.puffSize*(1-.18*i),life:b.puffLife*(.8+.2*spread(k+1)),color:b.color,
      velocity:{x:n.x*out+(spread(k+2)-.5)*wide,y:n.y*out+(spread(k+3)-.3)*wide,z:n.z*out+(spread(k+4)-.5)*wide}},time);}
  for(let i=0;i<share(b.sparks,detail);i++){const k=seed*11+i*5+90,speed=2+3.4*spread(k),wide=1.5;
    field.add({kind:'spark',at:p,seed:spread(k+1),size:.0032,life:.12+.14*spread(k+2),color:b.spark,
      velocity:{x:(n.x+(spread(k+3)-.5)*wide)*speed,y:(n.y+(spread(k+4)-.35)*wide)*speed,z:(n.z+(spread(k+5)-.5)*wide)*speed}},time);}
}
/** A bullet hitting a bot: a flash and sparks thrown back toward the shooter (`back`, unit); a head hit is brighter. */
export function bodyBurst(field:ImpactField,p:Vec3,back:Vec3,head:boolean,seed:number,time:number,detail:number){
  const at={x:p.x+back.x*.03,y:p.y+back.y*.03,z:p.z+back.z*.03},still={x:0,y:0,z:0};
  field.add({kind:'flash',at,velocity:still,seed:spread(seed),size:head?.1:.065,life:head?.085:.06,color:head?0xffc531:0xff9a4a},time);
  for(let i=0;i<share(head?9:5,detail);i++){const k=seed*13+i*7+40,speed=1.6+2.6*spread(k),wide=2.1;
    field.add({kind:'spark',at,seed:spread(k+1),size:.003,life:.12+.13*spread(k+2),color:head?0xffc531:0xff8a3a,
      velocity:{x:(back.x+(spread(k+3)-.5)*wide)*speed,y:(back.y+(spread(k+4)-.3)*wide)*speed,z:(back.z+(spread(k+5)-.5)*wide)*speed}},time);}
}
/** A bot's gun firing: a star at the muzzle, small enough to leave the bot's head clear. `quiet` for a suppressed gun. */
export function muzzleBurst(field:ImpactField,muzzle:Vec3,quiet:boolean,seed:number,time:number){
  field.add({kind:'flash',at:muzzle,velocity:{x:0,y:0,z:0},seed:spread(seed),size:quiet?.045:FLASH_MAX,life:quiet?.035:.05,color:0xff9430},time);
}

import * as THREE from 'three';
import type {Vec3} from '../types';

/**
 * 12.53 VALORANT-style bullet tracers. Every bullet draws a short glowing
 * streak with a white-hot core and a warm edge that travels from the muzzle to
 * the impact and then collapses into it. Enemy tracers are longer, wider and
 * warmer, so you can read where fire comes from. All tracers share one
 * instanced draw call; width never drops below ~1.3 px, so distant tracers
 * stay visible without aliasing (enemy tracers keep at least ~2.2 px).
 *
 * Visual only: hit registration stays hitscan and is decided before any of
 * this is drawn.
 */
export type TracerKind='player'|'enemy';
export const TRACER_STYLE={
  // streak: share of the path drawn at once, clamped to [min, max] metres.
  // A player's own tracer flies away from the camera, so it reads as a line from
  // the gun to the crosshair only while its tail is near the muzzle: long streaks.
  player:{speed:520,streak:{share:.7,min:6,max:24},width:.009,core:0xfff4d6,edge:0xffb347,intensity:2},
  enemy:{speed:380,streak:{share:.6,min:6,max:22},width:.016,core:0xfff0c8,edge:0xff8a2a,intensity:2.6},
} as const;
/** Streak length (m) for a path of `length` metres. */
export function tracerStreak(kind:TracerKind,length:number){const s=TRACER_STYLE[kind].streak;return Math.min(s.max,Math.max(s.min,length*s.share));}
/** Player tracers start this far in front of the camera along the muzzle's screen ray (m). */
export const PLAYER_TRACER_START=1.1;

const vertexShader=/* glsl */`
attribute vec3 aStart;
attribute vec3 aEnd;
attribute float aBirth;
attribute float aKind;
uniform float uTime;
uniform vec2 uResolution;
varying float vAcross;
varying float vAlong;
varying float vEnergy;
varying float vKind;
void main() {
	float speed = mix( ${TRACER_STYLE.player.speed.toFixed(1)}, ${TRACER_STYLE.enemy.speed.toFixed(1)}, aKind );
	float width = mix( ${TRACER_STYLE.player.width.toFixed(4)}, ${TRACER_STYLE.enemy.width.toFixed(4)}, aKind );
	vec3 path = aEnd - aStart;
	float len = length( path );
	float streak = aKind > 0.5
		? clamp( len * ${TRACER_STYLE.enemy.streak.share.toFixed(3)}, ${TRACER_STYLE.enemy.streak.min.toFixed(2)}, ${TRACER_STYLE.enemy.streak.max.toFixed(2)} )
		: clamp( len * ${TRACER_STYLE.player.streak.share.toFixed(3)}, ${TRACER_STYLE.player.streak.min.toFixed(2)}, ${TRACER_STYLE.player.streak.max.toFixed(2)} );
	vec3 dir = path / max( len, 1e-4 );
	float travel = ( uTime - aBirth ) * speed;
	float head = clamp( travel, 0.0, len );
	float tail = clamp( travel - streak, 0.0, len );
	vKind = aKind;
	if ( aBirth < 0.0 || uTime < aBirth || head - tail < 1e-3 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); vEnergy = 0.0; return; }
	vec3 world = aStart + dir * mix( tail, head, position.x );
	vec4 view = modelViewMatrix * vec4( world, 1.0 );
	vec3 viewDir = normalize( ( modelViewMatrix * vec4( dir, 0.0 ) ).xyz );
	vec3 side = cross( viewDir, normalize( view.xyz ) );
	float sideLength = length( side );
	side = sideLength > 1e-4 ? side / sideLength : vec3( 1.0, 0.0, 0.0 );
	// Keep at least ~1.3 px; widening conserves energy so far tracers do not bloom.
	float pixel = 2.0 * max( -view.z, 0.05 ) / ( projectionMatrix[ 1 ][ 1 ] * uResolution.y );
	// Enemy tracers carry information (where fire comes from): wider floor and brightness floor.
	float drawn = max( width, mix( 1.3, 2.2, aKind ) * pixel );
	view.xyz += side * position.y * drawn * 0.5;
	vAcross = position.y;
	vAlong = position.x;
	// Short trails (just fired, or collapsing into the impact) fade in and out.
	vEnergy = max( sqrt( width / drawn ), 0.65 * aKind ) * clamp( ( head - tail ) / streak * 2.0, 0.0, 1.0 );
	gl_Position = projectionMatrix * view;
}`;

const c=(hex:number)=>new THREE.Color(hex);
const fragmentShader=/* glsl */`
uniform vec3 uCorePlayer;
uniform vec3 uCoreEnemy;
uniform vec3 uEdgePlayer;
uniform vec3 uEdgeEnemy;
uniform vec2 uIntensity;
varying float vAcross;
varying float vAlong;
varying float vEnergy;
varying float vKind;
void main() {
	float k = step( 0.5, vKind );
	float across = 1.0 - vAcross * vAcross;
	float core = pow( across, 6.0 );
	float glow = pow( across, 1.5 );
	// Brightest at the head, fading toward the tail.
	float along = pow( vAlong, 1.4 );
	vec3 color = mix( mix( uEdgePlayer, uEdgeEnemy, k ), mix( uCorePlayer, uCoreEnemy, k ), core ) * ( core * 1.2 + glow * 0.5 );
	float energy = vEnergy * along * mix( uIntensity.x, uIntensity.y, k );
	gl_FragColor = vec4( color * energy, 1.0 );
}`;

export class TracerField {
  readonly mesh:THREE.Mesh;
  private readonly geometry=new THREE.InstancedBufferGeometry();
  private readonly start:THREE.InstancedBufferAttribute;private readonly end:THREE.InstancedBufferAttribute;
  private readonly birth:THREE.InstancedBufferAttribute;private readonly kind:THREE.InstancedBufferAttribute;
  private readonly material:THREE.ShaderMaterial;
  private next=0;private lastBirth=-1;
  constructor(readonly capacity=48){
    // Unit ribbon: x 0 → 1 along the streak (tail → head), y −1 → 1 across it.
    this.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array([0,-1,0, 1,-1,0, 1,1,0, 0,1,0]),3));
    this.geometry.setIndex([0,1,2,0,2,3]);
    const attribute=(size:number,fill=0)=>new THREE.InstancedBufferAttribute(new Float32Array(capacity*size).fill(fill),size).setUsage(THREE.DynamicDrawUsage);
    this.start=attribute(3);this.end=attribute(3);this.birth=attribute(1,-1);this.kind=attribute(1);
    this.geometry.setAttribute('aStart',this.start);this.geometry.setAttribute('aEnd',this.end);this.geometry.setAttribute('aBirth',this.birth);this.geometry.setAttribute('aKind',this.kind);
    this.geometry.instanceCount=capacity;
    this.material=new THREE.ShaderMaterial({vertexShader,fragmentShader,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,fog:false,
      uniforms:{uTime:{value:0},uResolution:{value:new THREE.Vector2(1920,1080)},
        uCorePlayer:{value:c(TRACER_STYLE.player.core)},uCoreEnemy:{value:c(TRACER_STYLE.enemy.core)},
        uEdgePlayer:{value:c(TRACER_STYLE.player.edge)},uEdgeEnemy:{value:c(TRACER_STYLE.enemy.edge)},
        uIntensity:{value:new THREE.Vector2(TRACER_STYLE.player.intensity,TRACER_STYLE.enemy.intensity)}}});
    this.mesh=new THREE.Mesh(this.geometry,this.material);this.mesh.frustumCulled=false;this.mesh.renderOrder=5;this.mesh.visible=false;this.mesh.name='bullet tracers';
  }
  /** Seconds a tracer of this kind is on screen for a path of `length` metres. */
  static lifetime(kind:TracerKind,length:number){return (length+tracerStreak(kind,length))/TRACER_STYLE[kind].speed;}
  fire(origin:Vec3,impact:Vec3,time:number,kind:TracerKind){
    const i=this.next++%this.capacity;
    this.start.setXYZ(i,origin.x,origin.y,origin.z);this.end.setXYZ(i,impact.x,impact.y,impact.z);
    this.birth.setX(i,time);this.kind.setX(i,kind==='enemy'?1:0);
    for(const a of [this.start,this.end,this.birth,this.kind])a.needsUpdate=true;
    const length=Math.hypot(impact.x-origin.x,impact.y-origin.y,impact.z-origin.z);
    this.lastBirth=Math.max(this.lastBirth,time+TracerField.lifetime(kind,length));this.mesh.visible=true;
  }
  /** Returns true while any tracer is still drawing (the frame needs redrawing). */
  update(time:number,width:number,height:number){
    this.material.uniforms.uTime.value=time;this.material.uniforms.uResolution.value.set(Math.max(1,width),Math.max(1,height));
    const live=time<=this.lastBirth;this.mesh.visible=live;return live;
  }
  clear(){this.birth.array.fill(-1);this.birth.needsUpdate=true;this.lastBirth=-1;this.mesh.visible=false;}
  dispose(){this.geometry.dispose();this.material.dispose();}
}

const ndc=new THREE.Vector3(),direction=new THREE.Vector3();
/** World point on the main camera's ray through the viewmodel muzzle's screen position. */
export function muzzleTracerOrigin(muzzle:THREE.Object3D,weaponCamera:THREE.Camera,camera:THREE.Camera,distance=PLAYER_TRACER_START,out=new THREE.Vector3()){
  muzzle.getWorldPosition(ndc);ndc.project(weaponCamera);
  if(!Number.isFinite(ndc.x)||!Number.isFinite(ndc.y)||Math.abs(ndc.x)>1.5||Math.abs(ndc.y)>1.5)ndc.set(.35,-.3,0);
  direction.set(ndc.x,ndc.y,.5).unproject(camera);camera.getWorldPosition(out);
  direction.sub(out).normalize();return out.addScaledVector(direction,distance);
}

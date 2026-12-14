import * as T from 'three';

/**
 * 13.11: worn edges on gun parts. Real guns lose their finish first where edges and corners
 * rub against holsters, hands and gear: bluing goes to bright steel, anodizing to grey aluminium,
 * wood to the lighter wood beneath. Each part's geometry carries, per vertex, its distance to the
 * six faces of its own bounding box (`wearLo` from the low faces, `wearHi` to the high faces).
 * Those distances are unchanged by moving or merging the part, interpolate exactly across flat
 * faces, and let the shader find how close a point is to an edge of the part. A noise breaks the
 * band into chips and rubs, so it does not read as an outline.
 */
export interface EdgeWear {
  /** 0..1, how far the finish has worn through on edges. */
  readonly amount:number;
  /** What shows through (sRGB hex), with its roughness and metalness. */
  readonly color:number;
  readonly roughness:number;
  readonly metalness:number;
  /** Width of the worn band in metres (default 1.6 mm). */
  readonly width?:number;
}
/** box: any part; axis/axisZ: a round part along its local Y or Z (only its ends wear); none: no wear. */
export type WearFrame='box'|'axis'|'axisZ'|'none';

const FAR=1;
/** Writes wearLo/wearHi on renderer-owned geometry; positions, normals and indices are unchanged. */
export function writeWearFrame(geometry:T.BufferGeometry,frame:WearFrame='box'):T.BufferGeometry {
  const position=geometry.getAttribute('position');if(!position)return geometry;
  const count=position.count,lo=new Float32Array(count*3),hi=new Float32Array(count*3);
  if(frame!=='none'){
    geometry.computeBoundingBox();const box=geometry.boundingBox!,min=box.min.toArray(),max=box.max.toArray();
    for(let i=0;i<count;i++)for(let a=0;a<3;a++){
      const p=position.getComponent(i,a),radial=frame==='axis'&&a!==1||frame==='axisZ'&&a!==2;
      lo[i*3+a]=radial?FAR:p-min[a];hi[i*3+a]=radial?FAR:max[a]-p;
    }
  }
  geometry.setAttribute('wearLo',new T.Float32BufferAttribute(lo,3));
  geometry.setAttribute('wearHi',new T.Float32BufferAttribute(hi,3));
  return geometry;
}
/** The frame that suits a three.js primitive: round parts wear at their ends, curved tubes not at all. */
export function wearFrameFor(geometry:T.BufferGeometry):WearFrame {
  const authored=geometry.userData.wearFrame as WearFrame|undefined;if(authored)return authored;
  if(geometry.type==='CylinderGeometry')return 'axis';
  if(geometry.type==='SphereGeometry'||geometry.type==='TorusGeometry'||geometry.type==='TubeGeometry')return 'none';
  return 'box';
}

const linear=(hex:number)=>new T.Color(hex);
const glsl=(n:number)=>n.toFixed(5);
const vertexHead=`attribute vec3 wearLo;
attribute vec3 wearHi;
varying vec3 vWearLo;
varying vec3 vWearHi;
`;
const fragmentHead=`varying vec3 vWearLo;
varying vec3 vWearHi;
float wearHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float wearNoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(wearHash(i),wearHash(i+vec3(1,0,0)),f.x),mix(wearHash(i+vec3(0,1,0)),wearHash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(wearHash(i+vec3(0,0,1)),wearHash(i+vec3(1,0,1)),f.x),mix(wearHash(i+vec3(0,1,1)),wearHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
/** Patches a standard or physical material so worn edges show through its finish. */
export function applyEdgeWear(material:T.MeshStandardMaterial,wear:EdgeWear){
  const c=linear(wear.color),width=wear.width??.0016;
  const body=`{
  vec3 wd=min(vWearLo,vWearHi);float we=1.;
  if(wd.x>1e-5)we=min(we,wd.x);if(wd.y>1e-5)we=min(we,wd.y);if(wd.z>1e-5)we=min(we,wd.z);
  float band=1.-smoothstep(0.,${glsl(width)},we);
  float chips=wearNoise(vWearLo*720.)*.62+wearNoise(vWearLo*2400.)*.38;
  float rub=smoothstep(.2,.62,band*1.35-(1.-chips)*.85);
  float scuff=smoothstep(.86,.97,wearNoise(vWearLo*vec3(90.,90.,1800.)+vWearHi*vec3(1600.,1600.,40.)))*.22;
  float wk=clamp(rub+scuff*step(1e-5,max(max(wd.x,wd.y),wd.z)),0.,1.)*${glsl(wear.amount)};
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(${glsl(c.r)},${glsl(c.g)},${glsl(c.b)}),wk);
  roughnessFactor=mix(roughnessFactor,${glsl(wear.roughness)},wk);
  metalnessFactor=mix(metalnessFactor,${glsl(wear.metalness)},wk);
}
`;
  material.userData.edgeWear={...wear,width};
  material.onBeforeCompile=shader=>{
    shader.vertexShader=vertexHead+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvWearLo=wearLo;vWearHi=wearHi;');
    shader.fragmentShader=fragmentHead+shader.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+body);
  };
  const key=`edge-wear:${JSON.stringify(material.userData.edgeWear)}`;
  material.customProgramCacheKey=()=>key;
  return material;
}

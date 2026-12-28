import type {Bone,MeshStandardMaterial} from 'three';
import {DEATH_VISUAL_SECONDS} from '../deathPose';

/**
 * 13.52 how a dead bot leaves (visual only): it lies where it fell and breaks up along a thin glowing edge, instead of
 * sinking through the floor. All bots share their materials, so each body's own share travels in the bone texture it
 * already uploads: one spare bone, moved by nothing, whose first number says how much of the body is gone.
 */
export const FADE_FROM=.72;
/** Share of the body gone `age` seconds after the kill: 0 until it lies still, 1 when it is no longer drawn. */
export const bodyFade=(age:number)=>{const t=Math.min(1,Math.max(0,(age-FADE_FROM)/(DEATH_VISUAL_SECONDS-.03-FADE_FROM)));return t*t*(3-2*t);};
export function writeBodyFade(bone:Bone,share:number){bone.matrixWorld.elements[0]=share;}

const FRAGMENT=`
float bodyBurn=0.0;
if(vBodyFade>0.0){
  vec3 bodyCell=vBodyRest*58.0,bodyAt=floor(bodyCell),bodyF=fract(bodyCell);bodyF=bodyF*bodyF*(3.0-2.0*bodyF);
  float bodyGrain=mix(mix(mix(bodyHash(bodyAt),bodyHash(bodyAt+vec3(1,0,0)),bodyF.x),mix(bodyHash(bodyAt+vec3(0,1,0)),bodyHash(bodyAt+vec3(1,1,0)),bodyF.x),bodyF.y),
    mix(mix(bodyHash(bodyAt+vec3(0,0,1)),bodyHash(bodyAt+vec3(1,0,1)),bodyF.x),mix(bodyHash(bodyAt+vec3(0,1,1)),bodyHash(bodyAt+vec3(1,1,1)),bodyF.x),bodyF.y),bodyF.z);
  float bodyLeft=0.08+0.84*bodyGrain-vBodyFade*1.02;if(bodyLeft<0.0)discard;
  bodyBurn=(1.0-smoothstep(0.0,0.07,bodyLeft))*smoothstep(0.0,0.06,vBodyFade);
}`;
export const BODY_FADE_GLSL={fragment:FRAGMENT} as const;

/** Chains after the material's other patches. `bone` is the spare bone's index; part meshes sharing the material never fade. */
export function useBodyFade(material:MeshStandardMaterial,bone:number){
  if(material.userData.bodyFade)return material;
  const previous=material.onBeforeCompile,previousKey=material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey=()=>`${previousKey()}+body-fade-1`;
  material.onBeforeCompile=(shader,renderer)=>{
    previous.call(material,shader,renderer);
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying float vBodyFade;\nvarying vec3 vBodyRest;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
vBodyRest=position;vBodyFade=0.0;
#ifdef USE_SKINNING
  vBodyFade=getBoneMatrix(float(${bone}))[0][0];
#endif`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
varying float vBodyFade;
varying vec3 vBodyRest;
float bodyHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}`)
      .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>${FRAGMENT}`)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.0,0.42,0.1)*bodyBurn*1.6;');
  };
  material.userData.bodyFade=true;
  return material;
}

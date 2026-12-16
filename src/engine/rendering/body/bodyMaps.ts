import * as THREE from 'three';
import type {BodyTextureFiles} from './bodyAsset';

/**
 * 13.12 baked maps on the sculpted body in the browser. Each level draws its colour, relief (tangent-space
 * normal map) and occlusion/roughness/metalness from its own atlas instead of the vertex colours; a level
 * whose maps failed to load, or that the preset never draws, keeps the vertex colours. Visual only: hits,
 * replays and the simulation never read any of it.
 */
export interface BodyLevelMaps {albedo:THREE.Texture;normal:THREE.Texture;orm:THREE.Texture;}
export type BodyAppearanceKey=keyof BodyTextureFiles['albedo'];

const loadTexture=(url:string,colorSpace:THREE.ColorSpace,anisotropy:number)=>new Promise<THREE.Texture>((resolve,reject)=>{
  new THREE.TextureLoader().load(url,texture=>{
    // Atlas coordinates run down the image (v = 0 on the first row), so the image is not flipped.
    texture.flipY=false;texture.colorSpace=colorSpace;texture.anisotropy=anisotropy;
    texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;texture.generateMipmaps=true;
    texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
    resolve(texture);
  },undefined,reject);
});

/**
 * VWE 5.2: each PNG map has a lossless WebP copy beside it (tools/body-textures/webp_body_maps.py): the same
 * pixels in about 28% fewer bytes. The copy is loaded first and the PNG only if the copy fails.
 */
export const bodyMapWebp=(name:string)=>name.endsWith('.png')?`${name.slice(0,-4)}.webp`:null;

/**
 * Loads the maps of one level (files next to the asset, versioned by its source hash so a rebake is
 * never served from an old cache); null if any of them fails.
 */
export async function loadBodyLevelMaps(files:BodyTextureFiles,appearance:BodyAppearanceKey,base:string,version:string,anisotropy=4):Promise<BodyLevelMaps|null>{
  const url=(name:string)=>`${base}${name}?v=${encodeURIComponent(version)}`;
  const map=(name:string,colorSpace:THREE.ColorSpace)=>{const webp=bodyMapWebp(name),png=()=>loadTexture(url(name),colorSpace,anisotropy);
    return webp?loadTexture(url(webp),colorSpace,anisotropy).catch(png):png();};
  try{
    const [albedo,normal,orm]=await Promise.all([map(files.albedo[appearance],THREE.SRGBColorSpace),
      map(files.normal,THREE.NoColorSpace),map(files.orm,THREE.NoColorSpace)]);
    return {albedo,normal,orm};
  }catch{return null;}
}

const VERTEX_DECLARATIONS=`
attribute vec2 bodyUv;
attribute vec4 bodyTangent;
varying vec2 vBodyUv;
varying vec3 vBodyTangent;
varying float vBodyHand;`;
/** After the normal is skinned: the tangent turns with it (the dual quaternion of bodySkinning.ts), then to view space. */
const VERTEX_TANGENT=`
vec3 bodyObjectTangent=bodyTangent.xyz;
#ifdef USE_SKINNING
  bodyObjectTangent=(bindMatrixInverse*vec4(bodyDqRotate(bodyNormalReal,(bindMatrix*vec4(bodyObjectTangent,0.0)).xyz),0.0)).xyz;
#endif
vBodyTangent=(modelViewMatrix*vec4(bodyObjectTangent,0.0)).xyz;
vBodyHand=bodyTangent.w;
vBodyUv=bodyUv;`;
const FRAGMENT_DECLARATIONS=`
uniform sampler2D bodyAlbedoMap;
uniform sampler2D bodyNormalMap;
uniform sampler2D bodyOrmMap;
varying vec2 vBodyUv;
varying vec3 vBodyTangent;
varying float vBodyHand;`;
/** Replaces the vertex colour: the baked colour, a little darkened in the creases. */
const FRAGMENT_COLOR=`
vec3 bodyOrm=texture2D(bodyOrmMap,vBodyUv).rgb;
diffuseColor.rgb*=texture2D(bodyAlbedoMap,vBodyUv).rgb*mix(1.0,bodyOrm.r,0.35);`;
/**
 * The baked relief, in the frame the bake used (bitangent = cross(normal, tangent) times the handedness),
 * laid over the normal after the material's own fine tiled cloth map (which rebuilds the normal from the
 * unperturbed one, so it must come first).
 */
const FRAGMENT_NORMAL=`
{
  vec3 bodyT=vBodyTangent-normal*dot(normal,vBodyTangent);
  float bodyTLength=length(bodyT);
  if(bodyTLength>1e-6){
    bodyT/=bodyTLength;
    vec3 bodyB=cross(normal,bodyT)*vBodyHand;
    vec3 bodyRelief=texture2D(bodyNormalMap,vBodyUv).xyz*2.0-1.0;
    normal=normalize(mat3(bodyT,bodyB,normal)*bodyRelief);
  }
}`;
const FRAGMENT_OCCLUSION=`
reflectedLight.indirectDiffuse*=bodyOrm.r;
reflectedLight.indirectSpecular*=bodyOrm.r;`;

/** The shader edits (exported for the shader check in the tests). */
export const BODY_MAPS_GLSL={vertexDeclarations:VERTEX_DECLARATIONS,vertexTangent:VERTEX_TANGENT,fragmentDeclarations:FRAGMENT_DECLARATIONS,
  color:FRAGMENT_COLOR,normal:FRAGMENT_NORMAL,occlusion:FRAGMENT_OCCLUSION} as const;

export function patchBodyMaps(shader:{vertexShader:string;fragmentShader:string}){
  for(const chunk of ['#include <common>','#include <defaultnormal_vertex>'])if(!shader.vertexShader.includes(chunk))throw Error(`Missing shader chunk ${chunk}`);
  for(const chunk of ['#include <common>','#include <color_fragment>','#include <roughnessmap_fragment>','#include <metalnessmap_fragment>',
    '#include <normal_fragment_maps>','#include <aomap_fragment>'])if(!shader.fragmentShader.includes(chunk))throw Error(`Missing shader chunk ${chunk}`);
  shader.vertexShader=shader.vertexShader
    .replace('#include <common>',`#include <common>${VERTEX_DECLARATIONS}`)
    .replace('#include <defaultnormal_vertex>',`#include <defaultnormal_vertex>${VERTEX_TANGENT}`);
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>',`#include <common>${FRAGMENT_DECLARATIONS}`)
    .replace('#include <color_fragment>',FRAGMENT_COLOR)
    // Same response to the tiled fabric maps as the vertex finishes (CharacterMaterial useCharacterFinishes).
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(bodyOrm.g*(0.80+0.32*roughnessFactor),0.04,1.0);')
    .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=bodyOrm.b;')
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>${FRAGMENT_NORMAL}`)
    .replace('#include <aomap_fragment>',`#include <aomap_fragment>${FRAGMENT_OCCLUSION}`);
  return shader;
}

/**
 * A body-only copy of a character material that draws one level's maps. Apply it before
 * useEnemyRim and useDualQuaternionSkinning (the tangent turns with the skinned normal).
 */
export function bodyMapsMaterial(source:THREE.MeshStandardMaterial,maps:BodyLevelMaps,level:number){
  const material=source.clone();material.userData={};
  material.customProgramCacheKey=()=>'valoprac-body-maps-1';material.name=`${source.name||'character'} body level ${level}`;
  material.onBeforeCompile=shader=>{
    shader.uniforms.bodyAlbedoMap={value:maps.albedo};shader.uniforms.bodyNormalMap={value:maps.normal};shader.uniforms.bodyOrmMap={value:maps.orm};
    patchBodyMaps(shader);
  };
  return material;
}

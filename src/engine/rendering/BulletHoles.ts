import {InstancedBufferAttribute,DynamicDrawUsage,MeshBasicMaterial,PlaneGeometry} from 'three';
import type {SurfaceDust} from './ImpactField';

/**
 * 13.52 bullet holes. Until now a mark was a flat eight-sided dot of one colour. The same instanced quad now draws a hole
 * with the damage its material shows: a chipped crater in masonry, a dented bright rim in metal, splinters along the
 * grain in wood, cracks in glass. The dark middle keeps the size of the old dot, so a spray reads as before.
 */
export const HOLE_KIND:Readonly<Record<SurfaceDust,number>>={'masonry-dust':0,'metal-sparks':1,'wood-chips':2,'glass-shards':3};
/** Half the side of the quad (m); the hole itself is HOLE_CORE of that. */
export const HOLE_HALF=.07,HOLE_CORE=.34;

export function bulletHoleGeometry(capacity:number){
  const geometry=new PlaneGeometry(HOLE_HALF*2,HOLE_HALF*2),look=new InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(DynamicDrawUsage);
  geometry.setAttribute('aHole',look);return {geometry,look};
}
const FUNCTIONS=/* glsl */`
varying vec2 vHoleAt;
varying vec2 vHole;
float holeHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float holeNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(holeHash(i),holeHash(i+vec2(1.0,0.0)),f.x),mix(holeHash(i+vec2(0.0,1.0)),holeHash(i+vec2(1.0,1.0)),f.x),f.y);}
/** Thin cracks running out from the hole: count, how far they reach. */
float holeCracks(float th,float r,float count,float reach){
  float k=th/6.2832*count+vHole.y*7.0,i=floor(k),off=abs(fract(k)-0.5-0.3*(holeHash(vec2(i,vHole.y*9.0))-0.5));
  float wide=(0.035+0.02*holeHash(vec2(i,3.0)))/max(r,0.05)*count/6.2832,end=reach*(0.45+0.55*holeHash(vec2(i,vHole.y*5.0)));
  return (1.0-smoothstep(wide*0.4,wide,off))*(1.0-smoothstep(end*0.7,end,r));}
vec4 bulletHole(vec3 dark){
  float kind=vHole.x,r=length(vHoleAt),th=atan(vHoleAt.y,vHoleAt.x),core=${HOLE_CORE.toFixed(2)};
  float rag=holeNoise(vec2(cos(th),sin(th))*2.6+vHole.y*23.0),fine=holeNoise(vHoleAt*9.0+vHole.y*41.0);
  if(kind>1.5&&kind<2.5)r=length(vHoleAt*vec2(1.25,0.8));
  float edge=core*(0.86+0.28*rag),hole=1.0-smoothstep(edge-0.07,edge+0.02,r);
  vec3 rim;float rimEnd,rimAlpha,stain;
  if(kind<0.5){rim=dark*2.6+0.12;rimEnd=core*(1.25+1.15*rag);rimAlpha=0.85;stain=0.2;}
  else if(kind<1.5){rim=vec3(0.62,0.65,0.66);rimEnd=core*1.42;rimAlpha=0.9;stain=0.42;}
  else if(kind<2.5){rim=vec3(0.52,0.37,0.2);rimEnd=core*(1.2+1.3*rag*rag);rimAlpha=0.9;stain=0.12;}
  else{rim=vec3(0.86,0.93,0.94);rimEnd=core*(1.1+0.5*rag);rimAlpha=0.6;stain=0.0;}
  float ring=(1.0-smoothstep(rimEnd-0.08,rimEnd,r))*(1.0-hole);
  // The crater is lit from above: its lower lip catches the light, the upper one is in shade.
  float lip=clamp(-vHoleAt.y/max(r,0.01),-1.0,1.0);
  rim*=(0.8+0.28*lip)*(0.8+0.4*fine);
  float smudge=stain*(1.0-smoothstep(core,1.0,r))*(0.5+0.5*fine);
  float crack=kind>2.5?holeCracks(th,r,9.0,0.98)*0.8:kind<0.5?holeCracks(th,r,5.0,0.9)*0.7:0.0;
  vec3 color=mix(dark*0.45,rim,ring*rimAlpha);float alpha=max(smudge,ring*rimAlpha);
  vec3 line=kind>2.5?vec3(0.9,0.96,0.97):dark*0.6;
  color=mix(color,line,crack*(1.0-hole)*(1.0-ring*0.5));alpha=max(alpha,crack);
  color=mix(color,dark*0.32,hole);alpha=max(alpha,hole);
  return vec4(color,alpha*(1.0-smoothstep(0.92,1.0,length(vHoleAt))));
}`;
export function bulletHoleMaterial(options:ConstructorParameters<typeof MeshBasicMaterial>[0]){
  const material=new MeshBasicMaterial({...options,transparent:true});material.name='bullet holes';
  material.customProgramCacheKey=()=>'valoprac-bullet-hole-1';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nattribute vec2 aHole;\nvarying vec2 vHoleAt;\nvarying vec2 vHole;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>\nvHoleAt=position.xy/${HOLE_HALF.toFixed(3)};\nvHole=aHole;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>\n${FUNCTIONS}`)
      .replace('#include <color_fragment>','#include <color_fragment>\n{vec4 h=bulletHole(diffuseColor.rgb);if(h.a<0.01)discard;diffuseColor=h;}');
  };
  return material;
}

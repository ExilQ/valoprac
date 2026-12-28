import type {MeshStandardMaterial} from 'three';

/**
 * 13.52 the training bot's visor (visual only). The bot shares the field agent's head, and a grey human face with
 * painted eyes looked uncanny up close. A dark glossy band now runs round the front of the head with one lit line at eye
 * height, where the bright eyes were, so the head is as easy to find as before. It is drawn from the body's rest pose, so
 * it needs no new texture and fits any sculpt of the same head. Head material only, after useBodyFade (vBodyRest); part meshes sharing it are
 * not skinned and stay as they were.
 */
export const VISOR={eye:1.687,top:1.716,bottom:1.654,front:.018,line:.0032} as const;
const f=(n:number)=>n.toFixed(4);
const FRAGMENT=`
float visorSide=smoothstep(${f(VISOR.front)},${f(VISOR.front+.006)},vBodyRest.z)*vVisorOn;
// The lower edge dips toward the cheeks.
float visorLow=${f(VISOR.bottom)}+0.013*(1.0-smoothstep(0.0,0.045,abs(vBodyRest.x)));
float visorPixel=max(fwidth(vBodyRest.y),0.0006);
float visorBand=smoothstep(visorLow-visorPixel,visorLow+visorPixel,vBodyRest.y)*(1.0-smoothstep(${f(VISOR.top)}-visorPixel,${f(VISOR.top)}+visorPixel,vBodyRest.y))*visorSide;
float visorLine=1.0-smoothstep(${f(VISOR.line)}-visorPixel*0.5,${f(VISOR.line)}+visorPixel,abs(vBodyRest.y-${f(VISOR.eye)}));
visorLine*=visorBand*smoothstep(${f(VISOR.front+.02)},${f(VISOR.front+.03)},vBodyRest.z);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.012,0.014,0.018),visorBand);
roughnessFactor=mix(roughnessFactor,0.24,visorBand);metalnessFactor=mix(metalnessFactor,0.0,visorBand);
// Seen from behind its edge the band still faces the viewer a little, or the enemy outline would fill it.
vec3 visorView=normalize(vViewPosition),visorNormal=normalize(vVisorNormal);
visorNormal=normalize(visorNormal+visorView*max(0.0,0.45-dot(visorNormal,visorView)));
normal=normalize(mix(normal,visorNormal,visorBand));
totalEmissiveRadiance+=vec3(1.0,0.86,0.5)*visorLine*1.5;`;
export function useBotVisor(material:MeshStandardMaterial){
  if(material.userData.botVisor)return material;
  const previous=material.onBeforeCompile,previousKey=material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey=()=>`${previousKey()}+bot-visor-1`;
  material.onBeforeCompile=(shader,renderer)=>{
    previous.call(material,shader,renderer);
    // One smooth curve round the head, so the sockets and the nose under it do not show in its reflections.
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vVisorNormal;\nvarying float vVisorOn;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
vVisorNormal=normalize(vec3(position.x,(position.y-${f(VISOR.eye)})*0.6,position.z+0.03));
vVisorOn=0.0;
#ifdef USE_SKINNING
  vVisorOn=1.0;vVisorNormal=bodyDqRotate(bodyNormalReal,vVisorNormal);
#endif
vVisorNormal=normalMatrix*vVisorNormal;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying vec3 vVisorNormal;\nvarying float vVisorOn;')
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>${FRAGMENT}`);
  };
  material.userData.botVisor=true;
  return material;
}

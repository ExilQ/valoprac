import type {Material,Matrix4} from 'three';

/**
 * 13.11 dual quaternion skinning for the sculpted body (visual only). Plain blend skinning averages
 * the bone matrices, so a bent elbow, knee or shoulder thins out and the two sides of the joint sink
 * into each other. Blending each bone's rotation and translation as a unit dual quaternion keeps the
 * joint's volume: the surface turns around the joint instead of folding through it. Every bone carries
 * the target's one uniform body scale, which is taken out first and blended on its own.
 *
 * The shader patch and the CPU version below compute the same thing; the tests use the CPU one.
 */

const GLSL_FUNCTIONS=`
#ifdef USE_SKINNING
vec4 bodyDqRotation(mat3 m){
  float tr=m[0][0]+m[1][1]+m[2][2];
  if(tr>0.0){float s=sqrt(tr+1.0)*2.0;return vec4((m[1][2]-m[2][1])/s,(m[2][0]-m[0][2])/s,(m[0][1]-m[1][0])/s,0.25*s);}
  if(m[0][0]>m[1][1]&&m[0][0]>m[2][2]){float s=sqrt(1.0+m[0][0]-m[1][1]-m[2][2])*2.0;
    return vec4(0.25*s,(m[1][0]+m[0][1])/s,(m[2][0]+m[0][2])/s,(m[1][2]-m[2][1])/s);}
  if(m[1][1]>m[2][2]){float s=sqrt(1.0+m[1][1]-m[0][0]-m[2][2])*2.0;
    return vec4((m[1][0]+m[0][1])/s,0.25*s,(m[2][1]+m[1][2])/s,(m[2][0]-m[0][2])/s);}
  float s=sqrt(1.0+m[2][2]-m[0][0]-m[1][1])*2.0;
  return vec4((m[2][0]+m[0][2])/s,(m[2][1]+m[1][2])/s,0.25*s,(m[0][1]-m[1][0])/s);
}
vec4 bodyDqPivot(mat4 m){return bodyDqRotation(mat3(m)/length(m[0].xyz));}
void bodyDqAdd(mat4 m,float w,vec4 pivot,inout vec4 sumReal,inout vec4 sumDual,inout float sumScale){
  float s=length(m[0].xyz);vec4 r=bodyDqRotation(mat3(m)/s);if(dot(r,pivot)<0.0)r=-r;
  vec3 t=m[3].xyz;vec4 d=0.5*vec4(r.w*t+cross(t,r.xyz),-dot(t,r.xyz));
  sumReal+=w*r;sumDual+=w*d;sumScale+=w*s;
}
void bodyDqBlend(mat4 a,mat4 b,mat4 c,mat4 d,vec4 w,out vec4 blendReal,out vec4 blendDual,out float blendScale){
  blendReal=vec4(0.0);blendDual=vec4(0.0);blendScale=0.0;vec4 pivot=bodyDqPivot(a);
  bodyDqAdd(a,w.x,pivot,blendReal,blendDual,blendScale);bodyDqAdd(b,w.y,pivot,blendReal,blendDual,blendScale);
  bodyDqAdd(c,w.z,pivot,blendReal,blendDual,blendScale);bodyDqAdd(d,w.w,pivot,blendReal,blendDual,blendScale);
  float n=length(blendReal);blendReal/=n;blendDual/=n;
}
vec3 bodyDqRotate(vec4 q,vec3 v){return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec3 bodyDqTranslation(vec4 qr,vec4 qd){return 2.0*(qr.w*qd.xyz-qd.w*qr.xyz+cross(qr.xyz,qd.xyz));}
#endif
`;
const GLSL_NORMAL=`
#ifdef USE_SKINNING
  vec4 bodyNormalReal;vec4 bodyNormalDual;float bodyNormalScale;
  bodyDqBlend(boneMatX,boneMatY,boneMatZ,boneMatW,skinWeight,bodyNormalReal,bodyNormalDual,bodyNormalScale);
  objectNormal=(bindMatrixInverse*vec4(bodyDqRotate(bodyNormalReal,(bindMatrix*vec4(objectNormal,0.0)).xyz),0.0)).xyz;
  #ifdef USE_TANGENT
    objectTangent=(bindMatrixInverse*vec4(bodyDqRotate(bodyNormalReal,(bindMatrix*vec4(objectTangent,0.0)).xyz),0.0)).xyz;
  #endif
#endif
`;
const GLSL_POSITION=`
#ifdef USE_SKINNING
  vec4 bodySkinReal;vec4 bodySkinDual;float bodySkinScale;
  bodyDqBlend(boneMatX,boneMatY,boneMatZ,boneMatW,skinWeight,bodySkinReal,bodySkinDual,bodySkinScale);
  vec3 bodySkinVertex=(bindMatrix*vec4(transformed,1.0)).xyz;
  transformed=(bindMatrixInverse*vec4(bodyDqRotate(bodySkinReal,bodySkinVertex*bodySkinScale)+bodyDqTranslation(bodySkinReal,bodySkinDual),1.0)).xyz;
#endif
`;
/** The vertex shader edits (exported for the shader check in the tests). */
export const BODY_DQ_GLSL={functions:GLSL_FUNCTIONS,normal:GLSL_NORMAL,position:GLSL_POSITION} as const;

export function patchDualQuaternionSkinning(vertexShader:string){
  for(const chunk of ['#include <common>','#include <skinnormal_vertex>','#include <skinning_vertex>'])
    if(!vertexShader.includes(chunk))throw Error(`Missing shader chunk ${chunk}`);
  return vertexShader
    .replace('#include <common>',`#include <common>\n${GLSL_FUNCTIONS}`)
    .replace('#include <skinnormal_vertex>',GLSL_NORMAL)
    .replace('#include <skinning_vertex>',GLSL_POSITION);
}

const PATCHED='bodyDualQuaternionSkinning';
/**
 * Chains the patch after any existing one. Only programs compiled for skinned meshes change: the
 * code sits under USE_SKINNING, so the part meshes sharing these materials draw as before.
 */
export function useDualQuaternionSkinning(material:Material){
  if(material.userData[PATCHED])return material;
  const previous=material.onBeforeCompile,previousKey=material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey=()=>`${previousKey()}+body-dq-1`;
  material.onBeforeCompile=(shader,renderer)=>{previous.call(material,shader,renderer);shader.vertexShader=patchDualQuaternionSkinning(shader.vertexShader);};
  material.userData[PATCHED]=true;
  return material;
}

/** CPU dual quaternion skinning, same maths as the shader: `bones` are bone world × inverse bind. */
export function skinDualQuaternion(bones:readonly Matrix4[],index:ArrayLike<number>,weight:ArrayLike<number>,p:readonly [number,number,number],
  out:Float64Array|number[]){
  const real=[0,0,0,0],dual=[0,0,0,0];let scale=0,pivot:number[]|null=null;
  for(let k=0;k<4;k++){
    const w=weight[k];const e=bones[index[k]].elements,s=Math.hypot(e[0],e[1],e[2]);
    const r=rotation(e,s);if(!pivot)pivot=r;else if(r[0]*pivot[0]+r[1]*pivot[1]+r[2]*pivot[2]+r[3]*pivot[3]<0)for(let i=0;i<4;i++)r[i]=-r[i];
    if(!w)continue;
    const tx=e[12],ty=e[13],tz=e[14];
    // d = 0.5 (t, 0) r
    const d=[.5*(r[3]*tx+(ty*r[2]-tz*r[1])),.5*(r[3]*ty+(tz*r[0]-tx*r[2])),.5*(r[3]*tz+(tx*r[1]-ty*r[0])),-.5*(tx*r[0]+ty*r[1]+tz*r[2])];
    for(let i=0;i<4;i++){real[i]+=w*r[i];dual[i]+=w*d[i];}scale+=w*s;
  }
  const n=Math.hypot(...real);for(let i=0;i<4;i++){real[i]/=n;dual[i]/=n;}
  const [x,y,z]=[p[0]*scale,p[1]*scale,p[2]*scale],[qx,qy,qz,qw]=real;
  // v + 2 q × (q × v + w v)
  const cx=qy*z-qz*y+qw*x,cy=qz*x-qx*z+qw*y,cz=qx*y-qy*x+qw*z;
  const rx=x+2*(qy*cz-qz*cy),ry=y+2*(qz*cx-qx*cz),rz=z+2*(qx*cy-qy*cx);
  const [dx,dy,dz,dw]=dual;
  out[0]=rx+2*(qw*dx-dw*qx+(qy*dz-qz*dy));out[1]=ry+2*(qw*dy-dw*qy+(qz*dx-qx*dz));out[2]=rz+2*(qw*dz-dw*qz+(qx*dy-qy*dx));
  return out;
}
/** Rotation quaternion [x, y, z, w] of a column-major matrix with uniform scale `s` (shader's bodyDqRotation). */
function rotation(e:ArrayLike<number>,s:number){
  const m=(c:number,r:number)=>e[c*4+r]/s,tr=m(0,0)+m(1,1)+m(2,2);
  if(tr>0){const q=Math.sqrt(tr+1)*2;return [(m(1,2)-m(2,1))/q,(m(2,0)-m(0,2))/q,(m(0,1)-m(1,0))/q,.25*q];}
  if(m(0,0)>m(1,1)&&m(0,0)>m(2,2)){const q=Math.sqrt(1+m(0,0)-m(1,1)-m(2,2))*2;return [.25*q,(m(1,0)+m(0,1))/q,(m(2,0)+m(0,2))/q,(m(1,2)-m(2,1))/q];}
  if(m(1,1)>m(2,2)){const q=Math.sqrt(1+m(1,1)-m(0,0)-m(2,2))*2;return [(m(1,0)+m(0,1))/q,.25*q,(m(2,1)+m(1,2))/q,(m(2,0)-m(0,2))/q];}
  const q=Math.sqrt(1+m(2,2)-m(0,0)-m(1,1))*2;return [(m(2,0)+m(0,2))/q,(m(2,1)+m(1,2))/q,.25*q,(m(0,1)-m(1,0))/q];
}

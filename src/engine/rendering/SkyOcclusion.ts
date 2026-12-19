import * as THREE from 'three';
import type {Obstacle} from '../collision/environment';

/**
 * 12.52 sky occlusion for High/Ultra — the browser counterpart of Unreal's
 * Distance Field Ambient Occlusion for a Sky Light.
 *
 * Every map is axis-aligned boxes on a floor at y = 0, so the occluded part of
 * the sky above each floor point can be baked once from the collision boxes:
 * for 16 azimuths, the highest box edge seen along that direction blocks the
 * cosine-weighted sky below its elevation angle a, i.e. sin²(a) of that
 * slice's irradiance. Open floor is 1, the base of a long wall 0.5, an inside
 * corner ~0.25. Surfaces read one texel per pixel:
 *  - floors use the value directly, fading out with height (cover tops are open);
 *  - walls use the floor value one step in front of them, faded with height,
 *    so wall bases and inside corners darken the way real ones do.
 * Only indirect light (sky/hemisphere and the arena capture) is occluded;
 * direct sun keeps its own shadow map.
 *
 * A second channel stores where the sun reaches the floor (an analytic shadow
 * test against the same boxes, averaged over 1.5 m). Walls add the warm light
 * bounced off the sunlit floor in front of them — the first indirect bounce
 * that Unreal's Lumen provides — fading out by 3 m above the floor.
 *
 * VWE 7.2: without a shadow map (Low) the same sun channel shades the floor
 * itself — soft 1.5 m-wide sun shadows from the boxes, scaling only the sun's
 * share of the direct light (`sunShare`, the fill light stays).
 *
 * Weathering: real wall bases and corners collect dirt where the sky is most
 * occluded (the AO-driven grime mask material artists use in Unreal). Surfaces
 * there are darkened by up to GRIME_DEPTH, broken up by world-space noise.
 */
export const GRIME_DEPTH=.2;
export const SKY_AO_TEXEL=.25;
export const SKY_AO_DIRECTIONS=16;
export const SKY_AO_RANGE=14;
/** Wall bases take this fraction of the floor occlusion in front of them. */
const WALL_SHARE=.7;

/**
 * VWE 8.3 sky side: a clear sky is brighter on the sun's side than opposite it,
 * so a wall turned toward the sun's azimuth sees more sky light than one turned
 * away. The hemisphere light only knows up and down, which left every shaded wall
 * the same flat value. Sky light on a vertical face is scaled by
 * 1 + SKY_SIDE · (horizontal normal · horizontal sun direction), per vertex.
 */
export const SKY_SIDE=.3;
/** Share of the analytic first bounce added on top of the hemisphere light's ground term. */
export const BOUNCE_SHARE=.6;
export interface SkyOcclusionBake {data:Uint8Array;width:number;height:number;bounds:[number,number,number,number];meanFloor:number;meanSunlit:number}

interface Footprint {x0:number;z0:number;x1:number;z1:number;bottom:number;top:number}
function footprints(obstacles:readonly Obstacle[]):Footprint[]{
  return obstacles.map(o=>({x0:o.box.min.x,z0:o.box.min.z,x1:o.box.max.x,z1:o.box.max.z,bottom:Math.max(0,o.box.min.y),
    // A ramp occludes like a box of its mean height.
    top:o.ramp?(o.ramp.low+o.ramp.high)/2:o.box.max.y}))
    .filter(f=>f.top>.05&&f.x1>f.x0&&f.z1>f.z0);
}
/** Entry and exit distances along (dx,dz) from (x,z) through a 2D box, or null (slab test). */
function span(f:Footprint,x:number,z:number,dx:number,dz:number):[number,number]|null{
  let near=0,far=Infinity;
  if(Math.abs(dx)<1e-9){if(x<f.x0||x>f.x1)return null;}else{let a=(f.x0-x)/dx,b=(f.x1-x)/dx;if(a>b)[a,b]=[b,a];near=Math.max(near,a);far=Math.min(far,b);}
  if(Math.abs(dz)<1e-9){if(z<f.z0||z>f.z1)return null;}else{let a=(f.z0-z)/dz,b=(f.z1-z)/dz;if(a>b)[a,b]=[b,a];near=Math.max(near,a);far=Math.min(far,b);}
  return near<=far?[near,far]:null;
}
/** Distance along (dx,dz) from (x,z) to a 2D box, or Infinity (slab test). */
function entry(f:Footprint,x:number,z:number,dx:number,dz:number){
  let near=0,far=Infinity;
  if(Math.abs(dx)<1e-9){if(x<f.x0||x>f.x1)return Infinity;}else{let a=(f.x0-x)/dx,b=(f.x1-x)/dx;if(a>b)[a,b]=[b,a];near=Math.max(near,a);far=Math.min(far,b);}
  if(Math.abs(dz)<1e-9){if(z<f.z0||z>f.z1)return Infinity;}else{let a=(f.z0-z)/dz,b=(f.z1-z)/dz;if(a>b)[a,b]=[b,a];near=Math.max(near,a);far=Math.min(far,b);}
  return near<=far?near:Infinity;
}

/** Bakes floor sky visibility (0..1) over `bounds` = [minX, minZ, width, depth]. */
export function bakeSkyOcclusion(obstacles:readonly Obstacle[],bounds?:readonly number[]|null,sun?:{x:number;y:number;z:number}|null):SkyOcclusionBake{
  const boxes=footprints(obstacles);
  let b:[number,number,number,number];
  if(bounds&&bounds.length===4)b=[bounds[0],bounds[1],bounds[2],bounds[3]];
  else{const x0=Math.min(-24,...boxes.map(f=>f.x0)),z0=Math.min(-24,...boxes.map(f=>f.z0)),x1=Math.max(24,...boxes.map(f=>f.x1)),z1=Math.max(24,...boxes.map(f=>f.z1));b=[x0-2,z0-2,x1-x0+4,z1-z0+4];}
  const width=Math.max(2,Math.ceil(b[2]/SKY_AO_TEXEL)),height=Math.max(2,Math.ceil(b[3]/SKY_AO_TEXEL));
  const dirs=Array.from({length:SKY_AO_DIRECTIONS},(_,i)=>{const a=(i+.5)/SKY_AO_DIRECTIONS*Math.PI*2;return [Math.cos(a),Math.sin(a)] as const;});
  // Coarse buckets so each texel only tests boxes within range.
  const cell=4,cols=Math.ceil(b[2]/cell)+1,rows=Math.ceil(b[3]/cell)+1,buckets:Footprint[][]=Array.from({length:cols*rows},()=>[]);
  for(const f of boxes){const c0=Math.max(0,Math.floor((f.x0-SKY_AO_RANGE-b[0])/cell)),c1=Math.min(cols-1,Math.floor((f.x1+SKY_AO_RANGE-b[0])/cell));
    const r0=Math.max(0,Math.floor((f.z0-SKY_AO_RANGE-b[1])/cell)),r1=Math.min(rows-1,Math.floor((f.z1+SKY_AO_RANGE-b[1])/cell));
    for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++)buckets[r*cols+c].push(f);}
  const visibility=new Float32Array(width*height),sunlit=new Float32Array(width*height);let sum=0,count=0;
  const sunXZ=sun?Math.hypot(sun.x,sun.z):0,sunDx=sunXZ?sun!.x/sunXZ:0,sunDz=sunXZ?sun!.z/sunXZ:0,sunSlope=sun&&sun.y>0&&sunXZ>1e-6?sun.y/sunXZ:Infinity;
  const lit=(x:number,z:number,near:readonly Footprint[])=>{
    if(!sun||sun.y<=0)return 0;if(!Number.isFinite(sunSlope))return 1;
    for(const f of near){const t=span(f,x,z,sunDx,sunDz);if(!t)continue;if(t[0]*sunSlope<=f.top&&t[1]*sunSlope>=f.bottom)return 0;}
    return 1;};
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=b[0]+(i+.5)*b[2]/width,z=b[1]+(j+.5)*b[3]/height,near=buckets[Math.min(rows-1,Math.floor((z-b[1])/cell))*cols+Math.min(cols-1,Math.floor((x-b[0])/cell))];
    let inside=false;for(const f of near)if(f.bottom<.05&&x>=f.x0&&x<=f.x1&&z>=f.z0&&z<=f.z1){inside=true;break;}
    if(inside){visibility[j*width+i]=-1;sunlit[j*width+i]=-1;continue;}
    sunlit[j*width+i]=lit(x,z,near);
    let occluded=0;
    for(const [dx,dz] of dirs){let slice=0;
      for(const f of near){const t=entry(f,x,z,dx,dz);if(t>SKY_AO_RANGE)continue;const d=Math.max(t,.02);
        const top=f.top*f.top/(f.top*f.top+d*d),bottom=f.bottom>0?f.bottom*f.bottom/(f.bottom*f.bottom+d*d):0;
        slice=Math.max(slice,top-bottom);}
      occluded+=slice;}
    const v=1-occluded/SKY_AO_DIRECTIONS;visibility[j*width+i]=v;sum+=v;count++;}
  // Texels inside solid footprints take their open neighbours' value so bilinear
  // filtering at wall bases does not bleed black.
  const fill=(field:Float32Array,fallback:number)=>{const out=new Float32Array(field.length);
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){let v=field[j*width+i];
      if(v<0){let s=0,n=0;
        for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){const ii=i+x,jj=j+y;
        if(ii<0||jj<0||ii>=width||jj>=height)continue;
        const w=field[jj*width+ii];
        if(w>=0){s+=w;
        n++;}}
        v=n?s/n:fallback;}
      out[j*width+i]=v;}return out;};
  const sky=fill(visibility,.5),sunField=blur(fill(sunlit,0),width,height,Math.round(1.5/SKY_AO_TEXEL));
  const data=new Uint8Array(width*height*2);let sunSum=0;
  for(let k=0;k<width*height;k++){data[k*2]=Math.round(Math.min(1,Math.max(0,sky[k]))*255);data[k*2+1]=Math.round(Math.min(1,Math.max(0,sunField[k]))*255);sunSum+=sunField[k];}
  return {data,width,height,bounds:b,meanFloor:count?sum/count:1,meanSunlit:sunSum/(width*height)};
}
/** Separable box blur with clamped edges. */
function blur(field:Float32Array,width:number,height:number,radius:number){
  if(radius<1)return field;const tmp=new Float32Array(field.length),out=new Float32Array(field.length);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){let s=0,n=0;for(let k=-radius;k<=radius;k++){const ii=i+k;if(ii<0||ii>=width)continue;s+=field[j*width+ii];n++;}tmp[j*width+i]=s/n;}
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){let s=0,n=0;for(let k=-radius;k<=radius;k++){const jj=j+k;if(jj<0||jj>=height)continue;s+=tmp[jj*width+i];n++;}out[j*width+i]=s/n;}
  return out;
}

const VERTEX_DECL='#include <common>';
const VERTEX_HOOK='#include <project_vertex>';
const FRAGMENT_DECL='#include <common>';
const FRAGMENT_HOOK='#include <aomap_fragment>';
const PATCHED='valopracSkyOcclusion';

/** Owns the baked texture and the shader patch shared by every static surface. */
export class SkyOcclusion {
  readonly texture:THREE.DataTexture;readonly bake:SkyOcclusionBake;readonly sunShare:number;
  readonly uniforms={valopracSkyAo:{value:null as THREE.Texture|null},valopracSkyAoBounds:{value:new THREE.Vector4()},valopracSkyAoStep:{value:new THREE.Vector4()},
    valopracBounce:{value:new THREE.Vector3()},valopracSunShare:{value:0},valopracSkySide:{value:new THREE.Vector3()}};
  private readonly patched=new Set<THREE.Material>();private enabled=false;private bakedSun=false;
  /** Set when the GPU can read textures in the vertex stage (Low then reads walls per vertex). */
  vertexFetch=false;
  /** `sun` points toward the sun. `bounce` is the irradiance a wall base receives
   *  from fully sunlit floor (linear RGB, already scaled by BOUNCE_SHARE). */
  /** `sunShare` is the sun's part of the direct light on an open floor (the rest is fill). */
  constructor(obstacles:readonly Obstacle[],bounds?:readonly number[]|null,sun?:THREE.Vector3|null,bounce?:THREE.Color|null,sunShare=0){
    const bake=this.bake=bakeSkyOcclusion(obstacles,bounds,sun);this.sunShare=this.uniforms.valopracSunShare.value=Math.min(1,Math.max(0,sunShare));
    if(bounce)this.uniforms.valopracBounce.value.set(bounce.r,bounce.g,bounce.b);
    const sunXZ=sun?Math.hypot(sun.x,sun.z):0;if(sun&&sunXZ>1e-6)this.uniforms.valopracSkySide.value.set(sun.x/sunXZ,sun.z/sunXZ,SKY_SIDE);
    const texture=this.texture=new THREE.DataTexture(bake.data,bake.width,bake.height,THREE.RGFormat,THREE.UnsignedByteType);
    texture.unpackAlignment=1;
    texture.magFilter=texture.minFilter=THREE.LinearFilter;
    texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;
    texture.colorSpace=THREE.NoColorSpace;
    texture.needsUpdate=true;
    this.uniforms.valopracSkyAo.value=texture;
    const [x,z,w,d]=bake.bounds;this.uniforms.valopracSkyAoBounds.value.set(x,z,w,d);
    // Walls read occlusion 30 cm and sunlit floor 1.2 m in front of them.
    this.uniforms.valopracSkyAoStep.value.set(.3/w,.3/d,1.2/w,1.2/d);
  }
  get active(){return this.enabled;}
  get bakedSunActive(){return this.enabled&&this.bakedSun;}
  /** Patches (once) and toggles every eligible static surface under the roots.
   *  `bakedSun` shades floors from the baked sun channel (for presets without a shadow map). */
  apply(roots:readonly THREE.Object3D[],enabled:boolean,skip:ReadonlySet<THREE.Object3D>=new Set(),bakedSun=false){
    bakedSun=enabled&&bakedSun;
    if(enabled===this.enabled&&bakedSun===this.bakedSun&&!enabled)return;this.enabled=enabled;this.bakedSun=bakedSun;
    // Skipped objects (targets, bots, effects) are pruned with their children.
    const visit=(object:THREE.Object3D)=>{if(skip.has(object))return;const mesh=object as THREE.Mesh;
      if(mesh.isMesh)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])this.toggle(material,enabled,bakedSun);
      for(const child of object.children)visit(child);};
    for(const root of roots)visit(root);
  }
  private toggle(material:THREE.Material,enabled:boolean,bakedSun:boolean){
    const standard=material as THREE.MeshStandardMaterial&{defines?:Record<string,unknown>};
    if(!standard.isMeshStandardMaterial||material.transparent)return;
    if(!this.patched.has(material)){
      // Materials with their own shader hook (characters, ground paint) are left alone.
      if(material.onBeforeCompile!==THREE.Material.prototype.onBeforeCompile&&!material.userData[PATCHED])return;
      if(!material.userData[PATCHED]){
        const uniforms=this.uniforms;
        material.onBeforeCompile=shader=>{if(!('VALOPRAC_SKY_AO' in (shader.defines??{})))return;Object.assign(shader.uniforms,uniforms);patchSkyOcclusionShader(shader);};
        material.customProgramCacheKey=()=>PATCHED;material.userData[PATCHED]=true;
      }
      this.patched.add(material);
    }
    standard.defines??={};
    const has='VALOPRAC_SKY_AO' in standard.defines,hasSun='VALOPRAC_BAKED_SUN' in standard.defines,hasVertex='VALOPRAC_SKY_VERTEX' in standard.defines;
    if(enabled===has&&bakedSun===hasSun&&(bakedSun&&this.vertexFetch)===hasVertex)return;
    if(enabled)standard.defines.VALOPRAC_SKY_AO='';else delete standard.defines.VALOPRAC_SKY_AO;
    // Presets without a shadow map (Low) also take the one-read, noise-free path.
    if(bakedSun){standard.defines.VALOPRAC_BAKED_SUN='';standard.defines.VALOPRAC_SKY_LITE='';}
    else{delete standard.defines.VALOPRAC_BAKED_SUN;delete standard.defines.VALOPRAC_SKY_LITE;}
    if(bakedSun&&this.vertexFetch)standard.defines.VALOPRAC_SKY_VERTEX='';else delete standard.defines.VALOPRAC_SKY_VERTEX;
    material.needsUpdate=true;
  }
  dispose(){this.texture.dispose();}
}

/** Shader text changes; exported for tests. */
export function patchSkyOcclusionShader(shader:{vertexShader:string;fragmentShader:string}){
  if(!shader.vertexShader.includes(VERTEX_HOOK)||!shader.fragmentShader.includes(FRAGMENT_HOOK))return false;
  shader.vertexShader=shader.vertexShader.replace(VERTEX_DECL,`${VERTEX_DECL}
#ifndef VALOPRAC_SKY_LITE
	varying vec3 vSkyAoWorld;
#endif
varying vec4 vSkyAoUv;
varying vec2 vSkyAoMeta;
varying float vSkyAoSide;
uniform vec3 valopracSkySide;
uniform vec4 valopracSkyAoBounds;
uniform vec4 valopracSkyAoStep;
#ifdef VALOPRAC_SKY_VERTEX
	uniform sampler2D valopracSkyAo;
	varying vec2 vSkyAoWall;
#endif`).replace(VERTEX_HOOK,`${VERTEX_HOOK}
	{
		vec4 skyAoPosition = vec4( transformed, 1.0 );
		#ifdef USE_BATCHING
			skyAoPosition = batchingMatrix * skyAoPosition;
		#endif
		#ifdef USE_INSTANCING
			skyAoPosition = instanceMatrix * skyAoPosition;
		#endif
		vec3 skyAoWorld = ( modelMatrix * skyAoPosition ).xyz;
		#ifndef VALOPRAC_SKY_LITE
			vSkyAoWorld = skyAoWorld;
		#endif
		// Texture coordinates are affine in world position on a flat face, so they are
		// interpolated exactly: under a floor, or 30 cm / 1.2 m in front of a wall.
		vec3 skyAoNormal = inverseTransformDirection( transformedNormal, viewMatrix );
		vSkyAoMeta = vec2( skyAoNormal.y, skyAoWorld.y );
		// Sky side: the horizontal part of the normal against the sun's azimuth (floors stay 1).
		vSkyAoSide = 1.0 + valopracSkySide.z * dot( skyAoNormal.xz, valopracSkySide.xy );
		vec2 skyAoUv = ( skyAoWorld.xz - valopracSkyAoBounds.xy ) / valopracSkyAoBounds.zw;
		vec2 skyAoFront = skyAoNormal.y > 0.5 ? vec2( 0.0 ) : skyAoNormal.xz;
		vSkyAoUv = vec4( skyAoUv + skyAoFront * valopracSkyAoStep.xy, skyAoUv + skyAoFront * valopracSkyAoStep.zw );
		#ifdef VALOPRAC_SKY_VERTEX
			// Low: walls take the baked value per vertex, so only floors read it per pixel.
			vSkyAoWall = texture2D( valopracSkyAo, vSkyAoUv.xy ).rg;
		#endif
	}`);
  shader.fragmentShader=shader.fragmentShader.replace(FRAGMENT_DECL,`${FRAGMENT_DECL}
#ifndef VALOPRAC_SKY_LITE
	varying vec3 vSkyAoWorld;
#endif
varying vec4 vSkyAoUv;
varying vec2 vSkyAoMeta;
varying float vSkyAoSide;
uniform sampler2D valopracSkyAo;
#ifdef VALOPRAC_SKY_VERTEX
	varying vec2 vSkyAoWall;
#endif
uniform vec3 valopracBounce;
uniform float valopracSunShare;
// Sine-free hash (Hoskins): cheaper than fract(sin()) on software rasterisers and mobile GPUs.
float skyAoHash( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float skyAoNoise( vec2 p ) {
	vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( skyAoHash( i ), skyAoHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( skyAoHash( i + vec2( 0.0, 1.0 ) ), skyAoHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}`).replace(FRAGMENT_HOOK,`${FRAGMENT_HOOK}
	reflectedLight.indirectDiffuse *= vSkyAoSide;
	{
		bool skyAoFloor = vSkyAoMeta.x > 0.5, skyAoCeiling = vSkyAoMeta.x < -0.5;
		float skyAoHeight = vSkyAoMeta.y;
		// Nothing changes above 0.8 m on floors (cover tops) or 3 m on walls (bounce fade),
		// or on ceilings: skip the lookup there.
		if ( ! skyAoCeiling && skyAoHeight < ( skyAoFloor ? 0.8 : 3.0 ) ) {
		// One read: sky value (r) and sunlit floor (g) under a floor, or 30 cm in front of a wall.
		#ifdef VALOPRAC_SKY_VERTEX
			vec2 skyAoTexel = skyAoFloor ? texture2D( valopracSkyAo, vSkyAoUv.xy ).rg : vSkyAoWall;
		#else
			vec2 skyAoTexel = texture2D( valopracSkyAo, vSkyAoUv.xy ).rg;
		#endif
		float skyAoFloorValue = skyAoTexel.r;
		// Floors: full value at y = 0, open again 0.8 m up (cover tops). Walls: ${WALL_SHARE} of the
		// floor value in front of them at the base, fading out by 1.6 m.
		float skyAo = skyAoFloor
			? mix( skyAoFloorValue, 1.0, smoothstep( 0.02, 0.8, skyAoHeight ) )
			: mix( mix( 1.0, skyAoFloorValue, ${WALL_SHARE.toFixed(2)} ), 1.0, smoothstep( 0.0, 1.6, skyAoHeight ) );
		if ( skyAoCeiling ) skyAo = 1.0;
		// Weathering mask: occluded floor value, kept near the ground, broken by noise.
		#ifdef VALOPRAC_SKY_LITE
			// Low: no separate weathering pass (the occlusion already darkens the same places).
			float grime = 1.0;
		#else
			vec2 grimePlane = skyAoFloor ? vSkyAoWorld.xz : vec2( vSkyAoWorld.x + vSkyAoWorld.z, skyAoHeight );
			float grimeNoise = skyAoNoise( grimePlane * 1.7 ) * 0.6 + skyAoNoise( grimePlane * 5.3 ) * 0.4;
			float grimeReach = skyAoFloor ? 1.0 - smoothstep( 0.02, 0.3, skyAoHeight ) : 1.0 - smoothstep( 0.15, 0.55 + 0.35 * grimeNoise, skyAoHeight );
			float grime = 1.0 - ${GRIME_DEPTH.toFixed(2)} * clamp( ( 1.0 - skyAoFloorValue ) * 1.8, 0.0, 1.0 ) * grimeReach * ( 0.45 + 0.55 * grimeNoise );
		#endif
		#ifdef VALOPRAC_BAKED_SUN
			// Soft baked sun shadow on the floor (no shadow map), fading out with height.
			float bakedSun = mix( skyAoTexel.g, 1.0, smoothstep( 0.02, 0.6, skyAoHeight ) );
			if ( skyAoFloor ) {
				float bakedSunShade = 1.0 - valopracSunShare * ( 1.0 - bakedSun );
				reflectedLight.directDiffuse *= bakedSunShade;
				reflectedLight.directSpecular *= bakedSunShade;
			}
		#endif
		reflectedLight.directDiffuse *= grime;
		reflectedLight.indirectDiffuse *= skyAo * grime;
		// First bounce: sunlit floor in front of a wall lights its lower part.
		if ( ! skyAoFloor && ! skyAoCeiling ) {
			#ifdef VALOPRAC_SKY_LITE
				float skyAoLit = skyAoTexel.g;
			#else
				float skyAoLit = texture2D( valopracSkyAo, vSkyAoUv.zw ).g;
			#endif
			reflectedLight.indirectDiffuse += valopracBounce * ( skyAoLit * ( 1.0 - smoothstep( 0.0, 3.0, skyAoHeight ) ) ) * BRDF_Lambert( material.diffuseColor );
		}
		#if defined( USE_ENVMAP ) && defined( STANDARD )
			float skyAoDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
			reflectedLight.indirectSpecular *= computeSpecularOcclusion( skyAoDotNV, skyAo, material.roughness );
		#endif
		}
	}`);
  return true;
}

import * as THREE from 'three';
import type {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * 12.51 "Unreal look" for the High and Ultra presets.
 *
 * Three pieces modelled on Unreal Engine 5 defaults, all cheap at runtime:
 *  1. UE's Filmic tonemapper (FilmToneMap in TonemapCommon.ush) with its
 *     ACES-matching defaults, evaluated in ACES AP1 like Unreal.
 *  2. A Reflection Capture / Sky Light equivalent: the static arena is
 *     rendered once into a cube map and pre-filtered (PMREM), so reflections
 *     and diffuse image-based light come from the real map instead of a
 *     generic studio room. Its energy is matched to the studio probe that the
 *     other presets were tuned with, so overall brightness stays close (see CAPTURE_ENERGY).
 *  3. UE's cos⁴ vignette, folded into the final output pass (no extra pass).
 *
 * Effects that smear moving targets in Unreal (TSR/TAA history, motion blur,
 * depth of field, eye adaptation, film grain) are deliberately left out.
 */
export {unrealLookFor,type UnrealLook} from '../../config/unrealLook';
import {isNeutralGrade,NEUTRAL_GRADE,type ColorGrade} from '../../config/colorGrade';

/** Exposure that keeps mid-tones (linear 0.1–0.5) within ±8% of the Neutral curve
 *  used by the other presets; see docs/graphics/UNREAL_LOOK_12.51.md. */
export const UE_FILMIC_EXPOSURE=.85;
/** UE default film parameters (r.TonemapperFilm, UE 4.15+ ACES match). */
export const UE_FILM={slope:.88,toe:.55,shoulder:.26,blackClip:0,whiteClip:.04} as const;

/** CPU reference of the shader curve for grey input; used by tests and calibration. */
export function ueFilmicGrey(value:number){
  const {slope,toe,shoulder,blackClip,whiteClip}=UE_FILM;
  const toeScale=1+blackClip-toe,shoulderScale=1+whiteClip-shoulder,bt=(.18+blackClip)/toeScale-1;
  const toeMatch=Math.log10(.18)-.5*Math.log((1+bt)/(1-bt))*(toeScale/slope);
  const straightMatch=(1-toe)/slope-toeMatch,shoulderMatch=shoulder/slope-straightMatch;
  const log=Math.log10(Math.max(value,1e-10)),straight=slope*(log+straightMatch);
  let low=-blackClip+2*toeScale/(1+Math.exp(-2*slope/toeScale*(log-toeMatch)));
  let high=1+whiteClip-2*shoulderScale/(1+Math.exp(2*slope/shoulderScale*(log-shoulderMatch)));
  low=log<toeMatch?low:straight;high=log>shoulderMatch?high:straight;
  let t=Math.min(1,Math.max(0,(log-toeMatch)/(shoulderMatch-toeMatch)));if(shoulderMatch<toeMatch)t=1-t;t=(3-2*t)*t*t;
  return Math.max(0,low+(high-low)*t);
}

/**
 * VWE 8: rational fit x(ax+b)/(x(cx+d)+e) of the curve above, per channel. On Low it replaces the
 * log10 and the two exps the shader ran for every fragment; within 0.005 of the full curve
 * after sRGB encoding (about one 8-bit step).
 */
export const UE_FILMIC_FAST=[2.0981454,.0132804,2.0556276,.6324041,.2039595] as const;
export function ueFilmicFastGrey(value:number){
  const [a,b,c,d,e]=UE_FILMIC_FAST,x=Math.max(0,value);
  return Math.min(1,Math.max(0,x*(a*x+b)/(x*(c*x+d)+e)));
}

const f=(n:number)=>n.toFixed(8);
function filmicFastGlsl(){
  const [a,b,c,d,e]=UE_FILMIC_FAST;
  return /* glsl */`
vec3 CustomToneMapping( vec3 color ) {
	const mat3 SRGB_TO_AP1 = mat3( 0.61319, 0.33951, 0.04737, 0.07021, 0.91634, 0.01345, 0.02062, 0.10957, 0.86961 );
	const mat3 AP1_TO_SRGB = mat3( 1.70505, -0.62179, -0.08326, -0.13026, 1.14080, -0.01055, -0.02400, -0.12897, 1.15297 );
	const vec3 AP1_Y = vec3( 0.2722287168, 0.6740817658, 0.0536895174 );
	color = max( color * toneMappingExposure, vec3( 0.0 ) ) * SRGB_TO_AP1;
	color = mix( vec3( dot( color, AP1_Y ) ), color, 0.96 );
	color = color * ( ${f(a)} * color + ${f(b)} ) / ( color * ( ${f(c)} * color + ${f(d)} ) + ${f(e)} );
	color = mix( vec3( dot( color, AP1_Y ) ), color, 0.93 );
	return clamp( max( color, vec3( 0.0 ) ) * AP1_TO_SRGB, 0.0, 1.0 );
}`;
}
function filmicGlsl(grade:ColorGrade){
  const {slope,toe,shoulder,blackClip,whiteClip}=UE_FILM;
  const toeScale=1+blackClip-toe,shoulderScale=1+whiteClip-shoulder,bt=(.18+blackClip)/toeScale-1;
  const toeMatch=Math.log10(.18)-.5*Math.log((1+bt)/(1-bt))*(toeScale/slope);
  const straightMatch=(1-toe)/slope-toeMatch,shoulderMatch=shoulder/slope-straightMatch;
  // Rows of linear sRGB(D65) → ACES AP1(D60, Bradford) and back; `v * M` multiplies by the row matrix.
  return /* glsl */`
vec3 CustomToneMapping( vec3 color ) {
	const mat3 SRGB_TO_AP1 = mat3( 0.61319, 0.33951, 0.04737, 0.07021, 0.91634, 0.01345, 0.02062, 0.10957, 0.86961 );
	const mat3 AP1_TO_SRGB = mat3( 1.70505, -0.62179, -0.08326, -0.13026, 1.14080, -0.01055, -0.02400, -0.12897, 1.15297 );
	const vec3 AP1_Y = vec3( 0.2722287168, 0.6740817658, 0.0536895174 );
	color = max( color * toneMappingExposure, vec3( 0.0 ) ) * SRGB_TO_AP1;
	color = mix( vec3( dot( color, AP1_Y ) ), color, 0.96 );
	vec3 logColor = log2( max( color, vec3( 1e-10 ) ) ) * 0.30102999566;
	vec3 straight = ${f(slope)} * ( logColor + ${f(straightMatch)} );
	vec3 toeColor = ${f(-blackClip)} + ${f(2*toeScale)} / ( 1.0 + exp( ${f(-2*slope/toeScale)} * ( logColor - ${f(toeMatch)} ) ) );
	vec3 shoulderColor = ${f(1+whiteClip)} - ${f(2*shoulderScale)} / ( 1.0 + exp( ${f(2*slope/shoulderScale)} * ( logColor - ${f(shoulderMatch)} ) ) );
	toeColor = mix( straight, toeColor, vec3( lessThan( logColor, vec3( ${f(toeMatch)} ) ) ) );
	shoulderColor = mix( straight, shoulderColor, vec3( greaterThan( logColor, vec3( ${f(shoulderMatch)} ) ) ) );
	vec3 t = clamp( ( logColor - ${f(toeMatch)} ) / ${f(shoulderMatch-toeMatch)}, 0.0, 1.0 );
${shoulderMatch<toeMatch?'\tt = 1.0 - t;\n':''}	t = ( 3.0 - 2.0 * t ) * t * t;
	color = mix( toeColor, shoulderColor, t );
	color = mix( vec3( dot( color, AP1_Y ) ), color, 0.93 );
	color = clamp( max( color, vec3( 0.0 ) ) * AP1_TO_SRGB, 0.0, 1.0 );
${gradeGlsl(grade)}	return color;
}`;
}
const v3=(c:readonly number[])=>`vec3( ${c.map(f).join(', ')} )`;
/** VWE 7.5: per-map grade on display-linear colour (see config/colorGrade.ts); nothing for a neutral grade. */
function gradeGlsl(grade:ColorGrade){
  if(isNeutralGrade(grade))return '';
  return [
    '\tfloat gradeLuma = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );',
    `\tcolor = max( mix( vec3( gradeLuma ), color, ${f(grade.saturation)} ), vec3( 0.0 ) );`,
    `\tcolor *= mix( ${v3(grade.shadows)}, ${v3(grade.highlights)}, smoothstep( 0.02, 0.5, gradeLuma ) );`,
    // One scalar pow on luminance (not three): contrast scales all channels alike, so hue holds.
    `\tcolor = clamp( color * ( pow( max( gradeLuma, 1e-4 ) * ${f(1/.18)}, ${f(grade.contrast-1)} ) ), 0.0, 1.0 );`,
    '',
  ].join('\n');
}

const CUSTOM_STUB='vec3 CustomToneMapping( vec3 color ) { return color; }';
let stockChunk:string|null=null;
/**
 * Replaces Three's CustomToneMapping stub with the UE curve and the map's grade.
 * Programs are compiled per WebGLRenderer, so call this before a renderer
 * compiles anything; calling it again swaps the grade (idempotent per grade).
 */
export function installUnrealFilmic(grade:ColorGrade=NEUTRAL_GRADE,fast=false){
  stockChunk??=THREE.ShaderChunk.tonemapping_pars_fragment;
  if(!stockChunk.includes(CUSTOM_STUB))return false;
  // VWE 8: `fast` (Low, which has no grade) compiles the rational fit instead of the full curve.
  THREE.ShaderChunk.tonemapping_pars_fragment=stockChunk.replace(CUSTOM_STUB,fast?filmicFastGlsl():filmicGlsl(grade));
  return true;
}

const SAMPLE_LINE='gl_FragColor = texture2D( tDiffuse, vUv );';
/**
 * UE vignette (ComputeVignetteMask): applied to linear scene colour before the
 * tone curve, aspect-corrected, cos⁴ falloff. 0.25 darkens frame edges by ~11%
 * and corners by ~15%; UE's default 0.4 was too strong for peeking enemies.
 */
export function addUnrealVignette(pass:OutputPass,intensity:number){
  const material=pass.material as THREE.RawShaderMaterial;
  if(!material.fragmentShader.includes(SAMPLE_LINE))return false;
  material.uniforms.ueVignette={value:intensity};material.uniforms.ueAspect={value:16/9};
  material.fragmentShader=material.fragmentShader.replace('varying vec2 vUv;','varying vec2 vUv;\nuniform float ueVignette;\nuniform float ueAspect;').replace(SAMPLE_LINE,
    `${SAMPLE_LINE}\n\t\t\tvec2 vignettePos = ( vUv * 2.0 - 1.0 ) * vec2( 1.0, 1.0 / ueAspect ) * ueVignette;\n\t\t\tfloat vignetteCos2 = 1.0 / ( 1.0 + dot( vignettePos, vignettePos ) );\n\t\t\tgl_FragColor.rgb *= vignetteCos2 * vignetteCos2;`);
  material.needsUpdate=true;return true;
}
export function setVignetteAspect(pass:OutputPass|null,width:number,height:number){
  const uniform=(pass?.material as THREE.RawShaderMaterial|undefined)?.uniforms.ueAspect;if(uniform&&height>0)uniform.value=width/height;
}

/**
 * Where the reflection capture stands: near the middle of the map, but never exactly on it.
 * Symmetric maps have faces in their centre planes. Seen exactly edge-on from there they shaded
 * to NaN, the pre-filter spread that over the whole capture, and every surface of the tactical
 * lab drew black on High and Ultra.
 */
export function arenaCapturePosition(bounds?:readonly number[]){
  return bounds?new THREE.Vector3(bounds[0]+bounds[2]/2+.13,1.6,bounds[1]+bounds[3]/2+.09):new THREE.Vector3(0,1.6,-12);
}

const MEASURE_SIZE=16;
/** Mean linear luminance of a scene seen from `position` (small float cube capture). */
function meanLuminance(renderer:THREE.WebGLRenderer,scene:THREE.Object3D,position:THREE.Vector3){
  const target=new THREE.WebGLCubeRenderTarget(MEASURE_SIZE,{type:THREE.FloatType,generateMipmaps:false});
  const camera=new THREE.CubeCamera(.05,400,target);camera.position.copy(position);
  try{
    camera.update(renderer,scene);
    const pixels=new Float32Array(MEASURE_SIZE*MEASURE_SIZE*4);let sum=0;
    for(let face=0;face<6;face++){renderer.readRenderTargetPixels(target,0,0,MEASURE_SIZE,MEASURE_SIZE,pixels,face);
      for(let i=0;i<pixels.length;i+=4)sum+=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];}
    const mean=sum/(6*MEASURE_SIZE*MEASURE_SIZE);return Number.isFinite(mean)&&mean>0?mean:null;
  }catch{return null;}finally{target.dispose();}
}

/**
 * 12.64: the studio probe is always three's RoomEnvironment, so its mean
 * radiance is a constant of the browser's renderer. Measuring it cost a cube
 * render and six synchronous float read-backs at every session start; it is
 * now measured once per page (and per renderer kind, should that differ).
 */
const studioMeasurements=new Map<string,number|null>();
function studioLuminance(renderer:THREE.WebGLRenderer,studio:THREE.Object3D){
  const key=`${studio.type}:${studio.children.length}:${renderer.capabilities.isWebGL2}:${renderer.extensions.has('EXT_color_buffer_float')}`;
  if(!studioMeasurements.has(key))studioMeasurements.set(key,meanLuminance(renderer,studio,new THREE.Vector3()));
  return studioMeasurements.get(key)!;
}

/** Captured light is set to 70% of the studio probe's mean radiance: the studio's
 *  bright panels lit shadows evenly; the arena's own (dimmer, directional) bounce
 *  gives Unreal-like contact and depth while direct sun and sky light keep
 *  enemies in shade readable. Measured ratios are 2.7–4.5×, so the scale is ~1.9–3. */
export const CAPTURE_ENERGY=.7;
/** Used when float read-back is unavailable (median of the measured maps × 0.7). */
export const CAPTURE_FALLBACK_ENERGY=2.2;
export interface ArenaCapture {target:THREE.WebGLRenderTarget;energyScale:number}
/**
 * Captures the static arena into a pre-filtered environment map. `hide` are
 * dynamic objects (targets, bots, effects) kept out of the capture. The
 * energy scale sets the capture's mean radiance to CAPTURE_ENERGY × the studio probe's.
 */
export function captureArena(renderer:THREE.WebGLRenderer,scene:THREE.Scene,position:THREE.Vector3,size:number,hide:Iterable<THREE.Object3D>,studio:THREE.Scene):ArenaCapture{
  const hidden:THREE.Object3D[]=[];for(const object of hide)if(object.visible){object.visible=false;hidden.push(object);}
  const environment=scene.environment,target=renderer.getRenderTarget();
  scene.environment=null;
  const cube=new THREE.WebGLCubeRenderTarget(size,{type:THREE.HalfFloatType,generateMipmaps:false});
  const pmrem=new THREE.PMREMGenerator(renderer);
  try{
    renderer.shadowMap.needsUpdate=true;
    const camera=new THREE.CubeCamera(.05,400,cube);camera.position.copy(position);camera.update(renderer,scene);
    const arena=meanLuminance(renderer,scene,position),room=studioLuminance(renderer,studio);
    const energyScale=arena&&room?THREE.MathUtils.clamp(CAPTURE_ENERGY*room/arena,.5,3):CAPTURE_FALLBACK_ENERGY;
    return {target:pmrem.fromCubemap(cube.texture),energyScale};
  }finally{
    for(const object of hidden)object.visible=true;
    scene.environment=environment;renderer.shadowMap.needsUpdate=true;renderer.setRenderTarget(target);
    cube.dispose();pmrem.dispose();
  }
}

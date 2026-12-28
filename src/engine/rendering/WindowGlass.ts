import * as T from 'three';

/**
 * 13.51 window glass with a room behind it.
 *
 * Before: every window was one opaque teal plate, so each facade read as painted
 * panels. Now the fragment shader follows the view ray into a room behind the
 * pane (interior mapping: a box with back wall, side walls, floor, ceiling and,
 * on some windows, a roller blind) and lays the painted sky over it by Fresnel
 * reflection. Nothing is modelled behind the wall: it is still one flat plate in
 * the same static batch, and the collision box is untouched.
 *
 * Each vertex carries metres on the pane instead of a tiling UV: x runs along the
 * wall from the window's centre, y up from its sill, and the room number is packed
 * into x in steps of WINDOW_STRIDE.
 */
export const WINDOW_STRIDE=16;
/** Room behind every window, in metres; `sill` is how far its floor lies under the pane. */
export const WINDOW_ROOM={width:5.6,height:2.9,depth:3.4,sill:.65} as const;
/** Rooms are numbered 0..63, so the packed coordinate keeps millimetres in a float32. */
export const WINDOW_ROOMS=64;

export interface WindowGlassUniforms {valopracGlassSky:{value:T.Texture|null}}

/** Room number of a window, stable for its place in the world. */
export function windowRoom(x:number,y:number,z:number){
  let h=Math.imul(Math.round(x*4),73856093)^Math.imul(Math.round(y*4),19349663)^Math.imul(Math.round(z*4),83492791);
  h=Math.imul(h^h>>>15,0x2c1b3c6d);return ((h^h>>>13)>>>0)%WINDOW_ROOMS;
}
/** Writes the pane coordinates of a box-shaped window standing at a world position. */
export function writeWindowUV(geometry:T.BufferGeometry,x:number,y:number,z:number){
  const p=geometry.getAttribute('position'),n=geometry.getAttribute('normal'),uv=new Float32Array(p.count*2),room=windowRoom(x,y,z);
  geometry.computeBoundingBox();const low=geometry.boundingBox!.min.y;
  // cross(up, normal) is the direction along the wall, seen left to right from outside.
  for(let i=0;i<p.count;i++){uv[i*2]=room*WINDOW_STRIDE+p.getX(i)*n.getZ(i)-p.getZ(i)*n.getX(i);uv[i*2+1]=p.getY(i)-low;}
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
}

/** Opaque window material; `uniforms.valopracGlassSky` takes the map's painted sky once it exists. */
export function createWindowGlass(){
  const uniforms:WindowGlassUniforms={valopracGlassSky:{value:null}};
  // The colour is what Minimum's flat stand-in shows; the shader below replaces it.
  const material=new T.MeshStandardMaterial({name:'VALOPRAC window glass',color:0x5f7d88,roughness:.08,metalness:0});
  material.userData.windowGlass=true;(material as T.Material & {defines?:Record<string,unknown>}).defines={STANDARD:'',USE_UV:''};
  material.onBeforeCompile=shader=>{Object.assign(shader.uniforms,uniforms);patchWindowGlassShader(shader);};
  material.customProgramCacheKey=()=>'valopracWindowGlass';
  return {material,uniforms};
}

const f=(n:number)=>n.toFixed(3);
/** Shader text changes; exported for tests. */
export function patchWindowGlassShader(shader:{vertexShader:string;fragmentShader:string}){
  const vertex='#include <project_vertex>',color='#include <color_fragment>',emissive='#include <emissivemap_fragment>',common='#include <common>';
  if(!shader.vertexShader.includes(vertex)||!shader.fragmentShader.includes(color)||!shader.fragmentShader.includes(emissive))return false;
  shader.vertexShader=shader.vertexShader.replace(common,`${common}
varying vec3 vGlassWorld;
varying vec3 vGlassNormal;`).replace(vertex,`${vertex}
	vGlassWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
	vGlassNormal = inverseTransformDirection( transformedNormal, viewMatrix );`);
  const R=WINDOW_ROOM;
  shader.fragmentShader=shader.fragmentShader.replace(common,`${common}
varying vec3 vGlassWorld;
varying vec3 vGlassNormal;
uniform sampler2D valopracGlassSky;
float glassHash( float n ) { return fract( sin( n * 12.9898 + 4.1414 ) * 43758.5453 ); }`)
    // Glass has no diffuse colour of its own.
    .replace(color,`${color}
	diffuseColor.rgb = vec3( 0.0 );`)
    .replace(emissive,`${emissive}
	{
		vec3 glassN = normalize( vGlassNormal ), glassRay = normalize( vGlassWorld - cameraPosition );
		vec3 glassT = vec3( glassN.z, 0.0, - glassN.x );
		float glassRoom = floor( ( vUv.x + ${f(WINDOW_STRIDE/2)} ) / ${f(WINDOW_STRIDE)} );
		vec2 glassPane = vec2( vUv.x - glassRoom * ${f(WINDOW_STRIDE)}, vUv.y );
		float glassA = glassHash( glassRoom ), glassB = glassHash( glassRoom + 17.0 ), glassC = glassHash( glassRoom + 41.0 );
		// The view ray in room space: x along the wall, y up, z into the building.
		vec3 roomRay = vec3( dot( glassRay, glassT ), glassRay.y, max( 1e-3, - dot( glassRay, glassN ) ) );
		vec3 roomEye = vec3( glassPane.x, glassPane.y + ${f(R.sill)}, 0.0 );
		vec3 roomInv = 1.0 / ( abs( roomRay ) + 1e-4 );
		float toSide = ( ${f(R.width/2)} - roomEye.x * sign( roomRay.x ) ) * roomInv.x;
		float toFlat = ( roomRay.y > 0.0 ? ${f(R.height)} - roomEye.y : roomEye.y ) * roomInv.y;
		float toBack = ${f(R.depth)} * roomInv.z;
		float toHit = min( min( toSide, toFlat ), toBack );
		vec3 roomHit = roomEye + roomRay * toHit;
		// Muted wall paint per room; daylight falls off away from the window.
		vec3 roomPaint = mix( vec3( 0.30, 0.27, 0.23 ), vec3( 0.20, 0.25, 0.28 ), glassA );
		vec3 roomColor = roomPaint;
		if ( toHit == toBack ) {
			// A doorway or a shelf on the back wall, softened to the pixel size.
			float soft = max( fwidth( roomHit.x ), 0.02 );
			float at = ( glassB - 0.5 ) * 2.4, dx = abs( roomHit.x - at );
			float door = ( 1.0 - smoothstep( 0.45 - soft, 0.45 + soft, dx ) ) * ( 1.0 - smoothstep( 2.1 - soft, 2.1 + soft, roomHit.y ) );
			float shelf = ( 1.0 - smoothstep( 0.95 - soft, 0.95 + soft, dx ) ) * ( 1.0 - smoothstep( 1.5 - soft, 1.5 + soft, roomHit.y ) );
			roomColor *= mix( 1.0, 0.45, glassC > 0.5 ? door : shelf );
		} else if ( toHit == toFlat ) roomColor *= roomRay.y > 0.0 ? 1.15 : 0.5;
		else roomColor *= 0.8;
		float roomLight = 1.05 * exp( - 0.55 * max( 0.0, roomHit.z ) ) + 0.16;
		// One room in five has a ceiling light on.
		if ( glassC > 0.8 ) roomLight += 0.3;
		vec3 glassSeen = roomColor * roomLight;
		// A roller blind pulled part of the way down on two windows in five.
		if ( glassB > 0.6 ) {
			float drop = ${f(R.height)} - ( 0.55 + 1.1 * glassA ), edge = max( fwidth( roomEye.y ), 0.01 );
			float blind = smoothstep( drop - edge, drop + edge, roomEye.y );
			glassSeen = mix( glassSeen, vec3( 0.34, 0.32, 0.28 ) * 0.75, blind );
		}
		// The sky in the pane. Each leaf hangs a hair out of true, as real glass does.
		float leaf = glassRoom * 2.0 + step( 0.0, glassPane.x );
		vec3 leafN = normalize( glassN + glassT * ( glassHash( leaf ) - 0.5 ) * 0.03 + vec3( 0.0, ( glassHash( leaf + 7.0 ) - 0.5 ) * 0.03, 0.0 ) );
		vec3 mirrored = reflect( glassRay, leafN );
		vec2 skyUv = vec2( atan( mirrored.z, mirrored.x ) * 0.15915494 + 0.5, asin( clamp( mirrored.y, - 1.0, 1.0 ) ) * 0.31830989 + 0.5 );
		vec3 glassSky = textureLod( valopracGlassSky, skyUv, 1.5 ).rgb;
		// Low reflections meet the buildings opposite instead of open sky.
		glassSky *= mix( 0.30, 1.0, smoothstep( 0.10, 0.24, mirrored.y ) );
		float fresnel = 0.20 + 0.80 * pow( 1.0 - saturate( dot( - glassRay, leafN ) ), 5.0 );
		totalEmissiveRadiance = mix( glassSeen * vec3( 0.86, 0.97, 1.0 ), glassSky, fresnel );
	}`);
  return true;
}

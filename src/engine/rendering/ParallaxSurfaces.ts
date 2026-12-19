import * as THREE from 'three';
import type {VisualMaterialId} from '../../config/materials';

/**
 * VWE 8.4 Ultra: parallax occlusion mapping on masonry, concrete and plaster.
 *
 * The baked 1024/2048 px sets of these families keep their height field in the
 * normal map's alpha (tools/map-textures/bake_surfaces.py, `height: true` in the
 * manifest): 1 on a brick or stone face, 0 at the bottom of the deepest joint.
 * A material that shows such a set on Ultra gets the define VALOPRAC_POM, whose
 * value is the depth of that field in texture units (metres / metersPerTile).
 *
 * In the fragment shader the view ray is marched through the height field in
 * tangent space (5 to 12 steps, more at grazing angles), with a linear refinement
 * between the last two steps, and every map read (colour, normal, roughness)
 * uses the shifted coordinates. Joints and the gaps between stone blocks are then
 * hidden behind the faces in front of them as the view angle changes, which a
 * normal map alone cannot do. Silhouettes and collisions are unchanged.
 *
 * The march fades out between PARALLAX_FADE[0] and [1] metres from the camera, so
 * distant walls pay for one read. Materials without the define compile exactly as
 * before (every change is inside #ifdef VALOPRAC_POM).
 */
export const PARALLAX_DEPTH_METRES:Readonly<Partial<Record<VisualMaterialId,number>>>={
  brick:.024,stone:.028,'raw-concrete':.008,plaster:.005,'painted-concrete':.006,
};
export const PARALLAX_FADE=[8,18] as const;
export const PARALLAX_STEPS={min:5,max:12} as const;

/** Define value for a material, or null when it gets no parallax. */
export function parallaxDefine(family:VisualMaterialId,metersPerTile:number){
  const depth=PARALLAX_DEPTH_METRES[family];
  return depth&&metersPerTile>0?(depth/metersPerTile).toFixed(5):null;
}

const MARCH=`
#ifdef VALOPRAC_POM
	vec2 valopracPomDelta = vec2( 0.0 );
	{
		// Derivatives and the tangent frame first, outside any branch that differs between pixels.
		vec3 pomN = normalize( vNormal );
		#ifdef DOUBLE_SIDED
			pomN *= ( gl_FrontFacing ? 1.0 : - 1.0 );
		#endif
		mat3 pomTbn = getTangentFrame( - vViewPosition, pomN, vNormalMapUv );
		vec2 pomDx = dFdx( vNormalMapUv ), pomDy = dFdy( vNormalMapUv );
		vec3 pomView = normalize( vViewPosition );
		vec3 pomRay = vec3( dot( pomView, pomTbn[ 0 ] ), dot( pomView, pomTbn[ 1 ] ), dot( pomView, pomN ) );
		float pomFade = 1.0 - smoothstep( ${PARALLAX_FADE[0].toFixed(1)}, ${PARALLAX_FADE[1].toFixed(1)}, length( vViewPosition ) );
		if ( pomFade > 0.0 && pomRay.z > 0.05 ) {
			float pomSteps = floor( mix( ${PARALLAX_STEPS.max.toFixed(1)}, ${PARALLAX_STEPS.min.toFixed(1)}, pomRay.z ) );
			float pomLayer = 1.0 / pomSteps;
			vec2 pomStep = pomRay.xy / max( pomRay.z, 0.25 ) * ( VALOPRAC_POM * pomFade ) * pomLayer;
			vec2 pomUv = vNormalMapUv;
			float pomDepth = 0.0, pomSurface = 1.0 - textureGrad( normalMap, pomUv, pomDx, pomDy ).a, pomPrevious = pomSurface;
			for ( int i = 0; i < ${PARALLAX_STEPS.max}; i ++ ) {
				if ( float( i ) >= pomSteps || pomDepth >= pomSurface ) break;
				pomUv -= pomStep; pomDepth += pomLayer; pomPrevious = pomSurface;
				pomSurface = 1.0 - textureGrad( normalMap, pomUv, pomDx, pomDy ).a;
			}
			// Linear refinement between the last step above and the first below the surface.
			float pomAfter = pomSurface - pomDepth, pomBefore = pomPrevious - pomDepth + pomLayer;
			float pomWeight = clamp( pomAfter / ( pomAfter - pomBefore + 1e-5 ), 0.0, 1.0 );
			valopracPomDelta = mix( pomUv, pomUv + pomStep, pomWeight ) - vNormalMapUv;
		}
	}
#endif
`;
const UV=(name:string)=>`
#ifdef VALOPRAC_POM
	#define VALOPRAC_UV_${name} ( ${name} + valopracPomDelta )
#else
	#define VALOPRAC_UV_${name} ${name}
#endif
`;
const PATCHED='/* valoprac parallax */';
let stock:{map:string;normal:string;rough:string}|null=null;

/** Patches the shared shader chunks once. Materials without VALOPRAC_POM compile as before. */
export function installParallaxChunks(){
  const C=THREE.ShaderChunk;if(C.map_fragment.includes(PATCHED))return;
  stock??={map:C.map_fragment,normal:C.normal_fragment_maps,rough:C.roughnessmap_fragment};
  C.map_fragment=`${PATCHED}${MARCH}${UV('vMapUv')}${stock.map.replace('texture2D( map, vMapUv )','texture2D( map, VALOPRAC_UV_vMapUv )')}`;
  C.normal_fragment_maps=`${UV('vNormalMapUv')}${stock.normal.replaceAll('texture2D( normalMap, vNormalMapUv )','texture2D( normalMap, VALOPRAC_UV_vNormalMapUv )')}`;
  C.roughnessmap_fragment=`${UV('vRoughnessMapUv')}${stock.rough.replace('texture2D( roughnessMap, vRoughnessMapUv )','texture2D( roughnessMap, VALOPRAC_UV_vRoughnessMapUv )')}`;
}

import * as THREE from 'three';

/**
 * 12.63 first-person lighting rig (weapon and hands have their own scene).
 *
 * Before: one 2.4-intensity hemisphere light plus one front key. Every face
 * that pointed roughly at the camera got the same value, so the gun read as
 * flat dark-blue cards and the stock as one bright slab. Shooter viewmodels
 * are lit like product shots instead:
 *  - a warm key from above-left gives the top faces and bevels the brightest value;
 *  - a weak cool fill from the right keeps the shadow side from going black;
 *  - a rim from behind-above outlines the top edges and the barrel against the
 *    scene, which is what separates the gun from the background;
 *  - a dim hemisphere (sky above, dark below) lets faces turned down fall off,
 *    so the near stock and the underside of the receiver recede.
 * The environment map supplies the speculars on metal parts.
 */
export const VIEWMODEL_LIGHTS={
  hemisphere:{sky:0xd4e3f2,ground:0x272d31,intensity:1.05},
  key:{color:0xfff0dd,intensity:3.4,position:[-2.6,4.2,2.4] as const},
  fill:{color:0x9cbcdc,intensity:.75,position:[3.2,.6,2.6] as const},
  rim:{color:0xe6f3ff,intensity:2.6,position:[1.4,2.8,-4.2] as const},
  environment:1,
} as const;

export function viewmodelLights(){
  const L=VIEWMODEL_LIGHTS,lights:THREE.Light[]=[new THREE.HemisphereLight(L.hemisphere.sky,L.hemisphere.ground,L.hemisphere.intensity)];
  for(const [name,spec] of [['key',L.key],['fill',L.fill],['rim',L.rim]] as const){
    const light=new THREE.DirectionalLight(spec.color,spec.intensity);light.name=`viewmodel ${name} light`;
    light.position.set(spec.position[0],spec.position[1],spec.position[2]);lights.push(light);
  }
  return lights;
}

/**
 * 13.06 Minimum preset: viewmodel materials become Lambert and the weapon scene
 * loses its environment map, which on other presets supplies much of the fill.
 * Guns, knives and gloves drew at 42-55 % of their Low luminance. A strong
 * hemisphere fill stands in for the environment's irradiance. Metal colours are
 * scaled by (1 + metalLift x metalness): physically based metal has little
 * diffuse colour, so under the fill a full-colour Lambert steel part would draw
 * brighter than on Low. Values were fitted per pixel against Low renders
 * (mean luminance error 37.6 -> 17.5 over five weapons and knives).
 */
export const VIEWMODEL_MINIMUM_FILL={sky:0xffffff,ground:0x909090,intensity:5,metalLift:-.4} as const;

/** Hemisphere fill used only on Minimum (hidden otherwise). */
export function viewmodelMinimumFill(){
  const F=VIEWMODEL_MINIMUM_FILL,light=new THREE.HemisphereLight(F.sky,F.ground,F.intensity);
  light.name='viewmodel minimum fill';light.visible=false;return light;
}

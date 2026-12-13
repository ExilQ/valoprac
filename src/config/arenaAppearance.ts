import {MAP_COURSES} from './mapCourses';
import {SURFACES} from './surfaces';
import type { VisualMaterialId } from './materials';
import {hexToOklch,loadArenaTone,oklchToHex,toneColor,type ArenaTone} from './arenaTone';

export interface ArenaPalette {
 wall:number;
 skirt:number;
 trim:number;
 cover:number;
 coverPanel:number;
 floor:number;
 accent:number;
 wallFamily:VisualMaterialId;
 floorFamily:VisualMaterialId;
}
const laboratory:ArenaPalette={
 wall:0xe2e9da,skirt:0x53819a,trim:0x254353,cover:0x315c67,coverPanel:0x69adad,
 floor:0x8aa6a6,accent:0x87ead2,wallFamily:'plaster',floorFamily:'painted-concrete',
};
const utility:ArenaPalette={
 wall:0xcbd9d1,skirt:0x587379,trim:0x213947,cover:0x365865,coverPanel:0x638d9b,
 floor:0x8798a1,accent:0xf4c257,wallFamily:'painted-concrete',floorFamily:'raw-concrete',
};
const terrace:ArenaPalette={
 wall:0xebc99b,skirt:0xa56854,trim:0x5d454a,cover:0x54776e,coverPanel:0x85b6a0,
 floor:0xbc986f,accent:0xfbd290,wallFamily:'stone',floorFamily:'stone',
};
const foundry:ArenaPalette={
 wall:0xe3b598,skirt:0xac5e4f,trim:0x58434e,cover:0x4e6477,coverPanel:0x88a0ad,
 floor:0xb29c87,accent:0xf3ad65,wallFamily:'plaster',floorFamily:'raw-concrete',
};
const observatory:ArenaPalette={
 wall:0xe9e4ce,skirt:0x4a8888,trim:0x294650,cover:0x325e69,coverPanel:0x55aaa6,
 floor:0xa0a99b,accent:0xecc979,wallFamily:'plaster',floorFamily:'painted-concrete',
};

export const BAY_APPEARANCE = { facility:utility,research:laboratory,urban:foundry,courtyard:terrace };
type BayTheme=keyof typeof BAY_APPEARANCE;
const maps:Record<string,ArenaPalette>={
 range:observatory,tactical:utility,long:terrace,garage:utility,site:foundry,mid:observatory,
 tower:terrace,multi:laboratory,complex:observatory,bunny:utility,wallbang:laboratory,
};
for(const course of MAP_COURSES){
 const base=BAY_APPEARANCE[course.style], [wall,skirt,accent]=course.palette;
 // 12.57: bare steel reads near-black on a walking surface (metal has no
 // diffuse colour), so steel decks render as painted steel. Footsteps and
 // penetration still use the steel surface.
 const floorFamily=SURFACES[course.floor].visualMaterialId;
 maps[course.id]={...base,wall,skirt,coverPanel:skirt,accent,wallFamily:SURFACES[course.wall].visualMaterialId,floorFamily:floorFamily==='steel'||floorFamily==='brushed-metal'?'painted-metal':floorFamily};
}
function vividPalette(map:string,theme?:BayTheme) {
 return theme&&map==='complex'?BAY_APPEARANCE[theme]:Object.hasOwn(maps,map)?maps[map]:utility;
}

/**
 * 13.11 comfort tone: OKLab lightness band and chroma cap per palette role.
 * Before, walls sat at L .82–.95 next to a dark, saturated lower band and
 * cover (L .35–.55), so every corridor carried hard light/dark stripes right
 * where targets stand, and warm maps used near-orange walls behind the bots'
 * orange trim. Walls now stay light (the bots read by value against them),
 * the band and cover sit closer to the wall, and no surface is louder than
 * the target trim or the enemy highlight. Bands are guarded by
 * arena-comfort-1311.test.ts.
 */
type ColorRole=Exclude<keyof ArenaPalette,'wallFamily'|'floorFamily'>;
export const COMFORT_BANDS:Readonly<Record<ColorRole,{lightness:readonly [number,number];chroma:number}>>={
 wall:{lightness:[.78,.85],chroma:.035},
 floor:{lightness:[.68,.75],chroma:.03},
 cover:{lightness:[.62,.68],chroma:.04},
 coverPanel:{lightness:[.68,.74],chroma:.045},
 skirt:{lightness:[.64,.7],chroma:.045},
 trim:{lightness:[.44,.5],chroma:.03},
 accent:{lightness:[.7,.76],chroma:.09},
};
const ROLES=Object.keys(COMFORT_BANDS) as ColorRole[];
const allPalettes=()=>[...Object.values(maps),...Object.values(BAY_APPEARANCE)];
let sources:Record<ColorRole,[number,number]>|null=null;
/** Lightness each role spans across every map, so the band keeps map-to-map order. */
function sourceRanges(){
 if(!sources){sources={} as Record<ColorRole,[number,number]>;
  for(const role of ROLES){const values=allPalettes().map(palette=>hexToOklch(palette[role]).l);sources[role]=[Math.min(...values),Math.max(...values)];}}
 return sources;
}
const comfortCache=new WeakMap<ArenaPalette,ArenaPalette>();
export function comfortPalette(palette:ArenaPalette):ArenaPalette {
 let toned=comfortCache.get(palette);
 if(!toned){const range=sourceRanges();toned={...palette};
  for(const role of ROLES)toned[role]=toneColor(palette[role],range[role],COMFORT_BANDS[role].lightness,COMFORT_BANDS[role].chroma);
  comfortCache.set(palette,toned);}
 return toned;
}
export function arenaPalette(map:string,theme?:BayTheme,tone:ArenaTone=loadArenaTone()) {
 const palette=vividPalette(map,theme);
 return tone==='comfort'?comfortPalette(palette):palette;
}

/**
 * 12.21 lighting: a stronger single key light over a dimmer sky fill gives
 * readable form (VALORANT-style "one styled directional light"), while a
 * saturated zenith and clearer horizon stop the scene reading as flat pastel.
 */
export interface ArenaLight {
 zenith:number;horizon:number;sun:number;ambient:number;ground:number;fill:number;exposure:number;
 /** Hemisphere (sky/ground bounce), key sun, cool fill and reflection-probe strengths. */
 ambientIntensity:number;sunIntensity:number;fillIntensity:number;environmentIntensity:number;
 fogNear:number;fogFar:number;
}
const BASE_LIGHT={
 warm:{zenith:0x4d8bc9,horizon:0xdfe2dc,sun:0xfff4e4,ambient:0xc6d8ee,ground:0x86827c,fill:0xa9c0e6,exposure:.94,ambientIntensity:1.04,sunIntensity:3.3,fillIntensity:.4,environmentIntensity:.34,fogNear:70,fogFar:190},
 cool:{zenith:0x4f90d2,horizon:0xd2e5ee,sun:0xfff0d8,ambient:0xbfd6ec,ground:0x7f8c86,fill:0x9fc4e2,exposure:1,ambientIntensity:1.06,sunIntensity:3.35,fillIntensity:.42,environmentIntensity:.36,fogNear:70,fogFar:190},
} as const satisfies Record<string,ArenaLight>;

/**
 * 12.57 map identity. VALORANT gives every map its own sky, sun and bounce
 * colour so a screenshot tells you where you are, while values stay close
 * (no dark areas) and the single key light keeps forms readable. Each mood
 * only shifts hue and a little intensity on top of the warm/cool base; the
 * guard rails are enforced by arena-appearance tests.
 */
export const LIGHT_MOODS:Readonly<Record<string,Partial<ArenaLight>>>={
 // Golden hour over the city: amber horizon and sun, cool fill keeps shadows legible.
 sunset:{zenith:0x5a7fbf,horizon:0xf0c9a0,sun:0xffd6a8,ambient:0xdcc8bc,ground:0x8e7a6c,fill:0x9fb3e2,exposure:.98,ambientIntensity:1.14,sunIntensity:3.25},
 // Cold, bright freight yard: white-blue sky and a pale snow bounce.
 icebox:{zenith:0x6ba3d6,horizon:0xe6f0f6,sun:0xf3f7ff,ambient:0xd0e2f2,ground:0xa6b3bc,fill:0xb4d0ec,exposure:1.02,ambientIntensity:1.1},
 // Tropical noon: the deepest blue sky and a hot, slightly yellow sun.
 breeze:{zenith:0x2e84d6,horizon:0xc7e7f3,sun:0xfff1cc,ambient:0xc4dcef,ground:0x9a8f74,sunIntensity:3.5},
 // Desert: dusty warm horizon, bleached sun, sand bounce.
 bind:{zenith:0x3f86c8,horizon:0xeadcc2,sun:0xffeccc,ground:0x9a8468},
 // Highland edge: misty, cooler and closer fog.
 abyss:{zenith:0x587fae,horizon:0xc8d4de,sun:0xf6f2ea,ambient:0xc2d2e2,fogNear:55,fogFar:165},
 // Sea-level city: teal sky, aqua bounce.
 pearl:{zenith:0x3f8fb4,horizon:0xc2e2e6,ambient:0xbcdce2,ground:0x7c9290,fill:0x98ccd6,ambientIntensity:1.12},
 // Jungle temple: green bounce from the foliage.
 lotus:{horizon:0xdfe4d2,ambient:0xc8dcc8,ground:0x7f8a6c},
 // Industrial haze: a dusty warm-grey sky.
 corrode:{zenith:0x6a8db2,horizon:0xddd5c4,sun:0xffe8c8,ambient:0xcdd2d6},
 // Alpine: thin, very clear blue and a crisp white sun.
 summit:{zenith:0x3a7ed4,horizon:0xdbe9f4,sun:0xffffff,exposure:1.01},
 // Badlands: ochre dust on the horizon.
 fracture:{horizon:0xe7d4b6,sun:0xfff0d6,ground:0x93806a},
 // Neon-free night-market city at late afternoon.
 split:{zenith:0x5689c6,horizon:0xd8dfe6,sun:0xffeedc},
 // Temple courtyard: soft warm afternoon.
 haven:{horizon:0xe6dcc8,sun:0xfff0dc},
 // Italian plaza: warm stone bounce.
 ascent:{zenith:0x4a8ad0,horizon:0xe3ddd0,ground:0x8e8072},
};
export function arenaLight(map:string,tone:ArenaTone=loadArenaTone()):ArenaLight {
 const style=MAP_COURSES.find(course=>course.id===map)?.style;
 const warm=['long','site','tower'].includes(map)||style==='courtyard'||style==='urban';
 const light={...(warm?BASE_LIGHT.warm:BASE_LIGHT.cool),...(Object.hasOwn(LIGHT_MOODS,map)?LIGHT_MOODS[map]:{})};
 return tone==='comfort'?comfortLight(light):light;
}
/**
 * 13.11 comfort sky and key light: a less saturated zenith, a horizon (also the
 * fog and clear colour) below paper white, and a slightly softer sun with more
 * sky fill, so cast shadows draw lower-contrast diagonals across the walls.
 * Total light on a sunlit wall stays within a few percent; the sun disc and
 * the sun's direction are unchanged.
 */
export const COMFORT_LIGHT={skyChroma:.65,horizonLightness:.86,sunScale:.94,minSun:3.1,ambientScale:1.2} as const;
export function comfortLight(light:ArenaLight):ArenaLight {
 const zenith=hexToOklch(light.zenith),horizon=hexToOklch(light.horizon),{skyChroma}=COMFORT_LIGHT;
 return {...light,
  zenith:oklchToHex({...zenith,c:zenith.c*skyChroma}),
  horizon:oklchToHex({l:Math.min(horizon.l,COMFORT_LIGHT.horizonLightness),c:horizon.c*skyChroma,h:horizon.h}),
  // 12.57 guard rail: the sun never drops below 3.1, so form stays readable.
  sunIntensity:Math.max(COMFORT_LIGHT.minSun,light.sunIntensity*COMFORT_LIGHT.sunScale),ambientIntensity:light.ambientIntensity*COMFORT_LIGHT.ambientScale,
 };
}

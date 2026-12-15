import type {SimulationRulesId} from '../rules';
/** Physical surface table: penetration and sight. Values are original
 * training approximations, not measured game constants (valoprac
 * physical-surfaces-1.0.0). Presentation data (sounds, particles, colours)
 * stays with the game. */
export interface SurfaceDefinition {
 readonly penetrationResistance:number;readonly penetrationRetention:number;
 readonly opaque?:boolean;
 /** Sight transmission, independent of how the surface is drawn. */
 readonly blocksSight:boolean;
 /** Families used by games to pick impact effects. */
 readonly impact:'wood'|'metal'|'masonry'|'glass';
}
const s=(penetrationResistance:number,penetrationRetention:number,impact:SurfaceDefinition['impact'],opaque=false,blocksSight=true):SurfaceDefinition=>Object.freeze({penetrationResistance,penetrationRetention,blocksSight,impact,...(opaque?{opaque:true}:{})});
export const SURFACES=Object.freeze({
 thinWood:s(.8,.96,'wood'),thickWood:s(1.5,.94,'wood'),drywall:s(1.1,.95,'masonry'),
 thinMetal:s(4,.89,'metal'),thickMetal:s(7,.85,'metal'),concrete:s(9,.86,'masonry'),stone:s(11,.84,'masonry'),
 reinforced:s(Infinity,0,'metal',true),glass:s(.25,.98,'glass',false,false),breakable:s(.6,.95,'wood'),
 rawConcrete:s(9,.86,'masonry'),plaster:s(1.1,.95,'masonry'),
 // A finish does not replace its load-bearing concrete core in ballistics.
 plasteredConcrete:s(9,.86,'masonry'),brick:s(9,.86,'masonry'),
 paintedMetal:s(7,.85,'metal'),brushedMetal:s(7,.85,'metal'),steel:s(7,.85,'metal'),aluminum:s(4,.89,'metal'),
 rubber:s(1.5,.94,'wood'),plastic:s(.6,.95,'wood'),fabric:s(.6,.95,'wood'),composite:s(7,.85,'metal'),
});
export type SurfaceId=keyof typeof SURFACES;
export const SURFACE_IDS=Object.freeze(Object.keys(SURFACES) as SurfaceId[]);
/** Explicit material assignments win in every ruleset. legacy-v2 ignores the
 * newer surfaceId metadata; later rulesets use it as the authored fallback. */
export function surfaceForObstacle(obstacle:{material?:SurfaceId;surfaceId?:SurfaceId;ramp?:unknown;kind:'cover'|'wall'},rules:SimulationRulesId='materials-v3'):SurfaceId{
 if(rules==='legacy-v2')return obstacle.material??(obstacle.ramp?'reinforced':obstacle.kind==='cover'?'thickWood':'concrete');
 return obstacle.material??obstacle.surfaceId??(obstacle.ramp?'concrete':obstacle.kind==='cover'?'paintedMetal':'plasteredConcrete');
}
/** Bullet penetration classes. power is the resistance-metres a bullet can spend,
 * maxLayers the separate layers it can cross, loss the damage falloff per spent power. */
export const PENETRATION_CLASSES=Object.freeze({low:Object.freeze({power:.65,maxLayers:2,loss:.9}),medium:Object.freeze({power:1.6,maxLayers:3,loss:.8}),high:Object.freeze({power:3.3,maxLayers:4,loss:.72})});
export type PenetrationClass=keyof typeof PENETRATION_CLASSES;

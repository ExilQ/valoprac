import type {Settings,Vec3,WeaponId} from '../../engine/types';
import type {RecordedMotion} from './recordedMotion';
import type {DefenderPolicy} from './defenderPolicy';
import type {AngleSector} from '../../engine/tactical/levels';

export const SCENARIO_SCHEMA=1 as const;
export const SCENARIO_CODE_PREFIX='VP-S1.';
export const MAX_SCENARIO_BYTES=24_000;
export const MAX_SCENARIO_BOTS=12;
export const SCENARIO_ROUTE_IDS=['long-lane','close-corner','off-angle','vertical','sequential','sniper-jamb','ramp-approach',
 'split-level','tiered-rooms','crouch-cover','crossfire-bay','jump-scout','rear-flank',
 'crate-dash','cell-sweep','high-rear','knife-rear','ramp-rear'] as const;
export type ScenarioRouteId=typeof SCENARIO_ROUTE_IDS[number];
export const SCENARIO_ROUTE_TITLES:Record<ScenarioRouteId,string>={'long-lane':'깊은 회랑','close-corner':'좁은 코너 진입','off-angle':'엄폐 옆 오프앵글',vertical:'계단 위 수비각',sequential:'세 개의 분리 사선','sniper-jamb':'저격수 문틀 피킹','ramp-approach':'경사로 상단 진입','split-level':'하단 뒤 상단 경사로','tiered-rooms':'높이가 다른 두 방','crouch-cover':'낮은 엄폐 앉기 피킹','crossfire-bay':'바닥과 상단의 교차 사선','jump-scout':'상자 뒤 점프 정찰','rear-flank':'뒷문 무음 우회','crate-dash':'전방 상자 돌파','cell-sweep':'후방 통로 세 칸 소탕','high-rear':'뒷경사로 연속 처치','knife-rear':'저격수 등 뒤 칼 처치','ramp-rear':'뒷경사로 보안관 기습'};
export type ScenarioTemplate='long'|'garage'|'site'|'mid'|'tower'|'multi'|'complex';
export interface ScenarioBot {
 id:string;position:Vec3;weapon:WeaponId;movement:'hold'|'reposition';alternatives:Vec3[];motion?:RecordedMotion;
}
export interface ScenarioDefinition {
 schema:1;id:string;title:string;template:ScenarioTemplate;routeId:ScenarioRouteId;seed:number;
 player:{position:Vec3;yaw:number;pitch:number;weapon:WeaponId};bots:ScenarioBot[];
 rules:{difficulty:Settings['defenderSkill'];combatMode:Settings['combatMode'];duration:number|null;exposureLimit:number;randomSpawns:boolean;infiniteReserve:boolean;autoReload:boolean;arrival?:'after-clear';startOnEntry?:true;defenderPolicy?:DefenderPolicy;exposurePolicy:'sequential'|'crossfire'};
}
export interface ScenarioRoute {
 id:ScenarioRouteId;title:string;description:string;objective:string;template:ScenarioTemplate;route:Vec3[];spawn:Vec3;yaw:number;
 primaryBots:ScenarioBot[];difficulty:'입문'|'보통'|'고급';recommended:WeaponId;verticalMeters:number;sectorCount:number;
 /** 13.13 (C42): a route whose defenders cover the same ground starts under the crossfire rule. */
 exposurePolicy?:'crossfire';
 /** 13.13 (C49): the point the defenders hold; without it they face the player's start. */
 watch?:Vec3;
}
export interface ScenarioGeometryReport {
 routeId:ScenarioRouteId;routeSamples:number;maxSimultaneousThreats:number;newlyExposed:{index:number;bots:string[]}[];revealed:string[];spawnThreats:string[];navigationSamples:number;
}
export interface CompiledScenario {
 definition:ScenarioDefinition;
 settingsPatch:Partial<Settings>;
 sectors:AngleSector[];
 spawn:Vec3;
 yaw:number;
 pitch:number;
 weapon:WeaponId;
 entryGate:import('./entryGate').ScenarioEntryGate|null;
 route:Vec3[];
 geometry:ScenarioGeometryReport;
}
export class ScenarioError extends Error {constructor(message:string){super(message);this.name='ScenarioError';}}

// 13.48 today's challenge: one short task a day that is the same for everyone. The page plays it and the
// verification server (server/ranking) checks it, so both build the conditions from this file.
import {DEFAULT_SETTINGS} from '../config/settings';
import type {GunId,InputState,Settings} from '../engine/types';
import {CURRENT_SIMULATION_RULES,isSimulationRules,type SimulationRulesId} from '../engine/simulation/rules';
import type {SimulationOptions} from '../training/platform/SessionOptions';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_WARMUP_OPTIONS} from '../training/exercises/types';
import {taskSettings,WEAPON_TASK_VERSION} from '../training/weaponTasks/conditions';

/**
 * Number of the tasks below. Raise it with any change to one of them, or to their order: a page that knows another
 * number than the server's day asks the player to refresh instead of playing something else.
 */
export const CHALLENGE_CONDITIONS=1;
export const CHALLENGE_SECONDS=60;
/** The task is done standing: the page ignores the movement keys, and a run that left its spot by more (m) does not count. */
export const CHALLENGE_ROOM=.25;
export const standing=(input:InputState):InputState=>({...input,forward:0,strafe:0,jump:false,jumpHeld:false,jumpPresses:0});
/** Started challenges a day. */
export const CHALLENGE_ATTEMPTS=3;

export interface ChallengeTask {id:string;title:string;how:string;weapon:GunId;options:SimulationOptions;settings:Partial<Settings>}
const HEADS:Partial<Settings>={eliminationRule:'head'};
/** Played in turn, one a day. */
export const CHALLENGE_TASKS:readonly ChallengeTask[]=[
 {id:'exposure',title:'잠깐 나오는 표적',weapon:'rifleA',settings:HEADS,options:{exercise:{...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:1.1}},
  how:'표적이 1.1초 동안 나왔다가 사라집니다. 사라지기 전에 머리를 맞히세요.'},
 {id:'crossing',title:'지나가는 표적',weapon:'rifleA',settings:HEADS,options:{exercise:{...DEFAULT_WARMUP_OPTIONS,motion:'mixed'}},
  how:'표적이 멈추거나 되돌아가며 지나갑니다. 빠져나가기 전에 머리를 맞히세요.'},
 {id:'transfer',title:'소총 조준 옮기기',weapon:'rifleA',settings:taskSettings('rifle','normal'),options:{weaponTask:{version:WEAPON_TASK_VERSION,task:'rifle',weapon:'rifleA'}},
  how:'표적이 셋씩 나옵니다. 한 명을 잡으면 바로 다음 표적으로 조준을 옮기세요.'},
 {id:'wide',title:'넓게 나오는 표적',weapon:'rifleA',settings:HEADS,options:{exercise:{...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:1.3,spread:'wide'}},
  how:'표적이 좌우로 넓게 흩어져 1.3초씩 나옵니다. 크게 돌려 머리를 맞히세요.'},
 {id:'sheriff',title:'셰리프 한 발',weapon:'sheriff',settings:HEADS,options:{exercise:{...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:1.4}},
  how:'셰리프로 1.4초 동안 나오는 표적의 머리를 맞히세요. 서두르기보다 한 발씩 정확하게 쏘세요.'},
];
export const challengeTask=(id:unknown):ChallengeTask|undefined=>CHALLENGE_TASKS.find(t=>t.id===id);

/** What one day's scores are measured on. The server fixes it at midnight and it does not change until the next. */
export interface ChallengeDay {day:string;conditions:number;task:string;rules:SimulationRulesId}
export const isDay=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;

const HOUR=3_600_000,DAY=24*HOUR;
/** One day for everyone: it starts at midnight in Korea. */
const KOREA=9*HOUR;
export const challengeDay=(now:number)=>new Date(now+KOREA).toISOString().slice(0,10);
export const dayStart=(day:string)=>Date.parse(day+'T00:00:00Z')-KOREA;
export const dayEnd=(day:string)=>dayStart(day)+DAY;
export const dayBefore=(day:string)=>challengeDay(dayStart(day)-1);
export function planDay(day:string):ChallengeDay{
 const index=Math.floor(Date.parse(day+'T00:00:00Z')/DAY);
 return {day,conditions:CHALLENGE_CONDITIONS,task:CHALLENGE_TASKS[index%CHALLENGE_TASKS.length].id,rules:CURRENT_SIMULATION_RULES};
}
/** Whether this build can play that day exactly as the server will check it. */
export const canPlay=(d:ChallengeDay)=>d.conditions===CHALLENGE_CONDITIONS&&!!challengeTask(d.task)&&isSimulationRules(d.rules);

/**
 * Settings that stay the player's own: how the mouse, keys, picture and sound work. Every other setting is set by the
 * challenge, so a setting added later counts as part of the conditions until it is listed here.
 */
export const PERSONAL_SETTINGS:ReadonlySet<keyof Settings>=new Set<keyof Settings>([
 'gameplayRevision','sensitivity','degreesPerCount','dpi','adsSensitivity','scopeSensitivity25','scopeSensitivity5','adsMode','crouchMode','operatorScopeMode','operatorAutoRescope',
 'operatorZoomBinding','bindings','wheelJump','jumpBufferMs','crosshairColor','crosshairThickness','crosshairGap','crosshairLength','crosshairAdvanced','dynamicCrosshair','adsDotSize',
 'frameLimit','hudScale','hudView','practiceHud','brakingHud','footstepHud','soundMinimap','showHeadshotConfirmation','showControlHints','showPerformance','recoilAnalysis',
 'interfaceVolume','musicTrack','musicVolume','musicInTraining','firingVolume','handlingVolume','feedbackVolume','footstepVolume','volume',
 'autoGraphics','graphicsPreset','shadowQuality','textureQuality','postProcessing','ambientOcclusion','effectsQuality','premiumTheme','renderScale','antialias','dynamicResolution','framePacing',
 'engineProfiler','aspectRatio','aspectFit','botAppearance','aimTelemetry','physicsDiagnostics','botDiagnostics','penetrationDiagnostics','inputDiagnostics',
 'randomSeed',
]);
/** Every setting the challenge decides, with its value. */
export function challengeSettings(task:ChallengeTask,seed:number):Partial<Settings>{
 const fixed={...DEFAULT_SETTINGS,practiceMap:'range',drill:'none',duration:CHALLENGE_SECONDS,targetCount:1,analysisWall:false,...task.settings,seed} as Record<string,unknown>;
 return Object.fromEntries(Object.entries(fixed).filter(([key])=>!PERSONAL_SETTINGS.has(key as keyof Settings))) as Partial<Settings>;
}
const canonical=(v:unknown):string=>JSON.stringify(v,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)
 ?Object.fromEntries(Object.entries(item as object).sort(([a],[b])=>a<b?-1:1)):item)??'undefined';
export const sameValue=(a:unknown,b:unknown)=>a===b||canonical(a)===canonical(b);
/** Whether `settings` (all of them, or a change to some) leaves the challenge's conditions as they are. */
export function keepsConditions(settings:Partial<Settings>,fixed:Partial<Settings>):boolean{
 return Object.entries(settings).every(([key,value])=>PERSONAL_SETTINGS.has(key as keyof Settings)||Object.hasOwn(fixed,key)&&sameValue(value,fixed[key as keyof Settings]));
}

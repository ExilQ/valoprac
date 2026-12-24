import type {FootstepMaterial} from '../../engine/footsteps/Footsteps';
import type {GunId,Settings,Vec3} from '../../engine/types';

/** 13.38 hearing drill: saved data, the session option and the wording. Types and small helpers only, so the menu
 * can use them without loading the simulation. How a question runs is ListenSession.ts, what is asked listenPlan.ts. */
export const LISTEN_MAP='listen';
/** What the drill borrows from the settings while it runs. */
export const LISTEN_SETTINGS={practiceMap:LISTEN_MAP,drill:'none',analysisWall:false} as const satisfies Partial<Settings>;
/** Its step in today's training, beside the ids of the coach's drills. */
export const LISTEN_DRILL='listen';export const LISTEN_TITLE='소리로 위치 맞히기';
/** About how long 20 questions take. */
export const LISTEN_SECONDS=180;
export const LISTEN_STAGES=[1,2,3,4,5] as const;
export type ListenStage=typeof LISTEN_STAGES[number];
export const LISTEN_QUESTIONS=20;
/** Without `stage` the 20 questions go through all five stages, four each. */
export interface ListenOptions {readonly version:1;readonly stage?:ListenStage;}
export const isListenStage=(v:unknown):v is ListenStage=>LISTEN_STAGES.includes(v as ListenStage);

/** 1 near, 2 middle, 3 far: the number keys that answer. */
export type ListenBand=1|2|3;
/** 1 above, 2 same floor, 3 below. */
export type ListenFloor=1|2|3;
export type ListenKind='step'|'landing'|'reload';
/** Straight-line metres of each band. The gaps between them keep every answer clear-cut. */
export const LISTEN_BANDS:Readonly<Record<ListenBand,readonly [number,number]>>={1:[5,8],2:[11,14],3:[18,24]};
/** Height between two floors, in metres. */
export const LISTEN_STOREY=3.4;
export const MAX_REPLAYS=2;
/** Seconds to answer after the sound, for each person. */
export const LISTEN_ANSWER_SECONDS=10;

/** One sound as it leaves the drill, in world coordinates. */
export interface ListenSound {kind:ListenKind|'gunfire';id:number;source:number;time:number;position:Vec3;material:FootstepMaterial;weapon:GunId;}
/** Bearings in degrees, clockwise from where the player looked when the sound began. */
export interface ListenSource {
  kind:ListenKind;bearing:number;distance:number;band:ListenBand;floor:ListenFloor;
  /** What the player answered; null when time ran out first. */
  answer:{bearing:number;band:ListenBand|null;floor:ListenFloor|null}|null;
  /** Degrees between the answer and the sound. */error:number|null;
  /** The answer points at the mirror image of the sound, front for back. `error` is then measured from the mirror image. */mirrored:boolean;
}
export interface ListenResult {index:number;stage:ListenStage;/** Times the sound was played again. */replays:number;
  /** From the first sound to the last shot; null when unanswered. */seconds:number|null;
  sources:ListenSource[];points:number;}
export interface ListenRecord {version:1;stage?:ListenStage;goal:number;results:ListenResult[];}

export type ListenPhase='wait'|'listen'|'direction'|'distance'|'floor'|'reveal';
/** What the screen may know. Nothing here tells where the sound is until `result` appears. */
export interface ListenLive {index:number;goal:number;stage:ListenStage;phase:ListenPhase;
  /** Which of the people is being answered, from 1. */person:number;people:number;
  /** Seconds left to answer. */left:number;replaysLeft:number;result?:ListenResult;}

/** Which answers a stage asks for besides the direction. */
export const asksDistance=(stage:ListenStage)=>stage>=2;
export const asksFloor=(stage:ListenStage)=>stage===3;
export const peopleIn=(stage:ListenStage)=>stage===4?2:1;

export const STAGE_NAMES:Readonly<Record<ListenStage,string>>={1:'방향',2:'거리 구분',3:'위아래 층',4:'두 명',5:'총성이 섞인 상황'};
export const STAGE_NOTES:Readonly<Record<ListenStage,string>>={
  1:'한 명이 내는 소리입니다. 소리가 난 쪽을 쏘면 됩니다.',
  2:'방향을 쏜 뒤 가까운지, 중간인지, 먼지 고릅니다.',
  3:'방향과 거리에 더해 위층, 같은 층, 아래층을 고릅니다.',
  4:'서로 다른 곳에서 두 명이 소리를 냅니다. 한 명씩 방향과 거리를 답합니다. 순서는 상관없습니다.',
  5:'다른 쪽에서 총성이 나는 동안 발소리를 찾습니다. 총성은 답이 아닙니다.',
};
export const BAND_NAMES:Readonly<Record<ListenBand,string>>={1:'가까움',2:'중간',3:'멂'};
export const FLOOR_NAMES:Readonly<Record<ListenFloor,string>>={1:'위층',2:'같은 층',3:'아래층'};
export const KIND_NAMES:Readonly<Record<ListenKind,string>>={step:'발소리',landing:'착지',reload:'재장전'};

/** Degrees in -180..180. */
export function wrapDegrees(v:number){const r=((v+180)%360+360)%360-180;return r===-180?180:r;}
const SIDES=['앞','오른쪽 앞','오른쪽','오른쪽 뒤','뒤','왼쪽 뒤','왼쪽','왼쪽 앞'] as const;
export const sideName=(bearing:number)=>SIDES[Math.round((wrapDegrees(bearing)+360)%360/45)%8];

export interface ListenRate {right:number;asked:number}
export interface ListenSummary {score:number|null;answered:number;people:number;/** Mean error in degrees, answers only. */error:number|null;
  mirrored:number;band:ListenRate;floor:ListenRate;seconds:number|null;replays:number;}
const mean=(v:number[])=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null;
export function listenSummary(results:readonly ListenResult[]):ListenSummary{
  const sources=results.flatMap(r=>r.sources.map(s=>({...s,stage:r.stage}))),answered=sources.filter(s=>s.answer);
  const far=sources.filter(s=>asksDistance(s.stage)),storeys=sources.filter(s=>asksFloor(s.stage));
  return {score:mean(results.map(r=>r.points)),answered:answered.length,people:sources.length,error:mean(answered.map(s=>s.error!)),
    mirrored:answered.filter(s=>s.mirrored).length,band:{right:far.filter(s=>s.answer?.band===s.band).length,asked:far.length},
    floor:{right:storeys.filter(s=>s.answer?.floor===s.floor).length,asked:storeys.length},
    seconds:mean(results.flatMap(r=>r.seconds===null?[]:[r.seconds])),replays:results.reduce((a,r)=>a+r.replays,0)};
}

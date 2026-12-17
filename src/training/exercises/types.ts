import type {Target} from '../../engine/targets/Target';
import type {Vec3,WeaponId} from '../../engine/types';
import {LEVEL_IDS} from '../../config/tactical';
import type {Obstacle} from '../../engine/collision/environment';

export const EXERCISE_VERSION='exercises-1.0.0';
export type ExerciseKind='warmup'|'flash'|'exposure';
export interface WarmupOptions {schema:1;kind:'warmup';durationSeconds:60;
 /** 13.06: distance of the crossing lane; left out for the standard 20 m lane (earlier runs). */
 distance?:ExposureDistance;
 /** 13.06: target size; left out for the standard size (earlier runs). */
 size?:ExerciseTargetSize;
 /** 13.07: crossing speed; left out for the standard pace (earlier runs). */
 pace?:Exclude<WarmupPace,'standard'>;
 /** 13.07: 'stop' halts each crossing once (WARMUP_STOP); 13.09: 'reverse' turns back once (WARMUP_REVERSE);
  * 13.09: 'chain' stops, turns back and settles in one crossing (WARMUP_CHAIN); 'mixed' draws one of the four motions for each
  * crossing (WARMUP_MIXED); left out for a straight crossing (earlier runs).
  * 13.10: 'feint' is the chain in the other order (a chain always stopped first, so its stop was a cue for the
  * turn): it turns back on the near half (WARMUP_REVERSE's distance), turns again where the step back ends, then
  * stops once on the far half (WARMUP_STOP's hold); both points lie WARMUP_CHAIN's offsets from the middle.
  * 13.13 (C45): 'shuffle' draws one of all five motions for each crossing (WARMUP_SHUFFLE), the feint included. */
 motion?:'stop'|'reverse'|'chain'|'mixed'|'feint'|'shuffle';}
/** 13.07: every warm-up crossing ran straight across at one speed. A stopping crossing brakes once at a
 * random point within `span` metres of the lane's middle, holds for minimumSeconds-maximumSeconds and runs on,
 * like a strafe that stops to shoot. */
export type WarmupMotion='straight'|'stop'|'reverse'|'chain'|'mixed'|'feint'|'shuffle';
export const WARMUP_STOP={span:1.2,minimumSeconds:.35,maximumSeconds:.6} as const;
/** 13.09: a reversing crossing turns once at a random point within `span` metres of the lane's middle, runs back
 * minimumMeters-maximumMeters past that point (a counter-strafe), then turns again and runs on across. */
export const WARMUP_REVERSE={span:1,minimumMeters:.6,maximumMeters:1} as const;
/** 13.09: a chained crossing strings three changes together, like a strafe fight: it stops once on the near half
 * of the lane (WARMUP_STOP's hold), turns back on the far half (WARMUP_REVERSE's distance), and at the end of
 * the step back settles for minimumSettle-maximumSettle seconds (braking included, about 0.2-0.4 s standing still)
 * before running on across. Both points lie minimumOffset-maximumOffset metres from the lane's middle. */
export const WARMUP_CHAIN={minimumOffset:.2,maximumOffset:1.1,minimumSettle:.35,maximumSettle:.55} as const;
/** 13.09: a mixed run draws each crossing's motion from these, with equal chances, so the next change cannot be
 * read from the last crossing. */
export const WARMUP_MIXED=['straight','stop','reverse','chain'] as const;
/** 13.13 (C45): a mixed run never drew the feint, so a crossing that turned first never stopped after it and a stop
 * always came before any turn. A shuffled run draws each crossing's motion from all five with equal chances; the
 * mixed run keeps its draw (and its recorded checksums). */
export const WARMUP_SHUFFLE=['straight','stop','reverse','chain','feint'] as const;
/** 13.07: every warm-up crossing ran at 0.7 of the run speed (3.8 m/s). Slow crosses at 0.45 (2.4 m/s),
 * fast at the full run speed (5.4 m/s), as a full-speed strafe. Standard is EXERCISE_PROTOCOL's own value. */
export type WarmupPace='slow'|'standard'|'fast';
export const WARMUP_PACES:Readonly<Record<WarmupPace,number>>={slow:.45,standard:.7,fast:1};
export interface FlashOptions {schema:1;kind:'flash';durationSeconds:60;responseWindowSeconds:number;turnThresholdDegrees:number;
 /** 13.07: where the cue comes from; left out for the standard cue straight ahead (earlier runs). */
 cueDirection?:FlashCueDirection;}
/** front: the cue appears along the current view. side: it appears 60° to the left or right at eye height.
 * above: 40° above the view. below (13.09): 40° under the view, brought in to stay over the floor. mixed: each cue is front, left, right
 * or above at random. all (13.09): front, left, right, above or below, a fifth each. Away from the front,
 * the turn is measured away from the cue, so turning towards it does not count. */
/** 13.13 (C47): around: front, left, right, above, below or behind, a sixth each; dodge the first five and hold the cue
 * behind, which starts straight behind the view (180°) however far a dodge left it pitched. */
export type FlashCueDirection='front'|'side'|'above'|'below'|'mixed'|'all'|'behind'|'around';
/** 13.07: horizontal angle of a side cue from the view, in degrees. */
export const FLASH_SIDE_CUE_DEGREES=60;
/** 13.07: angle of an above cue over the view, in degrees (its elevation stays at or under 85°). */
export const FLASH_ABOVE_CUE_DEGREES=40;
/** 13.09: angle of a below cue under the view, in degrees (its depression stays at or under 85°). */
export const FLASH_BELOW_CUE_DEGREES=40;
/** 13.10: a cue behind the player is held, not dodged: it fails once the view turns this far (degrees) from where
 * it started, since any turn toward a flash behind only brings it into view and leaves the held angle. */
export const FLASH_BEHIND_HOLD_DEGREES=30;
/** 13.09: a below cue is drawn closer than the 6 m cue distance when it would sit lower than this
 * height (m) over the player's feet: 40° under a level view at 6 m lies 2.3 m below the floor. */
export const FLASH_BELOW_CLEARANCE_METERS=.3;
/** 13.07: lowest turn threshold for a side cue, so the view must still turn at least 20° away from it. */
export const FLASH_SIDE_MINIMUM_TURN_DEGREES=FLASH_SIDE_CUE_DEGREES+20;
/** 13.07: lowest turn threshold per cue direction: at least 20° beyond the angle a cue starts at. */
export const FLASH_MINIMUM_TURN_DEGREES:Readonly<Record<FlashCueDirection,number>>={
 front:60,side:FLASH_SIDE_MINIMUM_TURN_DEGREES,above:FLASH_ABOVE_CUE_DEGREES+20,below:FLASH_BELOW_CUE_DEGREES+20,mixed:FLASH_SIDE_MINIMUM_TURN_DEGREES,
 all:FLASH_SIDE_MINIMUM_TURN_DEGREES,behind:60,around:FLASH_SIDE_MINIMUM_TURN_DEGREES};
/** 13.06: a target shows beside the line for a short window and hides again unless eliminated. */
export interface ExposureOptions {schema:1;kind:'exposure';durationSeconds:60;exposureSeconds:number;
 /** 13.06: distance band of the shown targets; left out for the standard band (earlier runs). */
 distance?:ExposureDistance;
 /** 13.06: target size; left out for the standard size (earlier runs). */
 size?:ExerciseTargetSize;
 /** 13.07: 'wide' spreads the targets across EXPOSURE_WIDE's arc; left out for the lane (earlier runs). */
 spread?:'wide';
 /** 13.11: runs on a focused map instead of the free range: the player stands at the middle door and each
  * target shows in one of the map's three rooms (EXPOSURE_ENTRIES); left out for the free range (earlier runs). */
 map?:ExposureMap;
 /** 13.11 (C33): 'right' stands between the second and third doors, so targets show behind those two rooms; left
  * out for the first two doors (EXPOSURE_ENTRIES). Only with `map`. */
 doors?:ExposureDoors;
 /** 13.13 (C58): 'swing' runs each shown target toward the lane's middle while it shows (EXPOSURE_SWING); left out for
  * a still target (earlier runs). Only on the free range's lanes. */
 motion?:ExposureMotion;}
/** 13.13 (C58): every exposure target stood still, so none trained a shot on a player who swings out into view. */
export type ExposureMotion='still'|'swing';
/** 13.13 (C58): a swinging target shows already running at the warm-up's standard pace (0.7 of the run speed, 3.8 m/s)
 * toward the lane's middle, and turns back once it is the long strafe's span (3.1 m) from where it showed, so a window
 * over about 0.85 s ends on a step back. The range's two cover crates sit inside the standard lane, and a target that
 * runs into one stops dead, so the clearMeters stretch it runs along is moved off a crate in depth (no extra draw). */
export const EXPOSURE_SWING={speedMultiplier:.7,clearMeters:3.5} as const;
/** 13.11 (C33): which pair of a map's three doors a map exposure run stands between (EXPOSURE_ENTRIES). From either
 * pair the third room shows only a sliver 61-69 degrees aside, outside the view, so the right pair is the only way to
 * train on the third room. */
export type ExposureDoors='left'|'right';
/** 13.11: the focused tactical maps (three rooms behind three doors) an exposure run can use. */
export type ExposureMap=typeof LEVEL_IDS[number];
/** 13.11: the free range's tasks all ran on the open range, so none trained a split between two real doors. On a
 * map, the player stands at the back of the corridor (standZ) halfway between the first two doors, which open
 * 27-44 degrees to either side of the start view (inside a 103-degree view) onto rooms 6-18 m away. Targets show
 * on a grid of floor points (sampleMeters apart, clearance from walls and cover) whose head and chest heights
 * (sightHeights) can be seen from eyeHeight, behind the left or right door at random. */
export const EXPOSURE_ENTRIES={standZ:6.4,sampleMeters:.5,wallMargin:.5,clearance:.3,eyeHeight:1.64,sightHeights:[1.2,1.55]} as const;
export type ExposureSpread='lane'|'wide';
/** 13.07: the lanes keep every target within about 23 degrees of the start view (median 8-11 degrees, mean
 * jump 12-19). The wide arc shows targets up to 60 degrees either side, 7-10 m from the start, and each one
 * at least 30 degrees from the last, so every target needs a flick. It has its own distance, measured from
 * the player's start (origin). */
export const EXPOSURE_WIDE={maximumDegrees:60,minimumJumpDegrees:30,nearMeters:7,farMeters:10,origin:{x:0,z:5}} as const;
export type ExposureDistance='close'|'standard'|'long';
export type ExerciseTargetSize='small'|'standard'|'large';
/** 13.06: target scale per size (body and hitboxes together, as the free range's target size setting). */
export const EXERCISE_TARGET_SIZES:Readonly<Record<ExerciseTargetSize,number>>={small:.7,standard:1,large:1.4};
/** Lane rectangle per distance band (the player starts at z=5, so close is 8–15 m, standard 17–28 m and
 * long 26–32 m, the free range's own limit). Nearer lanes are narrower so the turn to reach a target stays
 * comparable. The standard band is the original exposure lane. */
export const EXPOSURE_DISTANCES:Readonly<Record<ExposureDistance,{nearZ:number;farZ:number;maximumX:number}>>={
 close:{nearZ:-3,farZ:-10,maximumX:4},standard:{nearZ:-12,farZ:-23,maximumX:7},long:{nearZ:-21,farZ:-27,maximumX:8}};
/** 13.06: z of the warm-up's crossing lane per band (the player starts at z=5: 10, 20 and 30 m). The crossing
 * keeps its width and speed in metres, so a near target sweeps a wider, faster angle and a far one is smaller. */
export const WARMUP_DISTANCES:Readonly<Record<ExposureDistance,number>>={close:-5,standard:-15,long:-25};
export type ExerciseOptions=WarmupOptions|FlashOptions|ExposureOptions;
export const DEFAULT_WARMUP_OPTIONS:WarmupOptions={schema:1,kind:'warmup',durationSeconds:60};
export const DEFAULT_FLASH_OPTIONS:FlashOptions={schema:1,kind:'flash',durationSeconds:60,responseWindowSeconds:.8,turnThresholdDegrees:100};
export const DEFAULT_EXPOSURE_OPTIONS:ExposureOptions={schema:1,kind:'exposure',durationSeconds:60,exposureSeconds:.9};

/** Original trainer protocol. These are not native VALORANT ability timings. */
export const EXERCISE_PROTOCOL={version:EXERCISE_VERSION,warmup:{distanceMeters:20,startX:2.9,exitX:3.05,speedMultiplier:.7,minimumGapSeconds:.35,maximumGapSeconds:.65},flash:{movementOnsetDegrees:1,minimumRestSeconds:.75,maximumRestSeconds:1.5,cueDistanceMeters:6},
 exposure:{minimumX:-7,maximumX:7,nearZ:-12,farZ:-23,minimumJumpMeters:2.5,minimumGapSeconds:.4,maximumGapSeconds:.9},nativeParityVerified:false} as const;

/** Distance and size keys, each left out at its standard value so earlier runs keep their options and replay checks. */
function extras(distance:ExposureDistance,size:ExerciseTargetSize):{distance?:ExposureDistance;size?:ExerciseTargetSize}{
 return{...(distance==='standard'?{}:{distance}),...(size==='standard'?{}:{size})};}
export class ExerciseValidationError extends Error {constructor(message:string){super(message);this.name='ExerciseValidationError';}}
export function validateExerciseOptions(raw:unknown):ExerciseOptions {
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||(Object.getPrototypeOf(raw)!==Object.prototype&&Object.getPrototypeOf(raw)!==null))throw new ExerciseValidationError('훈련 과제 설정의 형식이 올바르지 않습니다.');
 const o=raw as Record<string,unknown>;
 const base=['schema','kind','durationSeconds'];
 const keys=o.kind==='flash'?[...base,'responseWindowSeconds','turnThresholdDegrees','cueDirection']
  :o.kind==='exposure'?[...base,'exposureSeconds','distance','size','spread','map','doors','motion']:[...base,'distance','size','pace','motion'];
 const known=o.kind==='warmup'||o.kind==='flash'||o.kind==='exposure';
 if(Object.keys(o).some(k=>!keys.includes(k))||o.schema!==1||o.durationSeconds!==60||!known)throw new ExerciseValidationError('지원하는 1분 훈련 설정 버전과 종류를 사용하세요.');
 if(o.kind==='warmup'||o.kind==='exposure'){
  // The standard band is stored without the key, so earlier runs keep their options and replay checks.
  const distance=o.distance===undefined?'standard':o.distance;
  if(typeof distance!=='string'||!Object.hasOwn(EXPOSURE_DISTANCES,distance))throw new ExerciseValidationError('표적 거리는 가까이·기본·멀리 중 하나여야 합니다.');
  const size=o.size===undefined?'standard':o.size;
  if(typeof size!=='string'||!Object.hasOwn(EXERCISE_TARGET_SIZES,size))throw new ExerciseValidationError('표적 크기는 작게·기본·크게 중 하나여야 합니다.');
  if(o.kind==='warmup'){const pace=o.pace===undefined?'standard':o.pace;
   if(typeof pace!=='string'||!Object.hasOwn(WARMUP_PACES,pace))throw new ExerciseValidationError('표적 속도는 느리게·기본·빠르게 중 하나여야 합니다.');
   const motion=o.motion===undefined?'straight':o.motion;
   if(motion!=='straight'&&motion!=='stop'&&motion!=='reverse'&&motion!=='chain'&&motion!=='mixed'&&motion!=='feint'&&motion!=='shuffle')
    throw new ExerciseValidationError('표적 움직임은 그대로·한 번 멈춤·한 번 되돌아감·멈춤과 되돌아감 연속·섞어서·되돌아감과 멈춤 연속·모두 섞어서 중 하나여야 합니다.');
   return{...DEFAULT_WARMUP_OPTIONS,...extras(distance as ExposureDistance,size as ExerciseTargetSize),...(pace==='standard'?{}:{pace:pace as 'slow'|'fast'}),
    ...(motion==='straight'?{}:{motion})};}}
 if(o.kind==='exposure'){const window=o.exposureSeconds??DEFAULT_EXPOSURE_OPTIONS.exposureSeconds;
  if(typeof window!=='number'||!Number.isFinite(window)||window<.4||window>1.6)throw new ExerciseValidationError('노출 시간은 0.4–1.6초여야 합니다.');
  // The lane is stored without the key; the wide arc has its own distance, so it takes no distance band.
  const spread=o.spread===undefined?'lane':o.spread;
  if(spread!=='lane'&&spread!=='wide')throw new ExerciseValidationError('표적 배치는 사선·넓게 중 하나여야 합니다.');
  if(spread==='wide'&&(o.distance??'standard')!=='standard')throw new ExerciseValidationError('넓은 배치는 자체 거리(7–10m)를 쓰므로 거리 옵션과 함께 쓸 수 없습니다.');
  // A map run has its own distances (the map's rooms), so it takes neither a distance band nor the wide arc.
  if(o.map!==undefined&&(typeof o.map!=='string'||!(LEVEL_IDS as readonly string[]).includes(o.map)))throw new ExerciseValidationError('훈련 장소는 사격장 또는 집중 전술 맵 중 하나여야 합니다.');
  if(o.map!==undefined&&(spread==='wide'||(o.distance??'standard')!=='standard'))
   throw new ExerciseValidationError('맵 입구 배치는 맵의 방 거리를 쓰므로 넓은 배치·거리 옵션과 함께 쓸 수 없습니다.');
  // The first two doors are stored without the key, so C32's map runs keep their options and replay checks.
  if(o.doors!==undefined&&(o.doors!=='right'||o.map===undefined))throw new ExerciseValidationError('문 위치는 집중 전술 맵에서 오른쪽 두 문만 고를 수 있습니다.');
  // A still target is stored without the key, so earlier runs keep their options and replay checks.
  const motion=o.motion===undefined?'still':o.motion;
  if(motion!=='still'&&(motion!=='swing'||spread==='wide'||o.map!==undefined))
   throw new ExerciseValidationError('움직이는 노출 표적은 사격장 사선에서만 고를 수 있습니다.');
  return{schema:1,kind:'exposure',durationSeconds:60,exposureSeconds:window,...extras((o.distance??'standard') as ExposureDistance,(o.size??'standard') as ExerciseTargetSize),
   ...(spread==='wide'?{spread}:{}),...(o.map===undefined?{}:{map:o.map as ExposureMap}),
   ...(o.doors===undefined?{}:{doors:'right' as const}),...(motion==='swing'?{motion}:{})};}
 const response=o.responseWindowSeconds??DEFAULT_FLASH_OPTIONS.responseWindowSeconds,turn=o.turnThresholdDegrees??DEFAULT_FLASH_OPTIONS.turnThresholdDegrees;
 if(typeof response!=='number'||!Number.isFinite(response)||response<.25||response>1.5||typeof turn!=='number'||!Number.isFinite(turn)||turn<60||turn>150)throw new ExerciseValidationError('반응 창은 0.25–1.5초, 회전 기준은 60–150도여야 합니다.');
 // The front cue is stored without the key, so earlier runs keep their options and replay checks.
 const cue=o.cueDirection??'front';
 if(typeof cue!=='string'||!Object.hasOwn(FLASH_MINIMUM_TURN_DEGREES,cue))throw new ExerciseValidationError('신호 방향은 정면·측면·위쪽·아래쪽·무작위·전체 무작위·앞뒤 판단·전방위 중 하나여야 합니다.');
 if(turn<FLASH_MINIMUM_TURN_DEGREES[cue as FlashCueDirection])throw new ExerciseValidationError('측면·무작위 신호의 회전 기준은 80–150도여야 합니다.');
 return{schema:1,kind:'flash',durationSeconds:60,responseWindowSeconds:response,turnThresholdDegrees:turn,...(cue==='front'?{}:{cueDirection:cue as FlashCueDirection})};
}

export interface ExerciseContext {
 time:number;ticks:number;targets:Target[];
 movement:{position:Vec3;eyeHeight:number};viewYaw:number;viewPitch:number;
 /** 13.13 (C58): the place's obstacles (the Simulation's own), read only to keep a swinging target's run clear. */
 obstacles?:readonly Obstacle[];
 stats:{eliminations:number;shots:number;heads:number;bodies:number;limbs:number};
}
export interface FlashCue {
 id:number;cueTime:number;deadline:number;source:Vec3;initialDirection:Vec3;
 /** 13.07: direction from the eye to a side cue (left out for a front cue, whose source lies along initialDirection).
  * maximumTurnDegrees and the threshold are then measured from this direction. */
 sourceDirection?:Vec3;
 /** 13.10: a cue behind the player (the front-and-behind setting) is held: it succeeds when the view stays within
  * FLASH_BEHIND_HOLD_DEGREES of its start until the deadline. maximumTurnDegrees is then the turn from the start, and
  * completionTime the moment a failed hold turned past the limit. Held cues stay out of the turn timings. */
 hold?:true;
 movementOnset:number|null;maximumTurnDegrees:number;completionTime:number|null;
 success:boolean|null;
}
export interface WarmupReport {appearances:number;
  escaped:number;
  eliminations:number;
  shots:number;
  hits:number;
  headshots:number;
  hitAccuracy:number;
  firstTargetAt:number|null;
  targetActive:boolean;
  nextTargetAt:number|null;}
export interface FlashReport {cues:number;successes:number;failures:number;successRate:number;meanOnsetSeconds:number|null;meanCompletionSeconds:number|null;events:FlashCue[];active:FlashCue|null;}
export interface ExposureReport {appearances:number;eliminations:number;escaped:number;shots:number;hits:number;headshots:number;hitAccuracy:number;
 meanKillSeconds:number|null;fastestKillSeconds:number|null;killSeconds:number[];targetActive:boolean;}
export interface ExerciseReport {
 schema:1;version:string;kind:ExerciseKind;durationSeconds:60;elapsedSeconds:number;completed:boolean;score:number;
 warmup?:WarmupReport;flash?:FlashReport;exposure?:ExposureReport;
}
export interface ExercisePersonalBest {schema:1;protocol:string;kind:ExerciseKind;weapon:WeaponId;physics:string;score:number;recordedAt:number;}

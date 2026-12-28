export type AspectRatio='native'|'16:9'|'4:3';
export type AspectFit='letterbox'|'stretch';
import type {MusicChoice} from './audio/music/composition';
import type {BotMovementChoice} from './tactical/botMovementStyles';
export type Mode = 'precision' | 'braking' | 'spray' | 'tracking' | 'free';
/** Firearms carried by the player and by defenders. */
export type LegacyGunId = 'rifleA' | 'rifleB' | 'sheriff' | 'operator';
/** 13.01: every VALORANT firearm (see config/arsenal). */
export type GunId = LegacyGunId | import('../config/arsenal').ArsenalId;
/** The five items recorded before 13.01. */
export type LegacyWeaponId = LegacyGunId | 'knife';
/** Everything the player can equip: slot 1 primary, slot 2 sidearm, slot 3 knife. */
export type WeaponId = GunId | 'knife';
/** One knife attack, emitted for audio and the viewmodel. Not a ShotEvent: it
 * never enters accuracy, recoil or braking statistics. */
export interface MeleeEvent {serial:number;
  timestamp:number;
  kind:'slash'|'stab';
  hit:HitZone;
  targetId:number|null;
  damage:number;
  killed:boolean;
  impact:{x:number;y:number;z:number}|null;
  lifeGeneration:number;}
export type KnifeSkinId = 'field'|'tanto'|'karambit'|'kunai'|'aether'|'obsidian';
export type HoldProgram='learn'|'match'|'fast'|'weak'|'double';
export type PracticeMap=import('../config/mapCourses').CourseId|'range'|'tactical'|'long'|'garage'|'site'|'mid'|'tower'|'multi'|'complex'|'bunny'|'wallbang'|'listen';
export type Drill='none'|'tapAD'|'tapDA'|'release'|'wide'|'repeat'|'stopMoving'|'corner'|'vertical'|'mixed'|'moving'|'bunny'|'wallbang';
export type Behavior = 'stationary' | 'strafe' | 'random' | 'stopGo' | 'crouch' | 'peek' | 'appearing'|'short'|'long'|'reactive'|'wide'|'mixed';
export type HitZone = 'head' | 'torso' | 'arm' | 'leg' | 'wall' | 'miss';
export interface Vec3 { x: number; y: number; z: number }
export interface InputState { forward: number;
  strafe: number;
  movementYaw?:number;
  walk: boolean;
  crouch: boolean;
  jump: boolean;
  jumpHeld?:boolean;
  jumpPresses?:number;
  jumpRequestedAt?:number;
  fire: boolean;
  ads: boolean;
  reload: boolean;
  firePresses?: number;
  scopePresses?:number;
  zoomPresses?:number;
  /** 13.46: the key that switches the beacon off is down. Only in site rounds. */
  use?:true;
  scopeHeld?:boolean }
export const emptyInput = (): InputState => ({forward:0, strafe:0, walk:false, crouch:false, jump:false,jumpHeld:false,jumpPresses:0, fire:false, ads:false, reload:false, firePresses:0,scopePresses:0,
  zoomPresses:0,scopeHeld:false});
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
/** Graphics preset: 'minimum' (12.45) is a performance-only tier with flat
 * lit materials; every other preset maps 1:1 to a Quality. */
export type GraphicsPreset = 'minimum' | Quality;
export const BINDING_ACTIONS = ['forward','backward','left','right','walk','crouch','jump','reload','weapons'] as const;
export type Bindings = Record<typeof BINDING_ACTIONS[number],string>;
export interface WeaponTotals { shots:number; hits:number; heads:number; recoilSquared:number; spreadSum:number }
export type PeekScenario='free'|'wide'|'shoulder'|'jiggle'|'crouch'|'jump'|'vertical'|'slicing'|'operator'|'mixed';
export type HudView='focus'|'basic'|'analysis'|'custom';
export interface Settings {
  movementTools:import('../training/movementTools/types').MovementToolsSettings;
  movementPhysics:'valorant'|'counterStrike';csMovementPreset:'cs2'|'sourceClassic';physicsDiagnostics:boolean;wheelJump:'off'|'up'|'down';
  combatMode:'learning'|'gunfight'|'exposure';
  defenderSkill:'beginner'|'normal'|'advanced'|'expert';
  /** 13.42: the duel bot follows the player's results instead of the chosen skill. */
  defenderAuto:boolean;
  defenderAimSpeed:number;
  defenderAimAcceleration:number;
  defenderStability:number;
  defenderFirstShotError:number;
  defenderRecoilControl:number;
  defenderTactics:number;
  botDiagnostics:boolean;
  jumpBufferMs:number;
  penetrationDiagnostics:boolean;
  peekingTimed:boolean;
  operatorScopeMode:'hold'|'toggle';
  operatorAutoRescope:boolean;
  operatorZoomBinding:string;
  peekScenario:PeekScenario;
  defenderWeapon:GunId|'mixed';
  defenderReaction:number;
  defenderAccuracy:number;
  defenderReposition:number;
  randomDefenders:boolean;
  gameplayRevision:number;aimTelemetry:boolean;
  practiceMap:PracticeMap;
  drill:Drill;
  crouchMode:'hold'|'toggle';
  inputDiagnostics:boolean;
  adsDotSize:number;
  botDifficulty:'easy'|'normal'|'hard';
  exposureEnabled:boolean;
  exposureLimit:number;
  exposureMode:'continuous'|'persistent';
  footstepHud:boolean;
  soundMinimap:boolean;
  footstepVolume:number;
  stepPerMeter:number;
  stepWalkingGain:number;
  stepWalkingDecay:number;
  stepStationaryDecay:number;
  stepStationaryVelocity:number;
  stepStationaryDelay:number;
  stepAudibleVelocity:number;
  stepThreshold:number;
  stepGraceDistance:number;
  stepHearingRadius:number;

  frameLimit:number; hudScale:number; showHeadshotConfirmation:boolean; showControlHints:boolean; interfaceVolume:number;
  /** Menu music (12.38): track, own volume, and whether it keeps playing in training. */
  musicTrack:MusicChoice; musicVolume:number; musicInTraining:boolean;
  /** 12.40: bot finish (appearance only) and bot movement style. */
  botAppearance:'trainingBot'|'agent'; botMovement:BotMovementChoice;
  adsSensitivity:number;scopeSensitivity25:number;scopeSensitivity5:number;autoGraphics:boolean; adsMode:'hold'|'toggle'; bindings:Bindings;
  graphicsPreset:GraphicsPreset; shadowQuality:Quality|'off'; textureQuality:Quality; postProcessing:boolean; ambientOcclusion:boolean; effectsQuality:Quality; premiumTheme:boolean;
  firingVolume:number; handlingVolume:number; feedbackVolume:number;
  targetCount:number; targetSize:number; targetSpeed:number; targetDistance:number; spawnInterval:number;
  eliminationRule:'head'|'any'|'damage';
  infiniteReserve:boolean;
  autoReload:boolean;
  infiniteMagazine:boolean;
  botRespawn:boolean;
  botRespawnDelay:number;
  /** Which readouts the training screen shows (src/ui/hudView.ts). Presentation only. */
  hudView:HudView;
  practiceHud:boolean;
  recoilAnalysis:boolean;
  analysisWall:boolean;

  sensitivity: number; degreesPerCount: number; dpi: number; fov: number; duration: number; seed: number;
  /** 13.13: each training draws a new seed; off replays `seed` every time. */
  randomSeed:boolean;
  crosshairColor: string; crosshairThickness: number; crosshairGap: number; crosshairLength: number;
  crosshairAdvanced:import('../config/crosshair').CrosshairAdvanced;
  dynamicCrosshair: boolean; brakingHud: boolean; idealCompensation: boolean; volume: number;
  renderScale: number; antialias: boolean; showPerformance: boolean;
  /** VWE 1: per-phase CPU and GPU timing overlay (off by default). */
  engineProfiler: boolean;
  /** VWE 1 phase 2: Low to Ultra lower the render resolution when measured GPU time cannot keep up with the display. Presentation only. */
  dynamicResolution: boolean;
  /** VWE 1 phase 2: skip drawing a frame while the GPU is still busy with the previous one, so the next frame uses newer input. Presentation only. */
  framePacing: boolean; behavior: Behavior;
  /** 12.58 screen aspect: the window's own, or a fixed 16:9 / 4:3 picture. */
  aspectRatio: AspectRatio;
  /** How a fixed aspect fills the window: black bars, or stretched to full width (CS-style "stretched"). */
  aspectFit: AspectFit;
  /** 13.25: the side the hold-practice bot comes from, as the player sees it. */
  holdSide: 'left'|'right';
  /** Hold practice: how the session is run, how many rounds it has (0: until the player stops), and a bot that follows the player's level. */
  holdProgram: HoldProgram;holdRounds: number;holdAdaptive: boolean;
}
/** 13.25: where one pellet flew, for tracers and impacts (never saved). `burst` marks an air-burst canister up to its detonation. */
export interface PelletTrace {from:Vec3;to:Vec3;hit:ShotEvent['hit'];segments:import('./collision/Ballistics').PenetrationSegment[];stop?:string;burst?:true;}
export interface ShotEvent {
  targetPoseSource?:'rendered-frame'|'simulation';renderedFrameTime?:number;inputTime?:number;
  penetrationSegments?:import('./collision/Ballistics').PenetrationSegment[];penetrationStop?:string;lifeGeneration?:number;
  /** 13.01 multi-pellet shots (shotguns, Classic and Bucky alternate fire). */
  pellets?:{count:number;hits:number;targets:number;alt?:'pellets'|'airburst'};
  timestamp: number;
  weapon: GunId;
  damage?:number;
  ads?:boolean;
  scopeZoom?:number;
  recoveryUntil?:number;
  penetratedLayers?:number;
  accuracyState?:string;
  horizontalDirection?:number;
  shotIndex: number;
  magazineShot: number;
  firstShot: boolean;
  position: Vec3; velocity: Vec3; direction: Vec3; aim: {yaw:number;pitch:number};
  recoil: {pitch:number;yaw:number}; spread: {base:number;movement:number;bloom:number;air:number;landing?:number;total:number;x:number;y:number};
  hit: HitZone; impact: Vec3; targetId: number | null; targetPosition: Vec3 | null; targetState: Behavior | null;
  targetGeneration: number | null; playerCompensation: {pitch:number;yaw:number};
  adsTransition?:number; targetElevation?:number; stoppedFor?:number; accurate: boolean; releaseTime: number | null; thresholdDelta: number | null;
  brakingKind: 'neutral' | 'opposite' | null; initialSpeed: number | null; brakingDuration: number | null; decelerationDuration: number | null;
  movementDirection: {x:number;z:number}; angularError: number | null;
  /** 13.20: eye and the head `angularError` was measured to (the hit target, or the nearest head on a miss). */
  aimReference?: {head:Vec3;eye:Vec3};
}
export interface KillEvent {timestamp:number;targetId:number;generation:number;elapsed:number;firstShot:boolean}
export interface DirectionResponse {targetId:number;changeTime:number;latency:number}
export interface SessionData {
  /** 13.10 real-time 1:1 against another player (the duel record holds the rounds). */
  versus?:import('../versus/report').VersusReport;
  sessionOptions?:import('../training/platform/SessionOptions').SimulationOptions;
  exercise?:import('../training/exercises/types').ExerciseReport;
  /** What a weapon task measured. */
  weaponTask?:import('../training/weaponTasks/WeaponTaskRun').WeaponTaskReport;
  movementPractice?:import('../training/movementTools/types').MovementPracticeSnapshot;
  replay?:import('./replay/types').ReplayRecording;
  replayIssue?:string;
  landings?:{events:number;recent:import('./footsteps/Landings').LandingSoundEvent[]};
  physics?:{version:string;rules?:import('./simulation/rules').SimulationRulesId;materialPhysicsVersion?:string;current:ReturnType<import('./movement/Movement').Movement['physicsSnapshot']>;
    transitions:{time:number;profile:string;preset:string|null}[]};
  movement?:ReturnType<import('./movement/Movement').Movement['hopSnapshot']>;
  footsteps?:{events:number;botHeardEvents:number;finalAccumulation:number;recent:import('./footsteps/Footsteps').FootstepEvent[]};

  operator?:{scopedShots:number;scopedHits:number;unscopedShots:number;unscopedHits:number;holdingSeconds:number;scopeTransitions:number;recoverySamples:number;recoverySum:number;
    highGroundShots:number;highGroundHits:number;missedRecoverySeconds:number;};
  peeking?:import('./tactical/DefenderAI').PeekReport;
  /** 12.53 1:1 duel rounds and contacts. */
  duel?:import('../training/duel/duel').DuelRecord;
  /** 13.23 hold practice rounds. */
  hold?:import('../training/hold/holdTypes').HoldRecord;
  /** 13.45 clutch rounds. */
  clutch?:import('../training/clutch/clutchTypes').ClutchRecord;
  /** 13.46 site rounds. */
  site?:import('../training/site/siteTypes').SiteRecord;
  /** 13.47 rounds with smoke or flashes. */
  smoke?:import('../training/smoke/smokeTypes').SmokeRecord;
  /** Deathmatch: every life of the session. */
  deathmatch?:import('../training/deathmatch/deathmatchTypes').DeathmatchRecord;
  /** 13.38 hearing drill answers. */
  listen?:import('../training/listen/listenTypes').ListenRecord;
  /** 13.42 adaptive bot: how its difficulty moved, and where the next session starts. */
  adaptive?:import('../training/adaptive/adaptive').AdaptiveRecord;
  tactical?:{clears:number;deaths:number;maxExposure:number;lastDeath:import('./tactical/Exposure').ExposureDeath|null};
  drill?:import('../training/modes/TapDrill').DrillStats;
  runtime?:'browser'|'unreal';streamEvidence?:{schema:1;session:string;epoch:number;processedThrough:number;lastSequence:number;lostEvents:number;detailsComplete:boolean;endedNormally:boolean;};
  id: string; createdAt: number; mode: Mode; weapon: WeaponId; duration: number; seed: number; settings: Settings;
  shots: ShotEvent[]; kills: KillEvent[]; reactions: DirectionResponse[];
  tracking: {samples:number;onHead:number;errorSquared:number}; summary: SessionSummary; weaponTotals?:Record<'rifleA'|'rifleB'|'sheriff',WeaponTotals>&Partial<Record<GunId,WeaponTotals>>;
    detailLimit?:number;
}
export interface SessionSummary {
  shots:number; heads:number; bodies:number; limbs:number; misses:number; eliminations:number;
  headshotAccuracy:number; hitAccuracy:number; missRate:number; firstShotAccuracy:number; firstShotHeadshot:number;
  averageEliminationTime:number;
  earlyShots:number;
  brakingSamples:number;
  averageBrakeDuration:number;
  averageDecelerationDuration:number;
  brakingMeasuredSamples:number;
  brakingTimingSamples:number;
  decelerationSamples:number;
  averageShotSpeed:number; averageThresholdDelta:number; brakingConsistency:number;
  neutral:{count:number;duration:number;delta:number;headshotRate:number}; opposite:{count:number;duration:number;delta:number;headshotRate:number};
  spray:{count:number;centerX:number;centerY:number;width:number;height:number;meanRadius:number;stability:number;angularRms:number;consistency:number|null};
  reactionTimes:number[]; trackingAccuracy:number; trackingRms:number;
}

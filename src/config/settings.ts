import {HOLD_PROGRAMS,HOLD_ROUND_GOALS} from '../training/hold/holdTypes';
import {courseFor} from './mapCourses';
import {MUSIC_TRACK_IDS,type MusicTrackId} from '../engine/audio/music/composition';
import {BOT_MOVEMENT_STYLE_IDS,type BotMovementStyleId} from '../engine/tactical/botMovementStyles';
import {defaultMovementTools,sanitizeMovementTools} from '../training/movementTools/types';
import type { Settings, Quality, GraphicsPreset } from '../engine/types';
import {defaultCrosshairAdvanced,sanitizeCrosshairAdvanced} from './crosshair';
export const CURRENT_SETTINGS_REVISION=2;
export const DEFAULT_SETTINGS: Settings = {
  movementTools:defaultMovementTools(),
  movementPhysics:'valorant',csMovementPreset:'cs2',physicsDiagnostics:false,wheelJump:'off',
  combatMode:'gunfight',defenderSkill:'normal',defenderAuto:true,defenderAimSpeed:180,defenderAimAcceleration:1200,defenderStability:.7,defenderFirstShotError:.8,defenderRecoilControl:.6,defenderTactics:.55,botDiagnostics:false,jumpBufferMs:80,penetrationDiagnostics:false,
  gameplayRevision:CURRENT_SETTINGS_REVISION,aimTelemetry:true,peekingTimed:false,operatorScopeMode:'toggle',operatorAutoRescope:false,operatorZoomBinding:'KeyV',peekScenario:'free',defenderWeapon:'mixed',defenderReaction:.42,defenderAccuracy:.75,defenderReposition:.45,randomDefenders:true,
  practiceMap:'range',drill:'none',crouchMode:'hold',inputDiagnostics:false,adsDotSize:2,botDifficulty:'normal',exposureEnabled:true,exposureLimit:3,exposureMode:'continuous',footstepHud:true,soundMinimap:true,footstepVolume:.7,
  stepPerMeter:.625,stepWalkingGain:0,stepWalkingDecay:.02,stepStationaryDecay:3.5,stepStationaryVelocity:.035,stepStationaryDelay:.12,stepAudibleVelocity:2.7,stepThreshold:1,stepGraceDistance:.2,stepHearingRadius:20,

  frameLimit:0,hudScale:1,showHeadshotConfirmation:true,showControlHints:true,interfaceVolume:0.2,musicTrack:'nightRange',musicVolume:0.55,musicInTraining:false,botAppearance:'trainingBot',botMovement:'off',
  adsSensitivity:1,scopeSensitivity25:1,scopeSensitivity5:1,autoGraphics:true,adsMode:'toggle',bindings:{forward:'KeyW',backward:'KeyS',left:'KeyA',right:'KeyD',walk:'ShiftLeft',crouch:'KeyC',jump:'Space',reload:'KeyR',weapons:'KeyB'},
  graphicsPreset:'medium',shadowQuality:'medium',textureQuality:'medium',postProcessing:true,ambientOcclusion:false,effectsQuality:'medium',premiumTheme:true,
  firingVolume:0.85,handlingVolume:0.65,feedbackVolume:0.7,
  targetCount:5,targetSize:1,targetSpeed:1,targetDistance:20,spawnInterval:0.6,eliminationRule:'head',infiniteReserve:true,autoReload:true,infiniteMagazine:false,botRespawn:true,botRespawnDelay:3,hudView:'basic',practiceHud:true,recoilAnalysis:false,analysisWall:false,
  sensitivity:0.35,degreesPerCount:0.07,dpi:800,fov:103,duration:60,seed:1947,randomSeed:true,
  crosshairColor:'#e8fcf3',crosshairThickness:2,crosshairGap:5,crosshairLength:7,
  crosshairAdvanced:defaultCrosshairAdvanced(),
  dynamicCrosshair:true,brakingHud:true,idealCompensation:false,volume:0.35,
  renderScale:1,antialias:true,showPerformance:true,engineProfiler:false,dynamicResolution:true,framePacing:true,aspectRatio:'native',aspectFit:'letterbox',holdSide:'left',
  holdProgram:'match',holdRounds:20,holdAdaptive:true,behavior:'random'
};
const storedRevision=(o:Record<string,unknown>)=>typeof o.gameplayRevision==='number'&&Number.isSafeInteger(o.gameplayRevision)&&o.gameplayRevision>=0?o.gameplayRevision:0;
/** Keys an action binding may use. The settings panel checks the same rule, so
 * a key it accepts always survives sanitizing and is never dropped silently. */
const BINDABLE_KEY=/^(Key[A-Z]|Digit[05-9]|Space|ShiftLeft|ShiftRight|ControlLeft|ControlRight|AltLeft|AltRight|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/;
export function isBindableKey(code:unknown):code is string{return typeof code==='string'&&BINDABLE_KEY.test(code);}
export function sanitizeSettings(raw: unknown): Settings {
  const s={...DEFAULT_SETTINGS,bindings:{...DEFAULT_SETTINGS.bindings},crosshairAdvanced:defaultCrosshairAdvanced(),movementTools:defaultMovementTools()}; if(!raw || typeof raw!=='object')return s;
  const o=raw as Record<string,unknown>,revision=storedRevision(o);
  // A future client may already have written a newer revision. Never turn that
  // profile back into an old migration candidate when saving supported fields.
  s.gameplayRevision=Math.max(CURRENT_SETTINGS_REVISION,revision);
  if(typeof o.frameLimit==='number'&&[0,60,120,144,165,240].includes(o.frameLimit))s.frameLimit=o.frameLimit;
  if(typeof o.hudScale==='number'&&Number.isFinite(o.hudScale))s.hudScale=Math.max(0.75,Math.min(1.25,o.hudScale));
  if(typeof o.interfaceVolume==='number'&&Number.isFinite(o.interfaceVolume))s.interfaceVolume=Math.max(0,Math.min(1,o.interfaceVolume));
  for(const k of ['showHeadshotConfirmation','showControlHints'] as const)if(typeof o[k]==='boolean')s[k]=o[k];
  const ranges:Partial<Record<keyof Settings,[number,number]>>={defenderAimSpeed:[30,480],defenderAimAcceleration:[100,4000],defenderStability:[.1,.98],defenderFirstShotError:[.05,4],defenderRecoilControl:[0,.98],defenderTactics:[0,1],jumpBufferMs:[0,140],defenderReaction:[.15,1.5],defenderAccuracy:[.1,.98],defenderReposition:[0,1],adsDotSize:[1,4],exposureLimit:[.5,5],footstepVolume:[0,1],musicVolume:[0,1],stepPerMeter:[.1,4],stepWalkingGain:[0,.5],stepWalkingDecay:[0,.1],stepStationaryDecay:[.2,4],stepStationaryVelocity:[.001,.1],stepStationaryDelay:[0,.5],stepAudibleVelocity:[2.6,4],stepThreshold:[.5,1],stepGraceDistance:[0,1],stepHearingRadius:[5,40],sensitivity:[0.01,5],degreesPerCount:[0.005,0.3],dpi:[100,32000],fov:[60,120],duration:[15,600],seed:[1,2147483647],crosshairThickness:[1,6],crosshairGap:[0,20],crosshairLength:[0,20],volume:[0,1],renderScale:[0.5,1.5],adsSensitivity:[0.1,2],scopeSensitivity25:[0.1,2],scopeSensitivity5:[0.1,2],firingVolume:[0,1],handlingVolume:[0,1],feedbackVolume:[0,1],targetCount:[1,12],targetSize:[0.5,2],targetSpeed:[0,1],targetDistance:[5,32],spawnInterval:[0.1,10],botRespawnDelay:[.5,10]};
  for(const [k,range] of Object.entries(ranges)){const v=o[k];if(typeof v==='number'&&Number.isFinite(v))(s as unknown as Record<string,unknown>)[k]=Math.min(range[1],Math.max(range[0],v));}
  // Preserve the former shared scoped preference when new independent fields
  // were absent; explicit new per-zoom values always win.
  if(typeof o.scopeSensitivity25!=='number'||!Number.isFinite(o.scopeSensitivity25))s.scopeSensitivity25=s.adsSensitivity;
  if(typeof o.scopeSensitivity5!=='number'||!Number.isFinite(o.scopeSensitivity5))s.scopeSensitivity5=s.adsSensitivity;
  if(['range','tactical','long','garage','site','mid','tower','multi','complex','bunny','wallbang','listen'].includes(String(o.practiceMap))||courseFor(String(o.practiceMap)))s.practiceMap=o.practiceMap as Settings['practiceMap'];
  for(const k of ['autoGraphics','physicsDiagnostics','botDiagnostics','penetrationDiagnostics','peekingTimed','operatorAutoRescope','randomDefenders','inputDiagnostics','exposureEnabled','aimTelemetry','footstepHud','soundMinimap','dynamicCrosshair','brakingHud','idealCompensation','antialias','showPerformance','engineProfiler','dynamicResolution','framePacing','postProcessing','ambientOcclusion','premiumTheme','infiniteReserve','autoReload','infiniteMagazine','botRespawn','musicInTraining','practiceHud','recoilAnalysis','analysisWall'] as const)if(typeof o[k]==='boolean')s[k]=o[k];
  if(o.aspectRatio==='native'||o.aspectRatio==='16:9'||o.aspectRatio==='4:3')s.aspectRatio=o.aspectRatio;
  if(o.aspectFit==='letterbox'||o.aspectFit==='stretch')s.aspectFit=o.aspectFit;
  if(['focus','basic','analysis','custom'].includes(String(o.hudView)))s.hudView=o.hudView as Settings['hudView'];
  if(o.holdSide==='left'||o.holdSide==='right')s.holdSide=o.holdSide;
  if(HOLD_PROGRAMS.includes(o.holdProgram as Settings['holdProgram']))s.holdProgram=o.holdProgram as Settings['holdProgram'];
  if(HOLD_ROUND_GOALS.includes(o.holdRounds as 0))s.holdRounds=o.holdRounds as number;
  if(typeof o.holdAdaptive==='boolean')s.holdAdaptive=o.holdAdaptive;
  if(o.botAppearance==='trainingBot'||o.botAppearance==='agent')s.botAppearance=o.botAppearance;
  if(o.botMovement==='off'||o.botMovement==='random'||BOT_MOVEMENT_STYLE_IDS.includes(o.botMovement as BotMovementStyleId))s.botMovement=o.botMovement as Settings['botMovement'];
  if(o.musicTrack==='off'||o.musicTrack==='shuffle'||MUSIC_TRACK_IDS.includes(o.musicTrack as MusicTrackId))s.musicTrack=o.musicTrack as Settings['musicTrack'];
  if(o.movementPhysics==='valorant'||o.movementPhysics==='counterStrike')s.movementPhysics=o.movementPhysics;
  if(o.csMovementPreset==='cs2'||o.csMovementPreset==='sourceClassic')s.csMovementPreset=o.csMovementPreset;
  if(['off','up','down'].includes(String(o.wheelJump)))s.wheelJump=o.wheelJump as Settings['wheelJump'];
  if(typeof o.crosshairColor==='string'&&/^#[0-9a-f]{6}$/i.test(o.crosshairColor))s.crosshairColor=o.crosshairColor;
  s.crosshairAdvanced=sanitizeCrosshairAdvanced(o.crosshairAdvanced);
  if(['learning','gunfight','exposure'].includes(String(o.combatMode)))s.combatMode=o.combatMode as Settings['combatMode'];
  if(['beginner','normal','advanced','expert'].includes(String(o.defenderSkill)))s.defenderSkill=o.defenderSkill as Settings['defenderSkill'];
  else if(o.botDifficulty==='easy')s.defenderSkill='beginner';else if(o.botDifficulty==='hard')s.defenderSkill='advanced';
  // A profile from before 13.42 with a skill of its own keeps it; the rest start with the adaptive bot.
  s.defenderAuto=typeof o.defenderAuto==='boolean'?o.defenderAuto:s.defenderSkill==='normal';
  if(['stationary','strafe','random','stopGo','crouch','peek','appearing','short','long','reactive','wide','mixed'].includes(String(o.behavior)))s.behavior=o.behavior as Settings['behavior'];
  for(const key of ['textureQuality','effectsQuality'] as const)if(['low','medium','high','ultra'].includes(String(o[key])))s[key]=o[key] as Quality;
  if(['minimum','low','medium','high','ultra'].includes(String(o.graphicsPreset)))s.graphicsPreset=o.graphicsPreset as GraphicsPreset;
  if(['off','low','medium','high','ultra'].includes(String(o.shadowQuality)))s.shadowQuality=o.shadowQuality as Settings['shadowQuality'];
  if(['none','tapAD','tapDA','release','wide','repeat','stopMoving','corner','vertical','mixed','moving','bunny','wallbang'].includes(String(o.drill)))s.drill=o.drill as Settings['drill'];
  if(['easy','normal','hard'].includes(String(o.botDifficulty)))s.botDifficulty=o.botDifficulty as Settings['botDifficulty'];
  if(o.exposureMode==='continuous'||o.exposureMode==='persistent')s.exposureMode=o.exposureMode;
  if(o.crouchMode==='hold'||o.crouchMode==='toggle')s.crouchMode=o.crouchMode;
  if(o.operatorScopeMode==='hold'||o.operatorScopeMode==='toggle')s.operatorScopeMode=o.operatorScopeMode;
  if(['free','wide','shoulder','jiggle','crouch','jump','vertical','slicing','operator','mixed'].includes(String(o.peekScenario)))s.peekScenario=o.peekScenario as Settings['peekScenario'];
  if(['mixed','operator','rifleA','rifleB','sheriff'].includes(String(o.defenderWeapon)))s.defenderWeapon=o.defenderWeapon as Settings['defenderWeapon'];
  if(o.adsMode==='hold'||o.adsMode==='toggle')s.adsMode=o.adsMode;
  if(['head','any','damage'].includes(String(o.eliminationRule)))s.eliminationRule=o.eliminationRule as Settings['eliminationRule'];
  s.bindings={...DEFAULT_SETTINGS.bindings};
  if(o.bindings&&typeof o.bindings==='object'){
    const b=o.bindings as Record<string,unknown>;const proposed={...s.bindings};
    for(const k of Object.keys(proposed) as (keyof Settings['bindings'])[]){const v=b[k];
      if(isBindableKey(v))proposed[k]=v;}
    if(new Set(Object.values(proposed)).size===Object.keys(proposed).length)s.bindings=proposed;
  }
  // 3.x stored no revision and used CtrlLeft + Hold as its defaults. Revision 1
  // unfortunately stamped legacy profiles without updating those controls.
  // Only its exact legacy pair is migrated; C/custom crouch + Hold and
  // CtrlLeft + Toggle may represent deliberate revision-1 choices and stay.
  // The old data cannot distinguish an intentional CtrlLeft/Hold pair from a
  // carried-over default. Revision 2 is the one-time boundary: every explicit
  // choice made after it (including CtrlLeft and Hold) is preserved unchanged.
  const legacyBindings=o.bindings&&typeof o.bindings==='object'?o.bindings as Record<string,unknown>:null;
  const migrateControls=revision<1||(revision===1&&legacyBindings?.crouch==='ControlLeft'&&o.adsMode==='hold');
  if(migrateControls){
    if(legacyBindings?.crouch==='ControlLeft'&&s.bindings.crouch==='ControlLeft'){
      const occupied=new Set(Object.entries(s.bindings).filter(([action])=>action!=='crouch').map(([,key])=>key));
      occupied.add(typeof o.operatorZoomBinding==='string'&&/^Key[A-Z]$/.test(o.operatorZoomBinding)?o.operatorZoomBinding:'KeyV');
      // Respect an existing custom action on C rather than resetting all keys.
      s.bindings.crouch=['KeyC','KeyX','KeyZ',...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>`Key${c}`)].find(key=>!occupied.has(key))!;
    }
    if(o.adsMode==='hold')s.adsMode='toggle';
  }
  // Resolve the optional sniper key after user movement/reload bindings. The
  // fallback must also remain available when an older profile already uses V.
  const used=new Set(Object.values(s.bindings));
  const desired=typeof o.operatorZoomBinding==='string'&&/^Key[A-Z]$/.test(o.operatorZoomBinding)?o.operatorZoomBinding:'KeyV';
  s.operatorZoomBinding=!used.has(desired)?desired:['KeyV','KeyN','KeyM',...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>`Key${c}`)].find(key=>!used.has(key))!;
  if(typeof o.randomSeed==='boolean')s.randomSeed=o.randomSeed;
  if(revision<1&&o.stepStationaryDecay===1.4)s.stepStationaryDecay=3.5;
  s.movementTools=sanitizeMovementTools(o.movementTools,[...Object.values(s.bindings),s.operatorZoomBinding]);
  s.targetCount=Math.round(s.targetCount);s.seed=Math.round(s.seed);s.duration=Math.round(s.duration);return s;
}
export const SETTINGS_KEY='tactical-aim-settings-v1';
export function loadSettings(storage?:Pick<Storage,'getItem'>&Partial<Pick<Storage,'setItem'>>):Settings {
  try{
    const target=storage??localStorage,raw=JSON.parse(target.getItem(SETTINGS_KEY)??'null'),settings=sanitizeSettings(raw);
    if(raw&&typeof raw==='object'&&!Array.isArray(raw)&&storedRevision(raw)<CURRENT_SETTINGS_REVISION&&typeof target.setItem==='function'){
      // Persist the boundary once. A blocked/quota-limited store must not discard
      // the successfully migrated sensitivity, bindings or other preferences.
      try{target.setItem(SETTINGS_KEY,JSON.stringify(settings));}catch{/* Use the migrated in-memory profile. */}
    }
    return settings;
  }catch{return sanitizeSettings(null);}
}
export function persistSettings(settings:Settings,storage?:Pick<Storage,'setItem'>):boolean{try{(storage??localStorage).setItem(SETTINGS_KEY,JSON.stringify(sanitizeSettings(settings)));
  return true;}catch{return false;}}

/**
 * Presets follow competitive-shooter practice: clarity and frame rate first.
 * Every preset renders one forward pass straight to the screen with native
 * MSAA; quality tiers change shadow resolution, texture detail/filtering and
 * effect budgets, never the render pipeline. Bloom and ambient occlusion are
 * optional extras outside the presets, and no preset supersamples.
 * See docs/GRAPHICS_PERFORMANCE_12.23.md (and _12.22.md for the history).
 */
export const GRAPHICS_PRESETS:Record<GraphicsPreset,Partial<Settings>>={
  // 12.45 Minimum: performance only — flat lit materials without texture maps,
  // no reflections, shadows, contact shadows, anti-aliasing or distant detail,
  // 67 % render scale and instanced characters for older integrated GPUs.
  minimum:{graphicsPreset:'minimum',shadowQuality:'off',textureQuality:'low',postProcessing:false,ambientOcclusion:false,antialias:false,effectsQuality:'low',renderScale:0.67},
  // VWE 7.6: Low draws at 90% (was 80%); dynamic resolution lowers it only when frames fall behind.
  low:{graphicsPreset:'low',shadowQuality:'off',textureQuality:'low',postProcessing:false,ambientOcclusion:false,antialias:false,effectsQuality:'low',renderScale:0.9},
  medium:{graphicsPreset:'medium',shadowQuality:'medium',textureQuality:'medium',postProcessing:false,ambientOcclusion:false,antialias:true,effectsQuality:'medium',renderScale:1},
  high:{graphicsPreset:'high',shadowQuality:'high',textureQuality:'high',postProcessing:false,ambientOcclusion:false,antialias:true,effectsQuality:'high',renderScale:1},
  // VWE 8.4: Ultra is the depth tier for strong GPUs. It turns on ground-truth ambient
  // occlusion (GTAO: an HDR multisampled target, a normal/depth pass and a half-resolution
  // occlusion pass), which darkens joints, corners and the ground under cover. Bloom stays an
  // optional toggle, off in every preset; Low to High keep the single forward pass.
  ultra:{graphicsPreset:'ultra',shadowQuality:'ultra',textureQuality:'ultra',postProcessing:false,ambientOcclusion:true,antialias:true,effectsQuality:'ultra',renderScale:1}
};
/** Preset bundles shipped up to 12.21, used once to upgrade untouched profiles. */
export const LEGACY_GRAPHICS_PRESETS:Record<Quality,Partial<Settings>>={
  low:GRAPHICS_PRESETS.low,
  medium:{graphicsPreset:'medium',shadowQuality:'medium',textureQuality:'medium',postProcessing:true,ambientOcclusion:false,antialias:true,effectsQuality:'medium',renderScale:1},
  high:{graphicsPreset:'high',shadowQuality:'high',textureQuality:'high',postProcessing:true,ambientOcclusion:true,antialias:true,effectsQuality:'high',renderScale:1},
  ultra:{graphicsPreset:'ultra',shadowQuality:'ultra',textureQuality:'ultra',postProcessing:true,ambientOcclusion:true,antialias:true,effectsQuality:'ultra',renderScale:1.25}
};
/** The 12.22 bundles (Ultra still enabled bloom and SSAO). */
export const GRAPHICS_PRESETS_1222:Record<Quality,Partial<Settings>>={
  ...GRAPHICS_PRESETS,
  ultra:{...GRAPHICS_PRESETS.ultra,postProcessing:true,ambientOcclusion:true}
};
/** The bundles before VWE 7.6, when Low drew at a fixed 80% scale. */
export const GRAPHICS_PRESETS_VWE75:Record<Quality,Partial<Settings>>={
  ...GRAPHICS_PRESETS_1222,
  low:{...GRAPHICS_PRESETS.low,renderScale:0.8}
};
/** The bundles before VWE 8.4, when Ultra left ambient occlusion off. */
export const GRAPHICS_PRESETS_VWE83:Record<Quality,Partial<Settings>>={
  ...GRAPHICS_PRESETS_VWE75,
  low:GRAPHICS_PRESETS.low,
  ultra:{...GRAPHICS_PRESETS.ultra,ambientOcclusion:false}
};
const PREVIOUS_GRAPHICS_PRESETS=[LEGACY_GRAPHICS_PRESETS,GRAPHICS_PRESETS_1222,GRAPHICS_PRESETS_VWE75,GRAPHICS_PRESETS_VWE83] as const;
const GRAPHICS_MIGRATION_KEY='valoprac-graphics-presets-v3';
/** VWE 7.6: Low-only, so profiles that already ran v3 keep every other preset choice. */
const LOW_SCALE_MIGRATION_KEY='valoprac-graphics-low-v76';
/** VWE 8.4: Ultra-only, like the Low scale move. */
const ULTRA_DEPTH_MIGRATION_KEY='valoprac-graphics-ultra-v84';
/** 13.25: until then the fundamentals maps and suggested drills left profiles on headshot-only (13.13 used '-v16'). */
const KILL_RULE_MIGRATION_KEY='valoprac-kill-rule-v17';
/**
 * 13.13, load-only like upgradeGraphicsPreset: free practice used to default to
 * headshot-only, so body shots never removed a bot. New profiles and profiles
 * still on headshot-only move once to damage mode; a later choice of
 * headshot-only is kept. DEFAULT_SETTINGS keeps 'head' because replay headers
 * and recorded fixtures are validated against it.
 */
export function upgradeEliminationRule(settings:Settings):Settings{
  return settings.eliminationRule==='head'?{...settings,eliminationRule:'damage'}:settings;
}
/**
 * Application start-up only (store initialisation). loadSettings stays a pure
 * round-trip of the stored profile. New profiles and untouched old preset
 * bundles move to the current bundles once; customised profiles are kept.
 */
export function loadSettingsForApplication(storage?:Pick<Storage,'getItem'|'setItem'>):Settings{
  // loadSettings may save an old profile again with today's fields, so keep it as the player left it.
  let original:unknown=null;try{original=JSON.parse((storage??localStorage).getItem(SETTINGS_KEY)??'null');}catch{/* Blocked or damaged storage: nothing to keep. */}
  const settings=loadSettings(storage);
  try{
    const target=storage??localStorage,raw=target.getItem(SETTINGS_KEY),saved=raw!==null;let upgraded=settings;
    if(target.getItem(GRAPHICS_MIGRATION_KEY)!=='1'){upgraded=upgradeGraphicsPreset(upgraded);target.setItem(GRAPHICS_MIGRATION_KEY,'1');}
    if(target.getItem(LOW_SCALE_MIGRATION_KEY)!=='1'){upgraded=upgradeLowScale(upgraded);target.setItem(LOW_SCALE_MIGRATION_KEY,'1');}
    if(target.getItem(ULTRA_DEPTH_MIGRATION_KEY)!=='1'){upgraded=upgradeUltraDepth(upgraded);target.setItem(ULTRA_DEPTH_MIGRATION_KEY,'1');}
    // An unsaved new profile reads DEFAULT_SETTINGS' 'head' on every load, so it moves on every load.
    // A saved profile moves once; a headshot-only choice made after that is the player's own and stays.
    if(!saved||target.getItem(KILL_RULE_MIGRATION_KEY)!=='1')upgraded=upgradeEliminationRule(upgraded);
    target.setItem(KILL_RULE_MIGRATION_KEY,'1');
    upgraded=keepChosenHud(upgraded,original);upgraded=leaveRetiredMap(upgraded);
    if(upgraded!==settings&&saved)target.setItem(SETTINGS_KEY,JSON.stringify(upgraded));
    return upgraded;
  }catch{return upgradeEliminationRule(upgradeUltraDepth(upgradeLowScale(upgradeGraphicsPreset(settings))));}
}
/** Load-only: the old corner prototype is no longer offered. Its recordings still play, so sanitizeSettings keeps accepting it. */
export function leaveRetiredMap(settings:Settings):Settings{
  return settings.practiceMap==='tactical'?{...settings,practiceMap:'complex',peekScenario:'free',drill:'none',targetCount:11,exposureEnabled:true}:settings;
}
/** The readouts a player turns on one by one in the custom view. */
export const HUD_SWITCHES=['practiceHud','brakingHud','footstepHud','soundMinimap','showControlHints','showPerformance'] as const;
/** Load-only: a profile saved before the screen views existed keeps its own choice of readouts if it had changed one. */
export function keepChosenHud(settings:Settings,saved:unknown):Settings{
  if(!saved||typeof saved!=='object'||Object.hasOwn(saved,'hudView'))return settings;
  const chosen=HUD_SWITCHES.some(key=>settings[key]!==DEFAULT_SETTINGS[key]);
  return chosen?{...settings,hudView:'custom'}:settings;
}
/** VWE 7.6, load-only: a Low profile still on the untouched 80% bundle moves to the current Low bundle. */
export function upgradeLowScale(settings:Settings):Settings{
  if(settings.graphicsPreset!=='low')return settings;
  const old=GRAPHICS_PRESETS_VWE75.low;
  const untouched=Object.entries(old).every(([key,value])=>settings[key as keyof Settings]===value);
  return untouched?{...settings,...GRAPHICS_PRESETS.low}:settings;
}
/** VWE 8.4, load-only: an Ultra profile still on the untouched bundle without ambient occlusion moves to the current Ultra bundle. */
export function upgradeUltraDepth(settings:Settings):Settings{
  if(settings.graphicsPreset!=='ultra')return settings;
  const untouched=Object.entries(GRAPHICS_PRESETS_VWE83.ultra).every(([key,value])=>settings[key as keyof Settings]===value);
  return untouched?{...settings,...GRAPHICS_PRESETS.ultra}:settings;
}
/**
 * One-time, load-only upgrade (never inside sanitizeSettings, so replay
 * headers validate unchanged). A profile that still matches one of its
 * preset's earlier bundles exactly moves to the current bundle; any
 * customised field is kept.
 */
export function upgradeGraphicsPreset(settings:Settings):Settings{
  const current=GRAPHICS_PRESETS[settings.graphicsPreset];
  if(!current)return settings;
  const matches=(bundle:Partial<Settings>)=>Object.entries(bundle).every(([key,value])=>settings[key as keyof Settings]===value);
  const preset=settings.graphicsPreset;
  if(preset==='minimum')return settings;
  const untouched=PREVIOUS_GRAPHICS_PRESETS.some(history=>matches(history[preset]));
  return untouched&&!matches(current)?{...settings,...current}:settings;
}

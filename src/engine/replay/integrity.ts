import type {MathMode} from '../math/deterministic';
import {TRAINING_RULES} from '../simulation/trainingRules';
import {AUDIO_RULES} from '../simulation/audioRules';
import {CONSISTENCY_RULES,RECOVERY_GROUND_ACCELERATION} from '../simulation/consistencyRules';
import {CROUCH_REFERENCE,VALORANT_REFERENCE} from '../../config/valorantReference';
import {courseFor,HISTORICAL_COURSE_TITLES} from '../../config/mapCourses';
import {GAME_VERSION} from '../../config/version';
import {VALORANT_AIR_RESISTANCE} from '@vwe/physics';
import {MOVEMENT_PHYSICS_VERSION,MATERIALS_MOVEMENT_PHYSICS_VERSION,AIR_STEERING_MOVEMENT_PHYSICS_VERSION,VALORANT_BUNNY_HOP,VALORANT_AIR_STEERING,VALORANT_AIR_CONTROL,VALORANT_PHYSICS,CS2_PHYSICS,SOURCE_CLASSIC_PHYSICS} from '../../config/movement';
import {WEAPONS,LEGACY_WEAPONS,ARSENAL_WEAPONS,GUNPLAY_WEAPONS,ALL_GUNS} from '../../config/weapons';
/** Firearm profiles in their original key order. The knife (12.21) is excluded
 * so recordings made before it keep their calibration fingerprint; its attacks
 * are covered by the melee state in each checksum instead. */
const {knife:_knife,...FIREARM_PROFILES}=WEAPONS;void _knife;
const {knife:_legacyKnife,...LEGACY_FIREARM_PROFILES}=LEGACY_WEAPONS;void _legacyKnife;
// Only weapons the simulation created: rules before arsenal-v14 create the
// original four, so their recorded state is unchanged.
const firearms=(weapons:Record<string,unknown>)=>Object.fromEntries(ALL_GUNS.filter(id=>id in weapons).map(id=>[id,weapons[id]]));
import {SURFACES,SURFACE_CALIBRATION_VERSION} from '../../config/surfaces';
import {PENETRATION_WEAPONS} from '../../config/penetration';
import {FOOTSTEP_BASELINE} from '../../config/footsteps';
import {obstaclesFor} from '../tactical/map';
import {PEEK_ZONES} from '../tactical/complex';
import {BASE_GROUND_SURFACE,THEMED_FLOOR_SURFACES,RANGE_MAT_SURFACE} from '../footsteps/surfaceSelection';
import {FIELD_CHARACTER_GEOMETRY,LEGACY_CHARACTER_GEOMETRY,type CharacterGeometryVersion} from '../targets/characterProfile';
import {LEGACY_MAP_GEOMETRY,type MapGeometryVersion} from '../tactical/courseArchitecture';
import {architectureApplies} from '../tactical/courseLevel';
import {PROJECTION_CALIBRATION} from '../rendering/projection';
import {HELD_ANGLE_TIMING_CALIBRATION} from '../tactical/BotAimMotor';
import type {Simulation} from '../simulation/Simulation';
import type {ReplayHeader,ReplayOutcome} from './types';
import {COMBAT_REFERENCE} from '../../config/combat';
import {CURRENT_SIMULATION_RULES,STANCE_SIMULATION_RULES,COMBAT_SIMULATION_RULES,GUNPLAY_SIMULATION_RULES,GAMEPLAY_SIMULATION_RULES,AIR_CONTROL_SIMULATION_RULES,usesResistedAirRules,ARSENAL_SIMULATION_RULES,usesAirControlRules,CONTACT_SIMULATION_RULES,
  usesArsenalRules,BRAKING_SIMULATION_RULES,REFERENCE_SIMULATION_RULES,ACCELERATION_SIMULATION_RULES,CONSISTENCY_SIMULATION_RULES,AUDIO_SIMULATION_RULES,TRAINING_SIMULATION_RULES,
  WEAPONS_SIMULATION_RULES,BUNNY_HOP_SIMULATION_RULES,AIR_STEERING_SIMULATION_RULES,MATERIALS_SIMULATION_RULES,LEGACY_SIMULATION_RULES,usesCurrentWeapons,usesTrainingRules,
  usesAudioRules,usesConsistencyRules,usesRecoveryAcceleration,usesReferenceRules,usesBrakingRules,usesGunplayRules,usesCombatRules,usesStanceRules,type SimulationRulesId} from '../simulation/rules';
import {LEGACY_REPLAY_SIMULATION_VERSION,MATERIALS_REPLAY_SIMULATION_VERSION,AIR_STEERING_REPLAY_SIMULATION_VERSION,BUNNY_HOP_REPLAY_SIMULATION_VERSION,WEAPONS_REPLAY_SIMULATION_VERSION,
  TRAINING_REPLAY_SIMULATION_VERSION,AUDIO_REPLAY_SIMULATION_VERSION,CONSISTENCY_REPLAY_SIMULATION_VERSION,ACCELERATION_REPLAY_SIMULATION_VERSION,REFERENCE_REPLAY_SIMULATION_VERSION,
  BRAKING_REPLAY_SIMULATION_VERSION,CONTACT_REPLAY_SIMULATION_VERSION,ARSENAL_REPLAY_SIMULATION_VERSION,AIR_CONTROL_REPLAY_SIMULATION_VERSION,GAMEPLAY_REPLAY_SIMULATION_VERSION,
  GUNPLAY_REPLAY_SIMULATION_VERSION,COMBAT_REPLAY_SIMULATION_VERSION,STANCE_REPLAY_SIMULATION_VERSION,REPLAY_INPUT_VERSION,REPLAY_SIMULATION_VERSION,REPLAY_WEAPON_VERSION,ReplayError} from './types';

/** Non-cryptographic reproducibility checksum. It never authenticates an online
 * score: verification always re-executes the complete compatible simulation. */
export function integrityHash(value:unknown){return hashText(JSON.stringify(value));}
/** FNV-1a and DJB2-xor over UTF-16 code units, fed in pieces (same result as one string). */
export class TextHash{
  a=2166136261;b=5381;
  add(text:string,start=0,end=text.length){let a=this.a,b=this.b;
    for(let i=start;i<end;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;}
    this.a=a;this.b=b;return this;}
  digest(){return(this.a>>>0).toString(16).padStart(8,'0')+(this.b>>>0).toString(16).padStart(8,'0');}
}
function hashText(text:string){return new TextHash().add(text).digest();}
const commonOmit=new Set(['onAction','onStep','onLanding','onFootstep','onShot','onKill','onFinish','root','upper','head','leftHip','rightHip','leftKnee','rightKnee','leftArm','rightArm','parts','node','inverse','collision','obstacles','settings','targets','profile','head','ray','hit','sectors','characterGeometry','gaitPhase','gaitClock','bodyYaw','lookYaw','legYaw','legTurning','legMarch','legSpin','legLeft','airborne','legAir']);
function state(value:unknown,depth=0,parents=new Set<object>(),legacy=false):unknown {
 if(value===null||typeof value==='string'||typeof value==='boolean')return value;
 if(typeof value==='number')return Number.isFinite(value)?value:String(value);
 if(value===undefined||typeof value==='function')return undefined;
 if(typeof value!=='object'||depth>14)return null;
 const o=value as Record<string,unknown>;
 if(o.isObject3D||o.isBufferGeometry||o.isMaterial)return undefined;
 if(o.isVector3)return[(o.x as number),(o.y as number),(o.z as number)];
 if(o.isMatrix4)return(o.elements as number[]).slice();
 // `parents` holds the ancestors on the current path (12.64: one shared set,
 // added before and removed after the children, instead of a copy per level).
 if(parents.has(value))return undefined;parents.add(value);
 try{
  if(Array.isArray(value))return value.map(v=>state(v,depth+1,parents,legacy));
  if(value instanceof Set)return [...value].map(v=>state(v,depth+1,parents,legacy));
  const result:Record<string,unknown>={};for(const key of Object.keys(o).sort()){
   // Only the new engine selector is absent from historical state. Scenario
   // definitions already had a rules object, which remains checksum-bearing.
   const rulesSelector=key==='rules'&&(o[key]===LEGACY_SIMULATION_RULES||o[key]===CURRENT_SIMULATION_RULES||o[key]===COMBAT_SIMULATION_RULES||o[key]===AIR_CONTROL_SIMULATION_RULES||o[key]===ARSENAL_SIMULATION_RULES||o[key]===MATERIALS_SIMULATION_RULES||o[key]===AIR_STEERING_SIMULATION_RULES||o[key]===BUNNY_HOP_SIMULATION_RULES||o[key]===WEAPONS_SIMULATION_RULES);
   if(commonOmit.has(key)||legacy&&(rulesSelector||key==='stepMinLandingWidth'))continue;
   const v=state(o[key],depth+1,parents,legacy);if(v!==undefined)result[key]=v;
  }return result;
 }finally{parents.delete(value);}
}
/** Version-pinned internal state is intentionally richer than the result card:
 * RNG streams, movement timers, all guns, target generations and defender memory
 * are covered. Render-only THREE objects and wall-clock UUIDs are excluded. */
/** Menu music (12.38) never affects the simulation, so it stays out of the
 * checksum: the same session hashes the same whatever track was playing.
 * The engine profiler overlay (13.12) only measures, and dynamic resolution and
 * frame pacing only change how frames are drawn, so they stay out too.
 * randomSeed (13.13) only picks the seed before a session starts; the seed itself is hashed. holdSide (13.25)
 * likewise only fills in the session option, which is hashed with the hold session.
 * hudView only picks the readouts drawn over the picture. defenderAuto (13.42) acts only through the adaptive bot, which is hashed. */
const PRESENTATION_ONLY=['musicTrack','musicVolume','musicInTraining','botAppearance','engineProfiler','dynamicResolution','framePacing','randomSeed','holdSide',
  'holdProgram','holdRounds','holdAdaptive','hudView','defenderAuto'] as const;
function withoutPresentation(settings:Simulation['settings']){const copy:Record<string,unknown>={...settings};
  for(const k of PRESENTATION_ONLY)delete copy[k];
  return copy as unknown as Simulation['settings'];}
export function deterministicState(s:Simulation){
 const raw=s as unknown as Record<string,unknown>,frame=s.renderedTargets.latest;
 const legacy=s.rules===LEGACY_SIMULATION_RULES,serialize=(v:unknown)=>state(v,0,new Set<object>(),legacy),profile={...s.movement.profile};
 if(legacy)delete profile.stepMinLandingWidth;
 const result={...(!legacy?{simulationRules:s.rules,materialPhysicsVersion:SURFACE_CALIBRATION_VERSION}:{}),
  ...(s.characterGeometry!==LEGACY_CHARACTER_GEOMETRY?{characterGeometryVersion:s.characterGeometry}:{}),ticks:s.ticks,time:s.time,mode:s.mode,map:s.practiceMap,weapon:s.weaponId,running:s.running,completed:s.completed,life:s.lifeGeneration,
  aim:[s.yaw,s.pitch,s.ads,s.adsAmount,s.previousAdsAmount,s.adsChangedAt],settings:withoutPresentation(s.settings),
  movement:serialize(s.movement),movementProfile:profile,braking:serialize(s.braking),guns:serialize(firearms(s.weapons)),targets:s.targets.map(t=>serialize(t)),
  rng:serialize(raw.rng),defenders:s.defenders?serialize(s.defenders):null,
  ...(s.playerTag?{playerTag:s.playerTag}:{}),
  ...(s.hold?{hold:serialize(s.hold)}:{}),...(s.listen?{listen:serialize(s.listen)}:{}),...(s.clutch?{clutch:serialize(s.clutch)}:{}),...(s.site?{site:serialize(s.site)}:{}),...(s.smoke?{smoke:serialize(s.smoke)}:{}),
  ...(s.deathmatch?{deathmatch:serialize(s.deathmatch)}:{}),...(s.adaptive?{adaptive:serialize(s.adaptive)}:{}),
  ...(s.drill?{drill:serialize(s.drill)}:{}),...(s.rangeConsole?{rangeConsole:serialize(s.rangeConsole)}:{}),angles:serialize(s.angles),hearing:serialize(s.hearing),exposure:serialize(s.exposure),
  shots:s.shots,kills:s.kills,reactions:s.reactions,tracking:s.tracking,stats:serialize(s.stats),operator:s.operatorStats,tap:serialize(s.tap),
  footsteps:serialize(s.footsteps),landings:serialize(s.landings),pendingBrake:raw.pendingBrakeShot??null,stoppedAt:s.stoppedAt,
  physicsTransitions:raw.physicsTransitions,operatorLastShot:raw.operatorLastShot,retrySignature:raw.retrySignature,
  platform:serialize(s.trainingState()),
  ...(s.meleeSerial>0||s.weaponId==='knife'?{melee:{knife:serialize(s.weapons.knife),serial:s.meleeSerial,readyAt:s.meleeReadyAt,last:s.lastMelee}}:{}),
  rendered:{attached:s.renderedTargets.isAttached,size:s.renderedTargets.size,latest:frame?{id:frame.id,stamp:frame.submittedAt,targets:frame.targets.map(p=>p?{generation:p.generation,active:p.active,position:p.position.toArray(),matrices:p.active?p.matrices.map(m=>m.toArray()):[]}:null)}:null},
 };
 // 12.27 renamed the tactical courses. Rules v2-v5 replays keep the title they
 // were recorded with inside the checksum state.
 const historical=!usesCurrentWeapons(s.rules)?HISTORICAL_COURSE_TITLES[s.practiceMap]:undefined;
 if(historical)for(const key of ['angles','drill'] as const){const level=(result as Record<string,unknown>)[key] as {level?:{title?:unknown}}|undefined;
   if(level?.level&&typeof level.level.title==='string')level.level.title=historical;}
 return result;
}
export function simulationChecksum(s:Simulation){const hash=new TextHash();checksumPieces(s,piece=>hash.add(piece));return hash.digest();}

/**
 * 12.64: the checksum text without re-serialising the whole shot log.
 *
 * Recording checkpoints hash the full deterministic state once per second.
 * The shot log is 99% of that text (about 1.6 KB per shot, up to
 * DETAIL_LIMIT = 2048 shots), so after ten minutes JSON.stringify alone took
 * ~19 ms per checkpoint: a main-thread hitch every second that grew with the
 * session, and the same cost per second of replay when verifying.
 *
 * Shot events are written once and never changed afterwards, except the shot
 * still waiting for its braking result (Simulation.pendingBrakeShot). Each
 * settled shot's JSON is therefore cached by object identity and spliced into
 * the text in place of a sentinel. The result is byte-for-byte
 * JSON.stringify(deterministicState(s)), so checksums of every existing
 * replay are unchanged (pinned by replay-checksum-cache-1264.test.ts).
 */
const SHOT_JSON=new WeakMap<object,string>();
const SHOTS_SENTINEL='\u0001valoprac-checksum-shots\u0001',SHOTS_TOKEN=JSON.stringify(SHOTS_SENTINEL);
/** Recent shots are always serialised fresh: a margin beyond the one pending brake shot. */
const FRESH_SHOTS=4;
/** The checksum text in order, as pieces (no 3 MB concatenation per checkpoint). */
export function checksumPieces(s:Simulation,emit:(piece:string)=>void){
  const state=deterministicState(s) as Record<string,unknown>,shots=state.shots;
  if(!Array.isArray(shots)||shots.length<=FRESH_SHOTS){emit(JSON.stringify(state));return;}
  state.shots=SHOTS_SENTINEL;
  const rest=JSON.stringify(state),at=rest.indexOf(SHOTS_TOKEN);
  if(at<0||rest.indexOf(SHOTS_TOKEN,at+1)>=0){state.shots=shots;emit(JSON.stringify(state));return;}
  const pending=(s as unknown as {pendingBrakeShot?:unknown}).pendingBrakeShot,fresh=shots.length-FRESH_SHOTS;
  emit(rest.slice(0,at));emit('[');
  for(let i=0;i<shots.length;i++){
    if(i>0)emit(',');
    const shot=shots[i];
    if(i<fresh&&shot!==pending&&typeof shot==='object'&&shot!==null){
      let json=SHOT_JSON.get(shot);
      if(json===undefined){json=JSON.stringify(shot)??'null';SHOT_JSON.set(shot,json);}
      emit(json);
    }else emit(JSON.stringify(shot)??'null');
  }
  emit(']');emit(rest.slice(at+SHOTS_TOKEN.length));
}
/** The full checksum text (tests and tools); simulationChecksum hashes the same pieces without joining them. */
export function checksumText(s:Simulation){const pieces:string[]=[];checksumPieces(s,piece=>pieces.push(piece));return pieces.join('');}
export function replayOutcome(s:Simulation):ReplayOutcome{return{checksum:simulationChecksum(s),score:s.exercise?.snapshot().score??s.stats.eliminations,shots:s.stats.shots,hits:s.stats.heads+s.stats.bodies+s.stats.limbs,deaths:s.exposure.deaths,tick:s.ticks,time:s.time};}
/** Exact historical identity, recorded independently before the material update.
 * Legacy playback still executes the real engine with explicit retained rules. */
/** Each ruleset's replay simulation version, both ways. */
const VERSION_OF_RULES=Object.fromEntries([
 [LEGACY_SIMULATION_RULES,LEGACY_REPLAY_SIMULATION_VERSION],[MATERIALS_SIMULATION_RULES,MATERIALS_REPLAY_SIMULATION_VERSION],
 [AIR_STEERING_SIMULATION_RULES,AIR_STEERING_REPLAY_SIMULATION_VERSION],[BUNNY_HOP_SIMULATION_RULES,BUNNY_HOP_REPLAY_SIMULATION_VERSION],
 [WEAPONS_SIMULATION_RULES,WEAPONS_REPLAY_SIMULATION_VERSION],[TRAINING_SIMULATION_RULES,TRAINING_REPLAY_SIMULATION_VERSION],
 [AUDIO_SIMULATION_RULES,AUDIO_REPLAY_SIMULATION_VERSION],[CONSISTENCY_SIMULATION_RULES,CONSISTENCY_REPLAY_SIMULATION_VERSION],
 [ACCELERATION_SIMULATION_RULES,ACCELERATION_REPLAY_SIMULATION_VERSION],[REFERENCE_SIMULATION_RULES,REFERENCE_REPLAY_SIMULATION_VERSION],
 [BRAKING_SIMULATION_RULES,BRAKING_REPLAY_SIMULATION_VERSION],[CONTACT_SIMULATION_RULES,CONTACT_REPLAY_SIMULATION_VERSION],
 [ARSENAL_SIMULATION_RULES,ARSENAL_REPLAY_SIMULATION_VERSION],[AIR_CONTROL_SIMULATION_RULES,AIR_CONTROL_REPLAY_SIMULATION_VERSION],
 [GAMEPLAY_SIMULATION_RULES,GAMEPLAY_REPLAY_SIMULATION_VERSION],[GUNPLAY_SIMULATION_RULES,GUNPLAY_REPLAY_SIMULATION_VERSION],
 [COMBAT_SIMULATION_RULES,COMBAT_REPLAY_SIMULATION_VERSION],[STANCE_SIMULATION_RULES,STANCE_REPLAY_SIMULATION_VERSION],[CURRENT_SIMULATION_RULES,REPLAY_SIMULATION_VERSION]]) as Record<SimulationRulesId,string>;
const RULES_OF_VERSION=new Map(Object.entries(VERSION_OF_RULES).map(([rules,version])=>[version,rules as SimulationRulesId]));
const LEGACY_COMPATIBILITY=Object.freeze({gameVersion:'10.0.0',simulationVersion:LEGACY_REPLAY_SIMULATION_VERSION,movementVersion:'dual-movement-1.1.0',projectionVersion:'horizontal-angular-division-1',calibrationFingerprint:'b9c4ab53c0512d05'});
export function replayCompatibility(rules:SimulationRulesId=CURRENT_SIMULATION_RULES,
 characterGeometry:CharacterGeometryVersion=rules===LEGACY_SIMULATION_RULES?LEGACY_CHARACTER_GEOMETRY:FIELD_CHARACTER_GEOMETRY,
  mapId?:string,math:MathMode='native',mapGeometry:MapGeometryVersion=LEGACY_MAP_GEOMETRY){
 if(rules===LEGACY_SIMULATION_RULES)return{...LEGACY_COMPATIBILITY};
 const surfaces=Object.entries(SURFACES).map(([id,s])=>({id,collisionFriction:s.collisionFriction,penetrationResistance:s.penetrationResistance,penetrationRetention:s.penetrationRetention,opaque:!!s.opaque,blocksSight:s.blocksSight,footstepSoundProfile:s.footstepSoundProfile}));
 const maps=['range','tactical','long','garage','site','mid','tower','multi','complex','bunny','wallbang'].map(id=>({id,obstacles:obstaclesFor(id).map(o=>({min:o.box.min.toArray(),max:o.box.max.toArray(),kind:o.kind,ramp:o.ramp,material:o.material,surfaceId:o.surfaceId,groundSurfaceId:o.groundSurfaceId}))}));
 const materials=rules===MATERIALS_SIMULATION_RULES,steering=rules===AIR_STEERING_SIMULATION_RULES;
 const course=mapId?courseFor(mapId):undefined;
 const ground={base:BASE_GROUND_SURFACE,themed:THEMED_FLOOR_SURFACES,rangeMat:RANGE_MAT_SURFACE,complex:PEEK_ZONES.map(z=>({bounds:z.bounds,center:z.center,material:z.material}))};
 const characterIdentity={...(characterGeometry!==LEGACY_CHARACTER_GEOMETRY?{characterGeometryVersion:characterGeometry}:{}),...(math==='portable-1'?{mathVersion:'portable-1' as const}:{}),
  ...(course&&mapGeometry!==LEGACY_MAP_GEOMETRY&&architectureApplies(course)?{mapGeometryVersion:mapGeometry as Exclude<MapGeometryVersion,'grid-1'>}:{})};
 return{...characterIdentity,gameVersion:GAME_VERSION,simulationVersion:VERSION_OF_RULES[rules],movementVersion:materials?MATERIALS_MOVEMENT_PHYSICS_VERSION:steering?AIR_STEERING_MOVEMENT_PHYSICS_VERSION:MOVEMENT_PHYSICS_VERSION,projectionVersion:PROJECTION_CALIBRATION.version,calibrationFingerprint:integrityHash({...(!materials&&!steering?{tacticalBunnyHop:VALORANT_BUNNY_HOP}:{}),...(materials?{}:{tacticalAirSteering:VALORANT_AIR_STEERING}),...(course?{courseRules:1,entryYaw:course.entryYaw,coursePlan:course.rows,cell:course.cell,height:course.height,wall:course.wall,floor:course.floor,...('drill' in course?{drill:course.drill,drillVersion:1}:{})}:{}),...(usesTrainingRules(rules)?{trainingRules:TRAINING_RULES}:{}),...(usesAudioRules(rules)?{audioRules:AUDIO_RULES}:{}),...(usesConsistencyRules(rules)?{consistencyRules:CONSISTENCY_RULES}:{}),...(usesRecoveryAcceleration(rules)?{groundAcceleration:RECOVERY_GROUND_ACCELERATION}:{}),...(usesReferenceRules(rules)?{valorantReference:VALORANT_REFERENCE}:{}),...(usesBrakingRules(rules)?{crouchReference:CROUCH_REFERENCE}:{}),weapons:usesCurrentWeapons(rules)?FIREARM_PROFILES:LEGACY_FIREARM_PROFILES,...(usesArsenalRules(rules)?{arsenal:ARSENAL_WEAPONS}:{}),...(usesAirControlRules(rules)?{airControl:VALORANT_AIR_CONTROL}:{}),...(usesResistedAirRules(rules)?{resistedAir:VALORANT_AIR_RESISTANCE,killRule:'headshot-damage-1'}:{}),...(usesGunplayRules(rules)?{gunplay:GUNPLAY_WEAPONS,killRuleModes:'every-mode-1'}:{}),...(usesCombatRules(rules)?{combat:COMBAT_REFERENCE}:{}),...(usesStanceRules(rules)?{sprayTop:'stance-1'}:{}),physics:[VALORANT_PHYSICS,CS2_PHYSICS,SOURCE_CLASSIC_PHYSICS],bot:HELD_ANGLE_TIMING_CALIBRATION,surfaces,maps,ground,penetrationWeapons:PENETRATION_WEAPONS,footsteps:FOOTSTEP_BASELINE,...characterIdentity}),simulationRules:rules,materialPhysicsVersion:SURFACE_CALIBRATION_VERSION,inputVersion:REPLAY_INPUT_VERSION,weaponVersion:REPLAY_WEAPON_VERSION};
}
export function replayRulesFor(header:ReplayHeader):SimulationRulesId {
 const rules=RULES_OF_VERSION.get(header.simulationVersion)??CURRENT_SIMULATION_RULES,
  expected=replayCompatibility(rules,replayCharacterGeometry(header),header.map,replayMath(header),replayMapGeometry(header));
 for(const key of Object.keys(expected) as (keyof typeof expected)[])if(header[key]!==expected[key])throw new ReplayError('현재 게임·물리·보정 버전과 호환되지 않는 리플레이입니다.');
 // A simulation-2 file cannot opt into new mechanics through optional metadata.
 if(rules===LEGACY_SIMULATION_RULES&&(header.simulationRules!==undefined&&header.simulationRules!==rules||header.materialPhysicsVersion!==undefined||header.inputVersion!==undefined||header.weaponVersion!==undefined||header.characterGeometryVersion!==undefined||header.mathVersion!==undefined||header.mapGeometryVersion!==undefined))throw new ReplayError('현재 게임·물리·보정 버전과 호환되지 않는 리플레이입니다.');
 return rules;
}

/** 12.61: the math the recording ran on. Pre-12.61 files used the browser's own Math. */
export function replayMath(header:ReplayHeader):MathMode {
 return header.mathVersion??'native';
}
/** 13.12: tactical course geometry. Files recorded before it played on the grid-1 courses. */
export function replayMapGeometry(header:ReplayHeader):MapGeometryVersion {
 return header.mapGeometryVersion??LEGACY_MAP_GEOMETRY;
}
export function replayCharacterGeometry(header:ReplayHeader):CharacterGeometryVersion {
 return header.characterGeometryVersion??LEGACY_CHARACTER_GEOMETRY;
}

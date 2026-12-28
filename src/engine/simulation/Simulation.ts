import {square} from '../math/deterministic';
import {bindMathMode,CURRENT_MATH_MODE,enterPortableMath,exitPortableMath,type MathMode} from '../math/deterministic';
import {validateSessionOptions,type SimulationOptions} from '../../training/platform/SessionOptions';
import {Exercises} from '../../training/exercises/Exercises';
import {WeaponTaskRun} from '../../training/weaponTasks/WeaponTaskRun';
import {compileScenario,selectScenarioPlacements} from '../../training/scenarios/compile';
import {crossesEntryGate} from '../../training/scenarios/entryGate';
import type {CompiledScenario} from '../../training/scenarios/types';
import {MovementPractice} from '../../training/movementTools/MovementPractice';
import {isMovementAction,type MovementAction,type MovementActionResult} from '../../training/movementTools/types';
import {RenderedTargets,headPositionInFrame,poseForTarget,type RenderedTargetFrame} from '../collision/RenderedTargets';
import {DefenderAI} from '../tactical/DefenderAI';
import {DuelRecorder,DUEL_ROUND_PAUSE} from '../../training/duel/duel';
import {AdaptiveBot,type AdaptiveDirection} from '../../training/adaptive/adaptive';
import {ClutchSession,type ClutchStart} from '../../training/clutch/ClutchSession';
import {isClutchMap} from '../../training/clutch/clutchStarts';
import type {SquadResult} from '../../training/squad/SquadRounds';
import {SiteSession,spotsInside,type SiteStart} from '../../training/site/SiteSession';
import {SiteMind} from '../../training/site/SiteMind';
import {DeathmatchSession} from '../../training/deathmatch/DeathmatchSession';
import {DeathmatchMind} from '../../training/deathmatch/DeathmatchMind';
import {HINT_SPREAD,KILL_HEALTH} from '../../training/deathmatch/deathmatchTypes';
import {SmokeSession,type SmokeStart} from '../../training/smoke/SmokeSession';
import {SmokeMind} from '../../training/smoke/SmokeMind';
import {isSmokeMap} from '../../training/smoke/smokeLanes';
import type {FlashSound} from '../../training/smoke/smokeTypes';
import {smokeBetween} from '../tactical/smoke';
import {isSiteMap} from '../../training/site/siteLayouts';
import type {SiteEnd,SiteSound} from '../../training/site/siteTypes';
import {SquadMind,squadSpots,type SquadWorld} from '../../training/squad/SquadMind';
import {navGridFor} from '../../training/squad/NavGrid';
import {BRIEF_SPREAD,HoldSession} from '../../training/hold/hold';
import {isDuelMap,isHoldMap} from '../../config/mapCourses';
import type {VersusOpponent} from '../../versus/opponent';
import {activeAngles,zoneForScenario,zoneAt} from '../tactical/complex';
import {BOT_DIFFICULTY} from '../targets/locomotion';
import {TapDrill} from '../../training/modes/TapDrill';
import {levelFor,standingSpace,visibleBetween,type TacticalLevel} from '../tactical/levels';
import {AngleTraining} from '../tactical/AngleTraining';
import {FundamentalsDrill} from '../tactical/FundamentalsDrill';
import {courseFor} from '../../config/mapCourses';
import {Exposure} from '../tactical/Exposure';
import {spreadDirection} from '../weapons/trajectory';
import {Footsteps,type FootstepEvent} from '../footsteps/Footsteps';
import {Landings,type LandingSoundEvent} from '../footsteps/Landings';
import {resolveGroundSurface} from '../footsteps/surfaceSelection';
import {SURFACES,SURFACE_CALIBRATION_VERSION} from '../../config/surfaces';
import {COMBAT_REFERENCE,tagBody,tagPace,tagSlow,type Tag} from '../../config/combat';
import {AIR_CONTROL_SIMULATION_RULES,ARSENAL_SIMULATION_RULES,CURRENT_SIMULATION_RULES,STANCE_SIMULATION_RULES,COMBAT_SIMULATION_RULES,GUNPLAY_SIMULATION_RULES,usesCombatRules,usesStanceRules,usesFootworkRules,GAMEPLAY_SIMULATION_RULES,usesHeadshotDamageRules,
  LEGACY_SIMULATION_RULES,usesArsenalRules,usesAudioRules,usesBrakingRules,usesConsistencyRules,usesCurrentWeapons,usesGunplayRules,usesReferenceRules,usesTrainingRules,type SimulationRulesId} from './rules';
import {CROUCH_REFERENCE,VALORANT_REFERENCE} from '../../config/valorantReference';
import {CONSISTENCY_RULES} from './consistencyRules';
import {AUDIO_RULES} from './audioRules';
import {TRAINING_RULES} from './trainingRules';
import {FIELD_CHARACTER_GEOMETRY,LEGACY_CHARACTER_GEOMETRY,usesBodyFacing,type CharacterGeometryVersion} from '../targets/characterProfile';
import {footstepProfile} from '../../config/footsteps';
import {angularGain} from '../input/sensitivity';
import {TacticalHearing} from '../tactical/Hearing';
import {obstaclesFor} from '../tactical/map';
import {RANGE_CONSOLE_TARGET_Z,RANGE_CONSOLE_VERSION,RangeConsole,rangeConsoleButtonAt,rangeConsoleObstacles} from '../../training/range/RangeConsole';
import {CURRENT_MAP_GEOMETRY,LEGACY_MAP_GEOMETRY,type MapGeometryVersion} from '../tactical/courseArchitecture';
import { Ray, Vector3, MathUtils } from 'three';
import type {AltFire} from '../../config/arsenal';
import type {ReferenceSpread} from '../../config/valorantReference';
/** Bucky air-burst pellet cone after detonation (deg). Provisional: not published. */
const AIRBURST_CONE=4;
import {ListenSession} from '../../training/listen/ListenSession';
import {LISTEN_MAP,type ListenSound} from '../../training/listen/listenTypes';
import {FIXED_DT} from './FixedClock';
import {clearEdgeInput,stepTick} from '../../../packages/vwe-physics/src/step/tick';
import type { Mode, Settings, PracticeMap, WeaponId, InputState, PelletTrace, ShotEvent, KillEvent, DirectionResponse, SessionData, HitZone, MeleeEvent, GunId } from '../types';
import { Movement } from '../movement/Movement';
import { Braking } from '../movement/Braking';
import { Weapon } from '../weapons/Weapon';
import {GunplayRecoil,recoilFollow} from '../weapons/GunplayRecoil';
import { Target } from '../targets/Target';
import { SeededRandom } from './random';
import { damageAt, WEAPON_ORDER, ALL_GUNS, EQUIP_ORDER, ARSENAL_EQUIP_ORDER, ARSENAL_WEAPONS, GUNPLAY_WEAPONS, KNIFE_ATTACKS, weaponProfilesFor, type KnifeAttack, type WeaponProfile } from '../../config/weapons';
import { MODES } from '../../training/modes/modes';
import { PRECISION_LAYOUT_DISTANCE } from '../../training/coach/drillConditions';
import { castWeaponShot,castShot, type HitResult } from '../collision/shoot';
import { summarize } from '../../training/analytics/statistics';
import { LifetimeStats } from '../../training/analytics/LifetimeStats';
import {emptyInput,type Vec3} from '../types';
export const DETAIL_LIMIT=2048;
/** What the bots of a group carry when the player asked for mixed weapons. */
const SQUAD_WEAPONS:readonly WeaponId[]=['rifleA','rifleB','rifleA','sheriff'];
/** From a bot's head down to its chest (m). */
const SMOKE_CHEST=.48;
/** Bots that came into a site look this far (m) round it. */
const SEARCH_MARGIN=4;
const DEG=Math.PI/180;
/** audio-v8: the push-off of a jump, heard like a footstep. */
export interface JumpSoundEvent extends FootstepEvent {kind:'jump';}
/** The simulation proper. Use `Simulation`, which runs it under its math mode. */
class SimulationCore {
  readonly options:SimulationOptions;readonly scenario:CompiledScenario|null;exercise:Exercises|null=null;readonly movementPractice=new MovementPractice();private practiceBounds:readonly number[]=[];
  readonly renderedTargets=new RenderedTargets();private pendingFireFrame:RenderedTargetFrame|undefined;private pendingFireStamp:number|null=null;
  captureFireView(stamp:number){this.pendingFireStamp=stamp;this.pendingFireFrame=this.renderedTargets.copyForShot(stamp);}
  clearFireView(){this.pendingFireFrame=undefined;this.pendingFireStamp=null;}
  defenders:DefenderAI|null=null;lifeGeneration=0;private retrySignature='';
  /** 12.53 1:1 duel: round recorder and the time the next round starts. */
  duel:DuelRecorder|null=null;
  /** 13.23 hold practice: plans the rounds and measures how the angle was held (rounds restart like a duel's). */
  hold:HoldSession|null=null;
  /** One of the four weapon tasks: places its targets, or counts its duel rounds. */
  weaponTask:WeaponTaskRun|null=null;
  /** 13.45 clutch rounds against several bots. Only with the session option. */
  clutch:ClutchSession|null=null;
  /** 13.46 site defence and retake. Only with the session option. */
  site:SiteSession|null=null;
  /** The beacon of a site round makes a sound (the runtime plays it). */
  onSiteSound?:(sound:SiteSound)=>void;
  /** 13.47 rounds with smoke or flashes. Only with the session option. */
  smoke:SmokeSession|null=null;
  /** Deathmatch: bots come back after they fall, until the clock runs out. Only with the session option. */
  deathmatch:DeathmatchSession|null=null;
  /** A flash makes a sound (the runtime plays it). */
  onFlashSound?:(sound:FlashSound)=>void;
  /** The rounds against a group, whichever training they belong to. */
  get squadRounds():ClutchSession|SiteSession|SmokeSession|DeathmatchSession|null{return this.clutch??this.site??this.smoke??this.deathmatch;}
  /** 13.42 adaptive bot of a duel or of rounds against a group: its difficulty follows the player's results. Only with the session option. */
  adaptive:AdaptiveBot|null=null;
  private duelResetAt:number|null=null;
  private duelBriefed=false;
  onDuelRound?:()=>void;
  /** 13.10 real-time 1:1: the other player in the duel bot's place (attachVersus). */
  versus:VersusOpponent|null=null;
  /** 13.10: this player died in life `life` (the runtime tells the other player). */
  onVersusDeath?:(life:number)=>void;
  /** combat-v18: the last bullet that slowed this player. Set by a hit only, so earlier checksums stay the same. */
  declare playerTag?:Tag;
  private readonly duelEye=new Vector3();
  private readonly duelView=new Vector3();
  private readonly duelHead=new Vector3();
  clearMovementInput(){this.movement.clearJumpInput();}
 get scopeZoom(){return this.weaponId==='operator'?this.weapon.scopeZoom:1+(this.weapon.profile.adsZoom-1)*this.adsAmount;}
 get scopeLevel(){return this.weaponId==='operator'?this.weapon.scopeLevel:0;}
 readonly practiceMap:PracticeMap;level:TacticalLevel|null=null;angles:AngleTraining|null=null;
  /** Fundamentals drill on the 12.25 drill maps (replaces angle/defender logic there). */
  drill:FundamentalsDrill|null=null;exposure:Exposure;tap:TapDrill;adsChangedAt=0;stoppedAt:number|null=null;readonly obstacles;footsteps:Footsteps;hearing:TacticalHearing|null=null;
  onFootstep:((event:FootstepEvent)=>void)|null=null;
  /** 13.38 hearing drill, or null. onListenSound plays what the player is to place. */
  listen:ListenSession|null=null;onListenSound:((sound:ListenSound)=>void)|null=null;
  landings=new Landings();onLanding:((event:LandingSoundEvent)=>void)|null=null;
  /** audio-v8 jump push-off sounds (display journal; bots hear them through `hear`). */
  onJump:((event:JumpSoundEvent)=>void)|null=null;jumpSounds:JumpSoundEvent[]=[];jumpSoundEvents=0;silentJumps=0;

  operatorStats={scopedShots:0,scopedHits:0,unscopedShots:0,unscopedHits:0,holdingSeconds:0,scopeTransitions:0,recoverySamples:0,recoverySum:0,highGroundShots:0,highGroundHits:0,
    missedRecoverySeconds:0};
  private operatorLastShot:number|null=null;
  private emptySummary=summarize([],[],[],{samples:0,onHead:0,errorSquared:0});
  stats=new LifetimeStats();ads=false;adsAmount=0;previousAdsAmount=0;weapons:Record<WeaponId,Weapon>;
  /** Guns this session carries: the original four, plus the arsenal under arsenal-v14. */
  private get gunIds():readonly GunId[]{return this.weapons.classic?ALL_GUNS:WEAPON_ORDER;}time=0;ticks=0;running=false;completed=false;movement=new Movement();braking=new Braking();weapon:Weapon;
  /**
   * 13.20 aim reference per shot, kept beside the shot so the replay checksum (which serialises
   * s.shots) is unchanged; snapshot() puts it on the saved shots for the AI coach.
   */
  /** 13.25: the path of every pellet of a shot, for drawing only. Kept beside the shot so replays and checksums stay the same. */
  private pelletTraces=new WeakMap<ShotEvent,PelletTrace[]>();private pelletPaths:PelletTrace[]=[];
  pelletsOf(shot:ShotEvent):readonly PelletTrace[]{return this.pelletTraces.get(shot)??[];}
  private aimReferences=new WeakMap<ShotEvent,NonNullable<ShotEvent['aimReference']>>();
  yaw=0;pitch=0;targets:Target[]=[];shots:ShotEvent[]=[];kills:KillEvent[]=[];reactions:DirectionResponse[]=[];
  tracking={samples:0,onHead:0,errorSquared:0};lastHitAt=-100;lastHit='miss';lastEarlyAt=-100;lastShotAt=-100;
  origin=new Vector3();direction=new Vector3();ray=new Ray();hit:HitResult={zone:'miss',target:null,point:new Vector3(),distance:150};
  private exposureLabels:string[]=[];
  private readyAt=(id:number)=>(this.targets[id]?.spawnAt??0)+BOT_DIFFICULTY[this.settings.botDifficulty].reaction;
  private rng:SeededRandom;
  private targetPoint=new Vector3();
  private targetDirection=new Vector3();
  onShot:((shot:ShotEvent)=>void)|null=null;onKill:(()=>void)|null=null;onFinish:(()=>void)|null=null;
  /** 13.14: the free range's shootable settings console, or null. onRangeConsole hands a pressed setting to the app so it is saved. */
  rangeConsole:RangeConsole|null=null;onRangeConsole:((patch:Partial<Settings>)=>void)|null=null;
  /** Knife attacks: readiness, last attack and a presentation callback. Melee never creates a ShotEvent. */
  meleeReadyAt=0;meleeSerial=0;lastMelee:MeleeEvent|null=null;onMelee:((event:MeleeEvent)=>void)|null=null;
  private currentInput!:InputState;
  private pendingBrakeShot:ShotEvent|null=null;
  private physicsTransitions:{time:number;profile:string;preset:string|null}[]=[];
  constructor(public mode:Mode,public weaponId:WeaponId,public settings:Settings,options:SimulationOptions={},readonly rules:SimulationRulesId=CURRENT_SIMULATION_RULES,
    readonly characterGeometry:CharacterGeometryVersion=rules===LEGACY_SIMULATION_RULES?LEGACY_CHARACTER_GEOMETRY:FIELD_CHARACTER_GEOMETRY,
    /** 12.61: new sessions (current rules) run on portable math; historical rule sets and replays recorded before keep 'native'. */
    readonly math:MathMode=defaultMathFor(rules),
    /** 13.12: tactical course collision. Replays without the header field play back as grid-1. */
    readonly mapGeometry:MapGeometryVersion=rules===CURRENT_SIMULATION_RULES||rules===STANCE_SIMULATION_RULES||rules===COMBAT_SIMULATION_RULES||rules===GUNPLAY_SIMULATION_RULES||rules===GAMEPLAY_SIMULATION_RULES||rules===AIR_CONTROL_SIMULATION_RULES?CURRENT_MAP_GEOMETRY:LEGACY_MAP_GEOMETRY){
    this.movement.setSimulationRules(rules);
    this.options=validateSessionOptions(options);this.scenario=this.options.scenario?compileScenario(this.options.scenario):null;
    if(this.options.exercise||this.scenario||this.options.listen)this.mode='free';
    if(this.options.weaponTask){this.mode='free';this.weaponId=this.options.weaponTask.weapon;}
    if(this.scenario)this.weaponId=this.scenario.weapon;
    this.settings={...settings,...this.scenario?.settingsPatch,...(this.options.listen?{practiceMap:LISTEN_MAP,drill:'none' as const}:{}),...(this.options.exercise?{practiceMap:'range' as const,duration:60,drill:'none' as const,targetCount:1,analysisWall:false}:{}),
      bindings:{...settings.bindings}};
    mode=this.mode;weaponId=this.weaponId;settings=this.settings;
    // The listening room is only for the hearing drill: without its option there would be nothing to do in it.
    this.practiceMap=mode==='free'&&(settings.practiceMap!==LISTEN_MAP||this.options.listen)?settings.practiceMap:'range';
    this.settings.practiceMap=this.practiceMap;
    const consoleOn=this.options.rangeConsole===RANGE_CONSOLE_VERSION&&mode==='free'&&this.practiceMap==='range',mapObstacles=obstaclesFor(this.practiceMap,this.mapGeometry);
    this.obstacles=consoleOn?rangeConsoleObstacles(mapObstacles):mapObstacles;
    if(consoleOn)this.rangeConsole=new RangeConsole(settings.seed);
    this.movement.obstacles=this.obstacles;
    this.movement.configurePhysics(this.settings,0);
    this.physicsTransitions.push({time:0,profile:this.movement.profile.id,preset:this.movement.profile.preset});
    this.footsteps=new Footsteps(footstepProfile(this.settings));this.footsteps.onStep=e=>{
      if(this.rules==='legacy-v2')e.material=this.practiceMap==='complex'?zoneAt(e.position)?.material:undefined;
      else{e.surfaceId=resolveGroundSurface(this.practiceMap,this.obstacles,e.position,this.rules,this.movement.profile);e.material=SURFACES[e.surfaceId].footstepSoundProfile;}
      this.hearing?.hear(e);this.angles?.hear(e);this.defenders?.hear(e);this.onFootstep?.(e);
    };
    this.landings.resetEncounter(this.movement);
    this.landings.onLanding=e=>{if(this.rules!=='legacy-v2'){e.surfaceId=resolveGroundSurface(this.practiceMap,this.obstacles,e.position,this.rules,this.movement.profile);
      e.material=SURFACES[e.surfaceId].footstepSoundProfile;}
      this.hearing?.hear(e);
      this.angles?.hear(e);
      this.defenders?.hear(e);
      this.onLanding?.(e);};
    if(this.practiceMap==='tactical'){this.movement.position.set(-7,0,13);this.movement.previous.copy(this.movement.position);}

    this.level=levelFor(this.practiceMap,this.mapGeometry);
    this.exposureLabels=this.level?.angles.map(a=>a.label)??[];
    if(this.level){this.yaw=this.level.entryYaw??0;
      this.movement.position.set(this.level.spawn.x,this.level.spawn.y,this.level.spawn.z);
      this.movement.previous.copy(this.movement.position);}
    this.tap=new TapDrill(settings.drill);
    const profiles:Partial<Record<WeaponId,WeaponProfile>>={...weaponProfilesFor(usesCurrentWeapons(rules)),...(usesArsenalRules(rules)?ARSENAL_WEAPONS:{}),
      ...(usesGunplayRules(rules)?GUNPLAY_WEAPONS:{})};
      this.weapons=Object.fromEntries((usesArsenalRules(rules)?ARSENAL_EQUIP_ORDER:EQUIP_ORDER).map((id,i)=>[id,new Weapon(profiles[id]!,settings.seed+i*907)])) as Record<WeaponId,Weapon>;
        this.weapon=this.weapons[weaponId];this.configureAmmo();this.rng=new SeededRandom(settings.seed^0xF91);
    for(let i=0;i<(mode==='free'?12:mode==='tracking'&&settings.behavior==='peek'?1:this.coached?settings.targetCount:MODES[mode].count);i++){
      const behavior=mode==='tracking'||mode==='free'||this.coached||settings.drill==='stopMoving'?settings.behavior:'stationary';
      const t=new Target(i,behavior,new SeededRandom(settings.seed+i*139+1),this.characterGeometry);
      this.targets.push(t);
      if(this.practiceMap!=='tactical')this.spawn(t);
      if(mode==='free'){t.enabled=i<Math.min(settings.targetCount,settings.behavior==='peek'?1:12)&&!settings.analysisWall;
        t.active=t.enabled;}
    }
    this.exposure=new Exposure(this.targets.length);
    const drillKind=(courseFor(this.practiceMap) as {drill?:import('../../config/mapCourses').FundamentalsDrillKind}|undefined)?.drill;
    if(this.level&&!this.scenario&&drillKind){this.drill=new FundamentalsDrill(drillKind,this.level,this.targets,new SeededRandom(settings.seed^0xD411));
      this.drill.onRoundReset=()=>this.restartDrillRound();
      this.drill.reset(this.time);}
    if(this.level&&!this.scenario&&!this.drill&&!this.options.listen&&this.practiceMap!=='complex'){this.angles=new AngleTraining(this.level,this.targets,new SeededRandom(settings.seed^0xA661),this.settings);
      this.resetTargets();}
    if(!this.scenario&&this.practiceMap==='complex'){const zone=zoneForScenario(settings.peekScenario);
      if(zone){this.movement.position.set(zone.entry.x,zone.entry.y,zone.entry.z);
      this.movement.previous.copy(this.movement.position);
      this.yaw=zone.center.z>0?Math.PI:0;}
      this.resetTargets();
      this.defenders=new DefenderAI(this.targets,this.obstacles,this.settings,this.level!.spawn,settings.seed,activeAngles(settings.peekScenario).slice(0,settings.targetCount));}
    if(this.practiceMap==='tactical'){this.hearing=new TacticalHearing(this.targets,new SeededRandom(settings.seed^0xF007));this.resetTargets();}
    if(this.level&&!this.scenario&&!this.drill&&this.level.angles.length&&this.practiceMap!=='complex')this.defenders=new DefenderAI(this.targets,this.obstacles,this.settings,this.level.spawn,
      settings.seed,this.level.angles);
    const minX=Math.min(...this.obstacles.map(o=>o.box.min.x)),minZ=Math.min(...this.obstacles.map(o=>o.box.min.z));
    this.practiceBounds=this.level?.bounds??[minX,minZ,Math.max(...this.obstacles.map(o=>o.box.max.x))-minX,Math.max(...this.obstacles.map(o=>o.box.max.z))-minZ];
    if(this.scenario){this.angles=null;this.hearing=null;this.movement.reset(this.scenario.spawn,0,true);this.yaw=this.scenario.yaw;this.pitch=this.scenario.pitch;this.applyScenarioTargets();}
    this.defenders?.setSimulationRules(this.rules);
    if(this.defenders&&isDuelMap(this.practiceMap)){this.duel=new DuelRecorder(this.weaponId);
      if(this.options.adaptive){this.adaptive=new AdaptiveBot(this.options.adaptive);this.followAdaptive();this.adaptive.begin();}}
    if(this.options.clutch){
      if(!this.defenders||!isClutchMap(this.practiceMap))throw new Error('이 맵에서는 클러치 훈련을 할 수 없습니다.');
      this.angles=null;this.clutch=new ClutchSession(this.practiceMap,this.options.clutch,settings.seed^0xC1A7);
      if(this.options.adaptive)this.adaptive=new AdaptiveBot(this.options.adaptive);
      this.resetEncounter();}
    if(this.options.site){
      if(!this.defenders||!isSiteMap(this.practiceMap))throw new Error('이 맵에서는 거점 훈련을 할 수 없습니다.');
      this.angles=null;this.site=new SiteSession(this.practiceMap,this.options.site,settings.seed^0x517E);
      if(this.options.adaptive)this.adaptive=new AdaptiveBot(this.options.adaptive);
      this.resetEncounter();}
    if(this.options.smoke){
      if(!this.defenders||!isSmokeMap(this.practiceMap))throw new Error('이 맵에서는 연막과 섬광 훈련을 할 수 없습니다.');
      this.angles=null;this.smoke=new SmokeSession(this.practiceMap,this.options.smoke,settings.seed^0x50CE);
      if(this.options.adaptive)this.adaptive=new AdaptiveBot(this.options.adaptive);
      this.resetEncounter();}
    if(this.options.deathmatch){
      if(!this.defenders||!isClutchMap(this.practiceMap))throw new Error('이 맵에서는 데스매치를 할 수 없습니다.');
      this.angles=null;this.deathmatch=new DeathmatchSession(this.practiceMap,this.options.deathmatch,settings.seed^0xDEA7);
      if(this.options.adaptive)this.adaptive=new AdaptiveBot(this.options.adaptive);
      this.resetEncounter();}
    if(this.defenders&&isHoldMap(this.practiceMap)){this.hold=new HoldSession(courseFor(this.practiceMap)!,settings.seed^0xB01D,this.weaponId,this.options.hold);this.resetEncounter();}
    if(this.options.listen){this.listen=new ListenSession(settings.seed^0x115E,this.options.listen);this.resetTargets();}
    if(this.options.exercise){this.exercise=new Exercises(this.options.exercise,this.settings.seed);this.exercise.initialize(this);}
    if(this.options.weaponTask){this.weaponTask=new WeaponTaskRun(this.options.weaponTask,this.settings.seed);
      if(this.weaponTask.range!==(this.practiceMap==='range')||!this.weaponTask.range&&!this.duel)throw new Error('무기 과제에 맞지 않는 훈련장입니다.');
      this.weaponTask.initialize(this);}
  }
  private movementContext(){return{movement:this.movement,map:this.practiceMap,bounds:this.practiceBounds,yaw:this.yaw,pitch:this.pitch,time:this.time,ticks:this.ticks};}
  trainingAction(action:MovementAction):MovementActionResult{
    if(this.listen||this.squadRounds)return{ok:false,message:'이 훈련에서는 이동 연습 도구를 쓸 수 없습니다.'};
    if(!isMovementAction(action)||!this.settings.movementTools?.enabled||this.weaponTask)return{ok:false,message:'이동 연습 도구를 먼저 켜세요.'};
    const result=this.movementPractice.action(action,this.movementContext());
    if(result.ok&&result.restored){
      this.yaw=result.restored.yaw;this.pitch=result.restored.pitch;this.braking=new Braking();this.pendingBrakeShot=null;this.stoppedAt=null;
      this.clearFireView();this.renderedTargets.clear();this.footsteps.resetEncounter();this.landings.resetEncounter(this.movement);
      if(this.currentInput)Object.assign(this.currentInput,emptyInput());
    }
    return result;
  }
  trainingState(){return{options:this.options,exercise:this.exercise?.integrityState()??null,movement:this.movementPractice.trainingState(),
    ...(this.weaponTask?{weaponTask:this.weaponTask.integrityState()}:{})};}
  private scenarioSectors:ReturnType<typeof selectScenarioPlacements>=[];
  private applyScenarioTargets(){
    if(!this.options.scenario||!this.scenario)return;
    const sectors=selectScenarioPlacements(this.options.scenario,this.lifeGeneration);
    this.exposureLabels=sectors.map(a=>a.label);
    this.scenarioSectors=sectors;
    const chained=this.options.scenario.rules.arrival==='after-clear';
    for(const target of this.targets){
      target.enabled=false;
      target.active=false;
      if(!this.scenario.entryGate&&(!chained||target.id===0))this.activateScenarioTarget(target.id);
    }
    if(this.defenders){this.defenders.setSectors(sectors);this.defenders.retry();}
    else this.defenders=new DefenderAI(this.targets,this.obstacles,this.settings,this.scenario.spawn,this.settings.seed,sectors,this.options.scenario.rules.defenderPolicy);
    this.defenders.setSimulationRules(this.rules);this.exposure.reset();
  }
  private activateScenarioTarget(index:number){
    const sector=this.scenarioSectors[index],target=this.targets[index];
    if(!sector||!target||target.enabled)return;
    target.enabled=true;
    target.scale=1;
    target.behavior='stationary';
    target.speedMultiplier=1;
    target.spawn(sector.position.x,sector.position.z,this.time,sector.position.y);
  }
  /** training-v7: on training maps eliminated bots come back after the set
   * delay (scenario drills and exercises keep their own rules). */
  get botsReturn(){return !this.duel&&!this.hold&&!this.squadRounds&&usesTrainingRules(this.rules)&&this.settings.botRespawn&&!this.scenario&&!this.exercise&&!this.drill&&!!(this.defenders||this.angles);}
  /** A returning bot takes its post or one of the post's alternative spots,
   * so the player cannot pre-aim the exact same pixel every time. */
  private respawnBot(t:Target){
    // Angle-only maps reuse their own spawn, which also resets the bot's memory.
    if(!this.defenders&&this.angles){this.angles.spawn(t,this.time,this.rules);
      if(!t.active&&t.enabled){const a=this.level!.angles[t.id];
      t.spawn(a.position.x,a.position.z,this.time,a.position.y);}
      return;}
    const post=this.practiceMap==='complex'?activeAngles(this.settings.peekScenario).slice(0,this.settings.targetCount)[t.id]:this.level?.angles[t.id];
    if(!post){t.enabled=false;return;}
    const options=[post.position,...(post.alternatives??[])].filter(p=>standingSpace(this.obstacles,p,.4));
    const spot=options.length?options[Math.floor(this.rng.next()*options.length)]:post.position;
    // Scale and speed stay as the map placed them (e.g. the target size setting).
    t.difficulty=this.settings.botDifficulty;t.spawn(spot.x,spot.z,this.time,spot.y);
  }
  /** training-v7: gunfire is loud. Bots that cannot see the player hear the
   * shot at the shooter's position (the suppressed Phantom carries less far)
   * and react through the same sound memory as footsteps. */
  /** Footstep audibility threshold for this tick. audio-v8 scales it with the
   * held weapon's run speed, so walking is silent with every weapon (knife
   * walking is 3.24 m/s, above the rifle-based 2.7 m/s). */
  get footstepAudibleVelocity(){const base=this.footsteps.profile.audibleVelocity;
    if(!usesAudioRules(this.rules))return base;
    const reference=this.movement.weaponSpeedReference;
    return base*(this.weapon.profile.movementSpeed??reference)/reference;}
  /** audio-v8: a jump pushes off audibly, unless the player was already
   * crouched (depth at takeoff >= silentTakeoffCrouch). */
  private emitJumpSound(){
    const hop=this.movement.lastJump();if(!hop)return;
    if(this.movement.crouch>=(usesBrakingRules(this.rules)?CROUCH_REFERENCE.silentTakeoffCrouch:AUDIO_RULES.silentTakeoffCrouch)){this.silentJumps++;return;}
    const position={...hop.position},surfaceId=resolveGroundSurface(this.practiceMap,this.obstacles,position,this.rules,this.movement.profile);
    const e:JumpSoundEvent={kind:'jump',id:++this.jumpSoundEvents,timestamp:hop.time,position,radius:this.settings.stepHearingRadius,speed:hop.speed,surfaceId,
      material:SURFACES[surfaceId].footstepSoundProfile};
    this.jumpSounds.push(e);if(this.jumpSounds.length>16)this.jumpSounds.shift();
    this.hearing?.hear(e);this.angles?.hear(e);this.defenders?.hear(e);this.onJump?.(e);
  }
  /** Speed below which shots have no movement penalty (counter-strafe analysis). */
  get accuracyThreshold(){return usesReferenceRules(this.rules)?this.movement.accuracyLimit:this.weaponId==='operator'?5.13*.72*.15:this.movement.profile.accuracyVelocityThreshold;}
  /** reference-v11: true while slowing from above the walking band (patch 0.50). */
  private runningAccuracy=false;
  private hearGunfire(){
    if(!usesTrainingRules(this.rules)||!(this.defenders||this.angles))return;
    const p=this.movement.position,radius=this.weaponId==='rifleB'?TRAINING_RULES.suppressedGunfireRadius:TRAINING_RULES.gunfireRadius;
    const e={id:-1,timestamp:this.time,position:{x:p.x,y:p.y,z:p.z},radius,kind:'gunfire'} as unknown as FootstepEvent;
    if(this.defenders)this.defenders.hear(e);else this.angles?.hear(e);
  }
  /** 13.35: a timed coach drill (13.40: and a part of the skill test) sets its own targets; every other timed session keeps the mode's fixed layout. */
  private get coached(){return !!(this.options.coach||this.options.skillTest)&&this.mode!=='free';}
  private spawn(t:Target){
    const free=this.mode==='free'||this.coached;
    t.difficulty=this.settings.botDifficulty;t.scale=free?this.settings.targetSize:1;t.speedMultiplier=free?this.settings.targetSpeed:1;
    if(this.angles){this.angles.spawn(t,this.time,this.rules);return;}
    if(this.hearing){this.hearing.spawn(t,this.time,this.movement.position.x,this.movement.position.z);return;}

    const positions=[[-6,-19],[-3,-15],[0,-21],[3,-17],[6,-23]];
    let x:number,z:number;
    if(this.mode==='free'){
      x=t.behavior==='peek'?6.4:(t.id-(this.settings.targetCount-1)/2)*Math.min(2.6,17/this.settings.targetCount);z=5-this.settings.targetDistance+this.rng.range(-0.3,0.3);
      if(t.behavior==='peek')z=-18.5;
      if(t.behavior==='appearing'){x=this.rng.range(-8,8);z=5-this.settings.targetDistance+this.rng.range(-1,1);}
      const flick=this.rangeConsole?.profile;
      if(flick&&t.id===0){t.scale=flick.size;({x,z}=this.rangeConsole!.placement((px,pz)=>this.flickSpot(px,pz,flick.size)));}
      else if(this.rangeConsole)z=Math.min(z,RANGE_CONSOLE_TARGET_Z);
    }else if(this.mode==='spray'){x=-4;z=-19;}else if(this.mode==='tracking'){
      x=t.behavior==='peek'?6.4:([-7,-2.5,2.5,7][t.id]);z=t.behavior==='peek'?-18.5:-16-t.id*2.6;
    }else{[x,z]=positions[t.id%positions.length];x+=this.rng.range(-0.7,0.7);z+=this.rng.range(-1.8,1.8);
      // A coach drill keeps the layout's angles and moves it to the drill's distance.
      if(this.coached){const near=this.settings.targetDistance/PRECISION_LAYOUT_DISTANCE;
        z=5+(z-5)*near;
        if(t.behavior!=='appearing')x*=near;
        // Anywhere across the range, but never inside cover or behind it.
        else for(let tries=0;tries<12;tries++){x=this.rng.range(-8,8);if(this.flickSpot(x,z,t.scale))break;}}}
    t.spawn(x,z,this.time);
  }
  /** Whether a weapon task's target can stand here in plain sight. */
  clearSpot(x:number,z:number){return this.flickSpot(x,z,1);}
  /** A flick target needs room to stand and a clear line from the player's eye to its head. */
  private flickSpot(x:number,z:number,scale:number){const eye=this.movement.position,height=this.movement.eyeHeight;
    return standingSpace(this.obstacles,{x,y:0,z},.4*scale)&&visibleBetween(this.obstacles,{x:eye.x,y:eye.y+height,z:eye.z},{x,y:1.6*scale,z},this.rules);}
  look(deltaX:number,deltaY:number){
    const degrees=angularGain(this.settings,this.ads,this.weaponId==='operator'?this.scopeZoom:this.weapon.profile.adsZoom,
      this.weaponId==='operator'&&this.scopeLevel>0?this.scopeLevel as 1|2:undefined);
    const {recoil,profile}=this.weapon;
    const [pitch,yaw]=recoil instanceof GunplayRecoil?recoil.counter(-deltaY*degrees,-deltaX*degrees,this.recoilFollow,profile.cameraScale)
      :recoil.compensate(-deltaY*degrees,-deltaX*degrees,profile.cameraScale);
    this.yaw+=yaw*DEG;this.pitch=MathUtils.clamp(this.pitch+pitch*DEG,-1.48,1.48);
  }
  /** Share of the recoil the camera shows: all of it before gunplay-v17; since then part of it from the hip and all of it aimed. */
  get recoilFollow(){return recoilFollow(this.weapon.profile,this.adsAmount);}
  get viewYaw(){return this.yaw+this.weapon.recoil.cameraYaw*this.recoilFollow*DEG;}
  get viewPitch(){return MathUtils.clamp(this.pitch+this.weapon.recoil.cameraPitch*this.recoilFollow*DEG,-1.55,1.55);}
  get bulletYaw(){return this.yaw+this.weapon.recoil.yaw*DEG;}
  get bulletPitch(){return this.pitch+this.weapon.recoil.pitch*DEG;}
  viewDirection(out:Vector3){const y=this.viewYaw,p=this.viewPitch;return out.set(-Math.sin(y)*Math.cos(p),Math.sin(p),-Math.cos(y)*Math.cos(p));}
  /** One fixed 1/120 s tick. The phases run in this exact order; replay checksums depend on it. */
  /** VWE 6.6: VWE owns the tick order (gate, aim, movement, settle, targets, combat, weapons). */
  step(dt:number,input:InputState){stepTick(this,dt,input);}
  tickGate(input:InputState){input=this.stepRoundGate(input);this.currentInput=input;return input;}
  tickAim(dt:number,input:InputState){this.stepAim(dt,input);}
  tickMovement(dt:number,input:InputState){this.stepMovement(dt,input);}
  tickSettle(){this.settlePendingBrakeShot();}
  tickTargets(dt:number){this.stepTargets(dt);}
  tickCombat(dt:number){return this.stepCombat(dt);}
  tickWeapons(dt:number,input:InputState){this.stepWeapons(dt,input);}
  tickAfter(dt:number){this.exercise?.afterStep(this,dt);this.weaponTask?.afterStep(this,this.ads&&this.adsChangedAt===this.time);}
  tickFinished(){
    if(this.weaponTask)return this.weaponTask.done(this)&&(this.weaponTask.range||this.duelResetAt!==null&&this.time+1e-9>=this.duelResetAt);
    const limit=this.scenario?this.options.scenario!.rules.duration:this.mode!=='free'||this.practiceMap==='complex'&&this.settings.peekingTimed?this.settings.duration:null;
    return !!this.exercise?.completed||!this.exercise&&limit!==null&&this.time+1e-9>=limit||!!this.listen?.done||!!(this.hold??this.squadRounds)?.done&&this.duelResetAt!==null&&this.time+1e-9>=this.duelResetAt;
  }
  tickFinish(){this.onFinish?.();}
  /** Duel: between rounds the player is frozen, then both sides reset. */
  private stepRoundGate(input:InputState):InputState{
    if(this.listen)return this.stepListen(this.listen,input);
    // 12.53 duel: between rounds the player is frozen; then both sides reset.
    if((this.duel||this.hold||this.squadRounds)&&this.duelResetAt!==null){if(this.time+1e-9>=this.duelResetAt&&!this.hold?.done&&!this.squadRounds?.done&&!this.weaponTask?.done(this)){this.duelResetAt=null;
      this.resetEncounter();
      this.duelBriefed=false;
      if(this.versus&&this.finishVersus())return emptyInput();
      this.duel?.roundStarted(this.time);
      this.onDuelRound?.();}else input=emptyInput();}
    // 13.10: wait for the other player; its first arrival starts the first round from the spawns.
    if(this.versus&&!this.versus.ready())return emptyInput();
    if(this.versus&&!this.versus.started){this.versus.started=true;this.resetEncounter();}
    if(this.versus&&!this.versus.alive)return emptyInput();
    if(this.site?.running)return this.stepBeacon(this.site,input);
    return input;
  }
  /** 13.46: the player at the beacon. Switching it off takes both hands: no steps and no shots until the key is let go. */
  private stepBeacon(site:SiteSession,input:InputState):InputState{
    const {position,grounded}=this.movement,work=site.defuse(!!input.use,grounded,position,FIXED_DT,this.time,this.siteSound);
    if(work==='no')return input;
    if(work==='done')this.endSite('defused');
    const still={...emptyInput(),crouch:input.crouch,...(input.movementYaw!==undefined?{movementYaw:input.movementYaw}:{})};
    clearEdgeInput(input);
    return still;
  }
  private readonly siteSound=(sound:SiteSound)=>{
    if(sound.kind==='defuse'&&this.defenders?.squad instanceof SiteMind)this.defenders.squad.hearDefuse(sound.position,this.time,this.targets);
    this.onSiteSound?.(sound);
  };
  /** 13.38 hearing drill: the player stands still, and the trigger points at the sound instead of firing. */
  private stepListen(listen:ListenSession,input:InputState):InputState{
    const {x,y,z}=this.movement.position,shoot=(input.firePresses??0)>0,again=input.reload;
    // The gate hands on a fresh input, so the presses of this tick are used up here.
    clearEdgeInput(input);
    for(const sound of listen.step({time:this.time,yaw:this.viewYaw,pitch:this.viewPitch,feet:{x,y,z}},shoot,again))this.onListenSound?.(sound);
    return emptyInput();
  }
  /** Number keys 1-3 answer how far away a sound was, and on which floor. */
  answerListen(key:number){return this.listen?.answer(key,this.time)??false;}
  /** Scope, ADS state and the ADS blend. */
  private stepAim(dt:number,input:InputState){
    this.weapon.configureScope(this.settings);this.weapon.updateScope(this.time,dt,input);
    const wants=input.ads&&this.weapon.profile.adsZoom>1,aims=usesGunplayRules(this.rules)?this.weapon.aims(this.time,wants,this.settings.operatorAutoRescope):wants;
    const wasAds=this.ads;this.ads=(this.weaponId==='operator'?this.weapon.ads:aims)&&this.weapon.reloadingUntil===null&&this.time>=this.weapon.equipUntil;
    if(wasAds!==this.ads){this.adsChangedAt=this.time;
      if(this.weaponId==='operator'&&this.ads)this.operatorStats.scopeTransitions++;}
    if(this.weaponId==='operator'&&this.ads&&this.movement.speed<.1&&this.movement.grounded)this.operatorStats.holdingSeconds+=dt;
    this.previousAdsAmount=this.adsAmount;this.adsAmount+=(Number(this.ads)-this.adsAmount)*(1-Math.exp(-Math.log(10)/Math.max(.04,this.weapon.profile.adsTransition)*dt));
  }
  /** Movement, map transfers, scenario gates, landings, braking state, footsteps. */
  private stepMovement(dt:number,input:InputState){
    this.movement.setWeaponContext(this.weaponId,this.weapon.profile.movementSpeed??this.movement.weaponSpeedReference,this.ads);
    this.movement.speedModifier=(this.weapon.profile.movementSpeed??this.movement.weaponSpeedReference)/this.movement.weaponSpeedReference*(this.ads?this.weapon.profile.adsMoveModifier:1)*(this.movement.profile.id==='valorant'?tagPace(this.playerTag,this.time):1);
    const movementYaw=input.movementYaw??this.yaw;
    this.braking.update(input,movementYaw,this.movement,this.time,this.accuracyThreshold);
    if(this.settings.movementTools?.enabled)this.movementPractice.beforeStep(this.movementContext());
    const jumpsBefore=this.movement.jumpCount;
    this.movement.step(input,movementYaw,dt,this.time);
    const transfer=this.level?.transfer,position=this.movement.position;
    if(transfer&&position.y<1.2&&Math.hypot(position.x-transfer.entry.x,position.z-transfer.entry.z)<.86){
      this.movement.reset(transfer.exit,this.time,true);this.footsteps.resetEncounter();this.landings.resetEncounter(this.movement);
      this.braking=new Braking();this.pendingBrakeShot=null;this.stoppedAt=this.time;this.clearFireView();this.renderedTargets.clear();
    }
    const gate=this.scenario?.entryGate;
    if(gate&&!this.targets[0].enabled&&crossesEntryGate(gate,this.movement.previous,this.movement.position)){
      const count=this.options.scenario?.rules.arrival==='after-clear'?1:this.scenarioSectors.length;
      for(let index=0;index<count;index++)this.activateScenarioTarget(index);
    }
    if(this.settings.movementTools?.enabled)this.movementPractice.afterStep(this.movementContext());
    this.landings.step(this.movement,this.time,dt,this.rules==='legacy-v2'?p=>this.practiceMap==='complex'?zoneAt(p)?.material:undefined:undefined,this.settings.stepHearingRadius,
      usesBrakingRules(this.rules)?CROUCH_REFERENCE.silentLandingBelow:usesConsistencyRules(this.rules)?CONSISTENCY_RULES.silentLandingBelow:.35);
    this.braking.observe(this.movement,this.time,this.accuracyThreshold);
    if(usesReferenceRules(this.rules)){
      // Patch 0.50: slowing from a run keeps running accuracy down to the deadzone.
      const m=this.movement,run=m.accuracyLimit/VALORANT_REFERENCE.deadzone,fraction=run>0?m.speed/run:0,slowing=m.desiredDirection.lengthSq()<1e-12||m.opposedInput;
      if(fraction>VALORANT_REFERENCE.walkAccuracy)this.runningAccuracy=true;else if(fraction<=VALORANT_REFERENCE.deadzone||!slowing)this.runningAccuracy=false;
    }if(this.movement.speed<=.035&&this.movement.grounded){this.stoppedAt??=this.time;}else this.stoppedAt=null;
    this.footsteps.step(this.movement,input.walk,dt,this.time,this.footstepAudibleVelocity);
    if(this.movement.jumpCount>jumpsBefore&&usesAudioRules(this.rules))this.emitJumpSound();
  }
  /** Completes the braking record of the last shot once the stop is known. */
  private settlePendingBrakeShot(){
    const pending=this.pendingBrakeShot,b=this.braking;
    if(pending&&pending.releaseTime===b.releaseTime){
      pending.brakingKind=b.kind;
      if(b.thresholdTime!==null&&pending.thresholdDelta===null){pending.thresholdDelta=pending.timestamp-b.thresholdTime;pending.brakingDuration=b.duration;}
      if(b.fullDuration!==null)pending.decelerationDuration=b.fullDuration;
      if(pending.thresholdDelta!==null&&pending.decelerationDuration!==null){this.stats.settleBrake(pending);this.pendingBrakeShot=null;}
    }else if(pending){this.stats.settleBrake(pending);this.pendingBrakeShot=null;}
  }
  /** Exercises, drills, facing and every bot's own step. */
  private stepTargets(dt:number){
    const asPlayer=usesFootworkRules(this.rules);
    this.exercise?.beforeTargets(this,dt);
    if(this.drill){this.origin.copy(this.movement.position);this.origin.y+=this.movement.eyeHeight;this.drill.step({time:this.time,eye:this.origin,direction:this.viewDirection(this.direction)},dt,asPlayer);}
    // 12.59 (field-agent-5): bots turn to face the player; defenders face their aim instead (DefenderAI).
    if(this.versus){this.versus.stepTarget(this.targets,this.time);return;}
    if(usesBodyFacing(this.characterGeometry))for(const t of this.targets)t.lookYaw=Math.atan2(this.movement.position.x-t.position.x,this.movement.position.z-t.position.z);
    for(const t of this.targets){if(this.drill)break;t.difficulty=this.settings.botDifficulty;if(!t.enabled)continue;
      if((this.mode==='free'||this.coached)&&t.behavior==='appearing'&&t.active&&this.time-t.spawnAt>2){t.eliminate(this.time);}
      if(!t.active&&this.botsReturn&&this.time-t.deadAt>=this.settings.botRespawnDelay)this.respawnBot(t);
      if(this.rangeConsole?.flick&&t.active&&this.rangeConsole.expired(t.spawnAt,this.time)){t.eliminate(this.time);this.rangeConsole.timedOut();}
      const respawnDelay=this.rangeConsole?.flick?this.rangeConsole.respawnDelay:this.mode==='free'?this.settings.spawnInterval:0.55;
      if(!this.exercise&&!this.weaponTask&&!this.defenders&&!this.angles&&!t.active&&this.time-t.deadAt>respawnDelay)this.spawn(t);
      if(this.defenders)continue;
      if(this.angles)this.angles.step(t,this.time,dt,asPlayer);else if(this.hearing)this.hearing.step(t,this.time,dt,asPlayer);else {t.step(this.time,dt,asPlayer);
        if(!standingSpace(this.obstacles,t.position,.4*t.scale)){t.position.copy(t.previous);
        t.velocity.set(0,0,0);
        t.direction*=-1;
        t.updatePose(this.time);}}
    }
  }
  /** combat-v18: a bullet that hit slows the player (docs/COMBAT_V18.md). */
  private tagPlayer(slow:number){if(usesCombatRules(this.rules))this.playerTag=tagBody(this.playerTag,this.time,slow);}
  /** combat-v18: a bullet that hit slows a bot. Shotguns lose most of it past 10 m. Like the player's slow, only with VALORANT movement. */
  private tagTarget(t:Target){
    if(!usesCombatRules(this.rules)||this.movement.profile.id!=='valorant'||!t.active)return;
    t.tag=tagBody(t.tag,this.time,tagSlow(!!this.weapon.profile.pellets,this.origin.distanceTo(t.position)));}
  /** Exercise hooks after the bots, defender AI and exposure. */
  /** Returns true when the player died this tick, which ends the tick here. */
  private stepCombat(dt:number):boolean{
    this.exercise?.afterTargets(this,dt);
    if(this.versus){if(this.duel)this.sampleDuel();return false;}
    if(this.defenders){const healthBefore=this.defenders.health;this.defenders.step(dt,this.time,{position:this.movement.position,velocity:this.movement.velocity,eyeHeight:this.movement.eyeHeight,crouch:this.movement.crouch,
      grounded:this.movement.grounded,yaw:this.viewYaw,pitch:this.viewPitch,scoped:this.weaponId==='operator'&&this.ads});
      if(this.defenders.health<healthBefore)this.tagPlayer(tagSlow(false,0));
      for(let i=0;i<this.defenders.memories.length;i++){const value=this.defenders.memories[i].exposure;
      this.exposure.values[i]=value;
      this.exposure.max=Math.max(this.exposure.max,value);}
      if(this.duel)this.sampleDuel();else if(this.hold)this.sampleHold(dt);else if(this.clutch)this.sampleClutch(this.clutch,dt);else if(this.site)this.sampleSite(this.site,dt);
      else if(this.smoke)this.sampleSmoke(this.smoke,dt);
      else if(this.deathmatch)this.sampleDeathmatch(this.deathmatch,dt);
      if(this.defenders.death&&this.deathmatch)this.fallInDeathmatch(this.deathmatch);
      else if(this.defenders.death&&(this.clutch??this.smoke))this.endSquad('loss');
      else if(this.defenders.death&&this.site)this.endSite('fell');
      else if(this.defenders.death&&this.hold){if(this.duelResetAt===null){this.hold.playerKilled(this.time);this.duelResetAt=this.time+this.hold.pause;}}
      else if(this.defenders.death&&this.duel){if(this.duelResetAt===null){this.duel.playerKilled(this.time);this.adaptive?.finish('loss');
      this.duelResetAt=this.time+DUEL_ROUND_PAUSE;}}else if(this.defenders.death){const d=this.defenders.death;
      this.exposure.death={bot:d.bot,angle:`${d.weapon} · ${d.region}`,duration:d.duration,time:d.time,player:d.player,defender:d.defender};
      this.exposure.deaths=this.defenders.report.deaths;
      this.running=false;
      return true;}}
    if(this.level&&!this.defenders&&!this.drill){this.exposure.step(this.targets,this.movement.position,this.movement.eyeHeight,this.obstacles,this.settings,dt,this.time,this.exposureLabels,
      this.readyAt,this.rules);
      if(this.exposure.death){this.running=false;
      return true;}}
    return false;
  }
  /** The equipped weapon fires/recovers; holstered weapons recover; tracking samples. */
  private stepWeapons(dt:number,input:InputState){
    this.currentInput=input;
    if(this.weaponId==='knife')this.stepKnife(input);else{const originalAds=input.ads;
      input.ads=this.ads;
      this.weapon.step(this.time,dt,input,this.fireShot);
      input.ads=originalAds;}
    this.clearFireView();
    // VWE 4.4: holstered guns that have fully recovered are skipped; recovering them again would write
    // the same values (see Recoil.atRest), so only guns still settling pay for the update.
    for(const id of this.gunIds){if(id!==this.weaponId){const w=this.weapons[id];
      if(Object.is(w.bloom,0)&&w.profile.bloomRecovery>=0&&w.recoil.atRest(w.profile))continue;
      w.recoil.recover(dt,w.profile,this.time-w.lastShot);w.bloom=Math.max(0,w.bloom-w.profile.bloomRecovery*dt);}}
    if(this.mode==='tracking'||this.mode==='free')this.sampleTracking();
  }
  private fireShot=()=>{
    const frame=this.pendingFireStamp!==null?this.pendingFireFrame:this.renderedTargets.forShot();
    const w=this.weapon,m=this.movement;const first=w.profile.fireMode==='bolt'||w.shotIndex===0;
    if(first){w.recoil.compensationPitch=0;w.recoil.compensationYaw=0;}
    const compensationPitch=w.recoil.compensationPitch,compensationYaw=w.recoil.compensationYaw;
    const p=w.profile,alt=w.shotKind==='alt'?p.alt:undefined;
    const tableReference=usesReferenceRules(this.rules)?VALORANT_REFERENCE.spread[this.weaponId as keyof typeof VALORANT_REFERENCE.spread]??p.reference:undefined;
    // Classic alternate fire uses its own spread table.
    const reference=alt?.spread&&tableReference?{...tableReference,first:alt.spread.first,max:alt.spread.max,crouch:alt.spread.crouch,adsFirst:undefined,adsMax:undefined,
      ...(usesCombatRules(this.rules)&&this.weaponId==='classic'?{penalties:COMBAT_REFERENCE.classicAlt}:{})}:tableReference;
    const landing=this.time-m.landedAt<VALORANT_REFERENCE.landing.seconds;
    const spread=reference?w.calculateReferenceSpread(m,this.currentInput.ads,landing,reference,this.runningAccuracy):w.calculateSpread(m,this.currentInput.ads,
      this.time-m.landedAt<(this.weaponId==='operator'?.225:.09));
    // Outlaw: a scoped follow-up fired before recovery adds the 13.01 penalty.
    if(p.alt?.followUp&&this.ads&&this.time-w.lastShot<p.resetTime){const before=spread.total||1;spread.bloom+=p.alt.followUp;spread.total+=p.alt.followUp;const k=spread.total/before;spread.x*=k;
      spread.y*=k;}
    const yaw=this.bulletYaw,pitch=this.bulletPitch;
    this.origin.copy(m.position);this.origin.y+=m.eyeHeight;
    spreadDirection(yaw,pitch,spread.x,spread.y,this.direction);
    this.ray.set(this.origin,this.direction);castWeaponShot(this.ray,this.targets,this.hit,w.profile,this.obstacles,frame,this.rules);
    // 13.01 shotguns, Classic alternate fire and the Bucky air burst cast several
    // pellets; damage is summed per target. The original five cast one ray.
    const pelletCount=alt?.kind==='pellets'?w.shotRounds??1:alt?.kind==='airburst'?alt.pellets??5:p.pellets??1;
    const pellets=pelletCount>1||alt?.kind==='airburst'?this.castPellets(pelletCount,alt?.kind==='airburst'?alt:undefined,reference,landing,yaw,pitch,frame):null;
    // Fire along the pre-kick aim; recoil from this shot affects the next shot.
    if(w.recoil instanceof GunplayRecoil)w.recoil.kick(w.shotIndex,p,w.recoilRng,m.crouch,this.time,{run:Number(m.grounded&&m.speed>VALORANT_REFERENCE.walkAccuracy*(p.movementSpeed??5.4)),ads:this.adsAmount,
      scaledTop:usesStanceRules(this.rules)});
    else w.recoil.kick(w.shotIndex,w.profile,w.recoilRng,m.crouch,this.time);
    const t=this.hit.target,b=this.braking,shown=t&&frame?poseForTarget(t,frame):undefined,targetPosition=t?(shown?.position??t.position):null;
    const episode=b.active&&!b.shotRecorded&&b.releaseTime!==null;
    let angularError:number|null=null;
    // 13.20: the head the angular error was measured to, and the eye, so a miss still says where the aim was.
    let aimHead:ShotEvent['position']|null=null;
    if(t){headPositionInFrame(t,frame,this.targetPoint);
      this.targetDirection.copy(this.targetPoint).sub(this.origin).normalize();
      angularError=Math.acos(MathUtils.clamp(this.targetDirection.dot(this.direction),-1,1))/DEG;
      aimHead={x:this.targetPoint.x,y:this.targetPoint.y,z:this.targetPoint.z};}
    else if(this.mode==='spray'){this.targetDirection.set(0,1.64,-30).sub(this.origin).normalize();angularError=Math.acos(MathUtils.clamp(this.targetDirection.dot(this.direction),-1,1))/DEG;}
    if(angularError===null){
      for(const candidate of this.targets){if(!headPositionInFrame(candidate,frame,this.targetPoint))continue;
        this.targetDirection.copy(this.targetPoint).sub(this.origin).normalize();
        const error=Math.acos(MathUtils.clamp(this.targetDirection.dot(this.direction),-1,1))/DEG;
        if(angularError===null||error<angularError)aimHead={x:this.targetPoint.x,y:this.targetPoint.y,z:this.targetPoint.z};
        angularError=angularError===null?error:Math.min(angularError,error);}
    }
    const s:ShotEvent={timestamp:this.time,lifeGeneration:this.lifeGeneration,targetPoseSource:frame?'rendered-frame':'simulation',renderedFrameTime:frame?.submittedAt,
      inputTime:this.pendingFireStamp??undefined,weapon:this.weaponId as GunId,damage:pellets?pellets.damage:damageAt(w.profile,this.hit.zone,this.hit.distance)*(this.hit.penetrationScale??1),
        penetratedLayers:this.hit.penetratedLayers??0,penetrationSegments:this.hit.segments??[],penetrationStop:this.hit.stopReason,ads:this.ads,scopeZoom:this.scopeZoom,
          recoveryUntil:this.time+1/w.profile.fireRate,
            accuracyState:!m.grounded?'airborne':this.time-m.landedAt<(this.weaponId==='operator'?.225:.09)?'landing':(this.weaponId==='operator'?m.speed<=5.13*.72*.15:m.accurate)?(m.crouch>0.5?'crouching':'stationary'):m.crouch>0.5?'crouchMoving':this.braking.active?'braking':this.currentInput.walk?'walking':'running',
              horizontalDirection:w.recoil.horizontalDirection,shotIndex:w.shotIndex,magazineShot:w.magazineShot,firstShot:first,
      adsTransition:this.ads?this.time-this.adsChangedAt:undefined,targetElevation:targetPosition?targetPosition.y-m.position.y:undefined,stoppedFor:this.stoppedAt===null?0:this.time-this.stoppedAt,
        position:{x:m.position.x,y:m.position.y,z:m.position.z},velocity:{x:m.velocity.x,y:m.velocity.y,z:m.velocity.z},direction:{x:this.direction.x,y:this.direction.y,z:this.direction.z},
          aim:{yaw:this.yaw,pitch:this.pitch},
      recoil:{pitch:w.recoil.pitch,yaw:w.recoil.yaw},spread:{...spread},hit:this.hit.zone,impact:{x:this.hit.point.x,y:this.hit.point.y,z:this.hit.point.z},targetId:t?.id??null,
        targetPosition:targetPosition?{x:targetPosition.x,y:targetPosition.y,z:targetPosition.z}:null,targetState:t?.behavior??null,targetGeneration:t?.generation??null,
      playerCompensation:{pitch:compensationPitch,yaw:compensationYaw},
        accurate:reference?m.accurate&&this.time-m.landedAt>=VALORANT_REFERENCE.landing.seconds&&(this.weaponId!=='operator'||this.ads&&w.scopeAmount>.98):this.weaponId==='operator'?this.ads&&w.scopeAmount>.98&&m.grounded&&m.speed<=5.13*.72*.15&&this.time-m.landedAt>=.225:m.accurate,
          releaseTime:episode?b.releaseTime:null,thresholdDelta:episode&&b.thresholdTime!==null?this.time-b.thresholdTime:null,brakingKind:episode?b.kind:null,initialSpeed:episode?b.initialSpeed:null,
            brakingDuration:episode?b.duration:null,decelerationDuration:episode?b.fullDuration:null,
      movementDirection:{x:m.desiredDirection.x,z:m.desiredDirection.z},angularError,...(pellets?{pellets:{count:pellets.count,hits:pellets.hits,targets:pellets.extra.length+(t?1:0),
        ...(alt?.kind==='pellets'||alt?.kind==='airburst'?{alt:alt.kind}:{})}}:{})};
    if(pellets&&this.pelletPaths.length)this.pelletTraces.set(s,this.pelletPaths);
    if(aimHead)this.aimReferences.set(s,{head:aimHead,eye:{x:this.origin.x,y:this.origin.y,z:this.origin.z}});
    if(episode){b.shotRecorded=true;if(s.thresholdDelta===null||s.decelerationDuration===null)this.pendingBrakeShot=s;else this.stats.settleBrake(s);}
    if(this.weaponId==='operator'){const o=this.operatorStats,hit=Number(['head','torso','arm','leg'].includes(s.hit));
      if(s.ads){o.scopedShots++;
      o.scopedHits+=hit;}else{o.unscopedShots++;
      o.unscopedHits+=hit;}
      if(this.operatorLastShot!==null){o.recoverySamples++;
      o.recoverySum+=this.time-this.operatorLastShot;}
      this.operatorLastShot=this.time;
      if(!hit)o.missedRecoverySeconds+=1/w.profile.fireRate;
      if((s.targetElevation??0)>.4){o.highGroundShots++;
      o.highGroundHits+=hit;}}
    this.defenders?.shot(s);
    this.hearGunfire();
    this.tap.shot(s,b.initialVX);
    this.stats.shot(s);
    this.shots.push(s);
    this.duel?.shot(s);this.hold?.shot(s);this.weaponTask?.shot(this,s);
    this.smoke?.shot(this.time,s.targetId!==null);
    if(this.shots.length>DETAIL_LIMIT)this.shots.splice(0,512);
    this.lastShotAt=this.time;
    if(!m.accurate)this.lastEarlyAt=this.time;
    if(t){if(!t.reactionRecorded&&this.time-t.changeAt>=0&&this.time-t.changeAt<2){this.reactions.push({targetId:t.id,changeTime:t.changeAt,latency:this.time-t.changeAt});
      if(this.reactions.length>256)this.reactions.shift();
      t.reactionRecorded=true;}
      this.lastHitAt=this.time;
      this.lastHit=s.hit;
      t.health-=s.damage??0;if((s.damage??0)>0)this.tagTarget(t);
      const rule=this.killRule;
      // 13.10: the other player decides its own death (versusOpponentDied).
      // gameplay-v16: in damage mode a headshot only deals its damage (a Classic head is 78 of 150), as in VALORANT.
      const instantHead=usesHeadshotDamageRules(this.rules)?rule==='head':this.weaponId!=='operator'||rule!=='damage';
      if(!this.versus&&(s.hit==='head'&&(instantHead||t.health<=0)||rule==='any'||rule==='damage'&&t.health<=0)){
      this.eliminateTarget(t);
    }t.shotsReceived++;}
    // Pellets that struck other targets in the same shot.
    if(pellets)for(const e of pellets.extra){if(!e.target.active)continue;e.target.health-=e.damage;this.tagTarget(e.target);const rule=this.killRule;
      if(e.head&&(rule==='head'||!usesHeadshotDamageRules(this.rules))||rule==='any'||e.target.health<=0&&(rule==='damage'||e.head))this.eliminateTarget(e.target);e.target.shotsReceived++;}
    if(this.rangeConsole)this.rangeConsoleShot(s);
    this.onShot?.(s);
  };
  /** A round that struck the console panel presses the button under it; any other shot counts toward a running flick drill. */
  private rangeConsoleShot(s:ShotEvent){const range=this.rangeConsole!;
    const button=s.hit==='wall'?rangeConsoleButtonAt(this.hit.point):null;
    if(!button){range.shot(s.targetId!==null);return;}
    const press=range.press(button,this.settings,this.time);
    if(press.patch){this.configure(press.patch);this.onRangeConsole?.({...press.patch});}
    if(press.resetTargets)this.resetTargets();}
  private pelletHit:HitResult={zone:'miss',target:null,point:new Vector3(),distance:150};private pelletRay=new Ray();private pelletDirection=new Vector3();
  /** Casts every pellet of a shotgun shot (or the Bucky air burst) and keeps
   * the most damaging pellet on the primary target in this.hit, the summed
   * damage of every pellet on that target, and the other targets struck. */
  private castPellets(count:number,airburst:AltFire|undefined,reference:ReferenceSpread|undefined,landing:boolean,yaw:number,pitch:number,frame:ReturnType<RenderedTargets['forShot']>){
    const w=this.weapon,m=this.movement,p=w.profile,rank=(z:HitZone)=>z==='head'?4:z==='torso'||z==='arm'?3:z==='leg'?2:z==='wall'?1:0;
    const totals=new Map<Target,{damage:number;head:boolean}>();let hits=0;
    const paths:PelletTrace[]=this.pelletPaths=[];
    const trace=(h:HitResult,from:Vector3)=>paths.push({from:{x:from.x,y:from.y,z:from.z},to:{x:h.point.x,y:h.point.y,z:h.point.z},hit:h.zone,segments:h.segments??[],stop:h.stopReason});
    const add=(h:HitResult,damage:number)=>{if(!h.target||damage<=0)return;hits++;const e=totals.get(h.target)??{damage:0,head:false};e.damage+=damage;e.head||=h.zone==='head';totals.set(h.target,
      e);};
    let origin=this.origin,extraDistance=0;
    const best={zone:this.hit.zone,target:this.hit.target,point:this.hit.point.clone(),distance:this.hit.distance,penetrationScale:this.hit.penetrationScale,penetratedLayers:this.hit.penetratedLayers,
      segments:this.hit.segments,stopReason:this.hit.stopReason,direction:this.direction.clone()};
    if(airburst){
      // The canister flies straight; a hit before the detonation distance
      // deals canister damage, otherwise it splits into pellets there.
      const canister=airburst.canister!,detonate=airburst.detonate??7.5;
      if(this.hit.distance<=detonate){if(this.hit.target){const c=this.hit.zone==='head'?canister.head:this.hit.zone==='leg'?canister.leg:canister.body;add(this.hit,c*(this.hit.penetrationScale??1));}
        trace(this.hit,this.origin);
        const e=this.hit.target?totals.get(this.hit.target):undefined;return {count:1,hits,damage:e?.damage??0,extra:[] as {target:Target;damage:number;head:boolean}[]};}
      origin=this.direction.clone().multiplyScalar(detonate).add(this.origin);extraDistance=detonate;
      paths.push({from:{x:this.origin.x,y:this.origin.y,z:this.origin.z},to:{x:origin.x,y:origin.y,z:origin.z},hit:'miss',segments:[],burst:true});
      this.hit.zone='miss';this.hit.target=null;best.zone='miss';best.target=null;
    }else{add(this.hit,damageAt(p,this.hit.zone,this.hit.distance)*(this.hit.penetrationScale??1));trace(this.hit,this.origin);}
    for(let i=airburst?0:1;i<count;i++){
      let sx:number,sy:number;
      if(airburst){const a=w.rng.next()*Math.PI*2,r=Math.sqrt(w.rng.next())*AIRBURST_CONE;sx=Math.cos(a)*r;sy=Math.sin(a)*r;spreadDirection(Math.atan2(-this.direction.x,-this.direction.z),
        Math.asin(MathUtils.clamp(this.direction.y,-1,1)),sx,sy,this.pelletDirection);}
      else{const s=reference?w.calculateReferenceSpread(m,this.currentInput.ads,landing,reference,this.runningAccuracy):w.calculateSpread(m,this.currentInput.ads,landing);spreadDirection(yaw,pitch,
        s.x,s.y,this.pelletDirection);}
      this.pelletRay.set(origin,this.pelletDirection);castWeaponShot(this.pelletRay,this.targets,this.pelletHit,p,this.obstacles,frame,this.rules);
      const h=this.pelletHit,distance=h.distance+extraDistance;add(h,damageAt(p,h.zone,distance)*(h.penetrationScale??1));trace(h,origin);
      if(rank(h.zone)>rank(best.zone)){best.zone=h.zone;best.target=h.target;best.point.copy(h.point);best.distance=distance;best.penetrationScale=h.penetrationScale;
        best.penetratedLayers=h.penetratedLayers;best.segments=h.segments;best.stopReason=h.stopReason;best.direction.copy(this.pelletDirection);}
    }
    if(airburst&&best.zone==='miss'){best.point.copy(this.direction).multiplyScalar(150).add(this.origin);best.distance=150;}
    this.hit.zone=best.zone;this.hit.target=best.target;this.hit.point.copy(best.point);this.hit.distance=best.distance;this.hit.penetrationScale=best.penetrationScale;
      this.hit.penetratedLayers=best.penetratedLayers;this.hit.segments=best.segments;this.hit.stopReason=best.stopReason;this.direction.copy(best.direction);
    const primary=best.target?totals.get(best.target):undefined;
    // The event's damage is the primary target's total; the hit zone carries the pellet multiplier already.
    const extra=[...totals].filter(([t])=>t!==best.target).map(([target,e])=>({target,damage:e.damage,head:e.head}));
    return {count,hits,damage:primary?.damage??0,extra};
  }
  /** What removes a bot. Before gunplay-v17 every timed mode was headshot-only; now only headshot precision is. */
  private get killRule(){return this.mode==='free'||usesGunplayRules(this.rules)&&this.mode!=='precision'?this.settings.eliminationRule:'head';}
  private eliminateTarget(t:Target){
    const kill={timestamp:this.time,targetId:t.id,generation:t.generation,elapsed:this.time-t.spawnAt,firstShot:t.shotsReceived===0};
    this.kills.push(kill);
    this.stats.kill(kill);
    if(this.kills.length>256)this.kills.shift();
    t.eliminate(this.time);
    this.angles?.eliminated(t.id);
    this.drill?.eliminated(t,this.time);
    this.defenders?.eliminated(t.id);
    this.weaponTask?.killed(this,t);
    if(this.duel&&this.duelResetAt===null){this.duel.botKilled(this.time);this.adaptive?.finish('win');
      this.duelResetAt=this.time+DUEL_ROUND_PAUSE;}
    if(this.hold&&this.duelResetAt===null){
      if(this.targets.some(other=>other.enabled&&other.active))this.hold.oneDown(this.time);
      else{this.hold.botKilled(this.time);this.duelResetAt=this.time+this.hold.pause;}}
    if(this.clutch){
      this.clutch.down(this.time,this.squadWatchers());
      if(!this.targets.some(other=>other.enabled&&other.active))this.endSquad('win');}
    if(this.smoke){
      this.smoke.down(this.time,this.squadWatchers());
      if(!this.targets.some(other=>other.enabled&&other.active))this.endSquad('win');}
    if(this.deathmatch)this.killInDeathmatch(this.deathmatch,t.id);
    if(this.site){
      this.site.down(this.time,this.squadWatchers());
      if(!this.targets.some(other=>other.enabled&&other.active)){if(this.site.defending)this.endSite('clear');else this.site.cleared(this.time);}}
    if(this.options.scenario?.rules.arrival==='after-clear')this.activateScenarioTarget(t.id+1);
    if(this.rangeConsole?.killed(this.time))this.resetTargets();
    this.onKill?.();
  }
  /** Hold primary fire to keep slashing; secondary fire (the scope input) stabs.
   * Both wait for the equip animation and the previous attack's recovery. */
  private stepKnife(input:InputState){
    const w=this.weapon;w.ads=false;
    if(this.time+1e-9<w.equipUntil||this.time+1e-9<this.meleeReadyAt)return;
    const stab=(input.scopePresses??0)>0||!!input.scopeHeld,slash=(input.firePresses??0)>0||input.fire;
    if(stab)this.melee('stab');else if(slash)this.melee('slash');
  }
  private melee(kind:KnifeAttack){
    const spec=KNIFE_ATTACKS[kind],m=this.movement,frame=this.renderedTargets.forShot();
    this.meleeReadyAt=this.time+spec.recovery;
    this.origin.copy(m.position);this.origin.y+=m.eyeHeight;this.viewDirection(this.direction);this.ray.set(this.origin,this.direction);
    castShot(this.ray,this.targets,this.hit,this.obstacles,frame);
    let target:Target|null=null,zone:HitZone='miss',distance=Infinity;
    if(this.hit.target&&this.hit.target.active&&this.hit.zone!=='wall'&&this.hit.zone!=='miss'&&this.hit.distance<=spec.range){target=this.hit.target;zone=this.hit.zone;distance=this.hit.distance;}
    else{
      // A blade sweeps an arc: accept the nearest visible head inside the
      // attack cone so a near-miss at arm's length still connects.
      const limit=Math.cos(spec.cone*DEG);
      for(const candidate of this.targets){if(!candidate.enabled||!candidate.active||!headPositionInFrame(candidate,frame,this.targetPoint))continue;
        this.targetPoint.y-=.25*candidate.scale;const d=this.targetPoint.distanceTo(this.origin);if(d>spec.range||d>=distance)continue;
        this.targetDirection.copy(this.targetPoint).sub(this.origin).normalize();if(this.targetDirection.dot(this.direction)<limit)continue;
        if(this.hit.zone==='wall'&&this.hit.distance<d)continue;
        // weapons-v6: the blade must reach the candidate itself, not just miss
        // the wall under the crosshair (a target behind a wall edge stays safe).
        if(usesCurrentWeapons(this.rules)&&!this.sight(this.origin,this.targetPoint))continue;
        target=candidate;zone='torso';distance=d;}
    }
    let killed=false;
    let damage:number=spec.damage;
    if(target&&usesReferenceRules(this.rules)){
      // Melee page: hits on the target's back deal double damage. The back is
      // the half-plane behind the direction a defender faces.
      const face=this.defenders?.memories[target.id]?.face;
      if(face){const dx=m.position.x-target.position.x,dz=m.position.z-target.position.z;if(face.x*dx+face.z*dz<0)damage*=VALORANT_REFERENCE.knifeBackMultiplier;}
    }
    if(target){
      target.health-=damage;this.lastHitAt=this.time;this.lastHit=zone;
      const rule=this.killRule;
      if(!this.versus&&(target.health<=0||rule==='any')){this.eliminateTarget(target);killed=true;}
      target.shotsReceived++;
    }
    const impact=target?{x:this.origin.x+this.direction.x*distance,y:this.origin.y+this.direction.y*distance,
      z:this.origin.z+this.direction.z*distance}:this.hit.zone==='wall'&&this.hit.distance<=spec.range?{x:this.hit.point.x,y:this.hit.point.y,z:this.hit.point.z}:null;
    const event:MeleeEvent={serial:++this.meleeSerial,timestamp:this.time,kind,hit:target?zone:impact?'wall':'miss',targetId:target?.id??null,damage:target?damage:0,killed,impact,
      lifeGeneration:this.lifeGeneration};
    this.lastMelee=event;this.onMelee?.(event);
  }
  /** A cleared pre-aim/angles round restarts from the map's start. */
  private restartDrillRound(){
    const level=this.level;if(!level)return;
    this.movement.reset(level.spawn,this.time,true);this.footsteps.resetEncounter();this.landings.resetEncounter(this.movement);
    this.yaw=level.entryYaw??0;this.pitch=0;this.braking=new Braking();this.pendingBrakeShot=null;this.stoppedAt=this.time;this.clearFireView();this.renderedTargets.clear();
  }
  private sampleTracking(){
    this.origin.copy(this.movement.position);this.origin.y+=this.movement.eyeHeight;this.viewDirection(this.direction);this.ray.set(this.origin,this.direction);
    let nearestError=Infinity;
    const frame=this.renderedTargets.forShot();
    const hit=castShot(this.ray,this.targets,this.hit,this.obstacles,frame),onHead=hit.zone==='head';
    for(const t of this.targets){if(!headPositionInFrame(t,frame,this.targetPoint))continue;this.targetDirection.copy(this.targetPoint).sub(this.origin).normalize();
      const angle=Math.acos(MathUtils.clamp(this.targetDirection.dot(this.direction),-1,1));nearestError=Math.min(nearestError,angle/DEG);
      if(onHead&&hit.target===t&&!t.reactionRecorded&&this.time-t.changeAt<2){this.reactions.push({targetId:t.id,changeTime:t.changeAt,latency:this.time-t.changeAt});
        t.reactionRecorded=true;
        if(this.reactions.length>256)this.reactions.shift();}
    }
    if(Number.isFinite(nearestError)){this.tracking.samples++;this.tracking.errorSquared+=square(nearestError);if(onHead)this.tracking.onHead++;}
  }
  configureAmmo(){for(const id of this.gunIds){const w=this.weapons[id];if(usesReferenceRules(this.rules))w.holdBloomWhileFiring=true;else delete w.holdBloomWhileFiring;
    if(usesCombatRules(this.rules))w.centerBias=true;
    w.infiniteReserve=this.settings.infiniteReserve;w.autoReload=this.settings.autoReload;if(this.settings.infiniteMagazine){w.infiniteMagazine=true;w.ammo=w.profile.magazine;
      w.reloadingUntil=null;}else delete w.infiniteMagazine;}}
  /** A weapon task is played with its own gun. */
  allowsWeapon(id:WeaponId){return !this.weaponTask||this.weaponTask.allows(id);}
  switchWeapon(id:WeaponId){this.clearFireView();if(id===this.weaponId||!this.allowsWeapon(id))return;
    this.meleeReadyAt=0;const old=this.weapon;old.reloadingUntil=null;this.weaponId=id;this.weapon=this.weapons[id];
    this.ads=false;this.weapon.equip(this.time);}
  configure(patch:Partial<Settings>){
    const targetChange=['targetCount','targetSize','targetSpeed','targetDistance','spawnInterval','behavior','analysisWall','peekScenario','randomDefenders','defenderWeapon',
      'botMovement'].some(k=>k in patch&&(patch as unknown as Record<string,unknown>)[k]!== (this.settings as unknown as Record<string,unknown>)[k]);
    const bufferChanged=patch.jumpBufferMs!==undefined&&patch.jumpBufferMs!==this.settings.jumpBufferMs;
    Object.assign(this.settings,patch);this.tap.drill=this.settings.drill;
    if(this.movement.configurePhysics(this.settings,this.time)){
      if(this.pendingBrakeShot)this.stats.settleBrake(this.pendingBrakeShot);
      this.pendingBrakeShot=null;this.braking=new Braking();this.stoppedAt=null;
      this.clearFireView();this.renderedTargets.clear();this.footsteps.resetEncounter();this.landings.resetEncounter(this.movement);
      if(this.currentInput){Object.assign(this.currentInput,emptyInput());delete this.currentInput.movementYaw;delete this.currentInput.jumpRequestedAt;}
      this.physicsTransitions.push({time:this.time,profile:this.movement.profile.id,preset:this.movement.profile.preset});if(this.physicsTransitions.length>32)this.physicsTransitions.shift();
    }else if(bufferChanged)this.movement.clearJumpInput();
    this.settings.practiceMap=this.practiceMap;
    this.weaponTask?.configured(this.settings);
    this.footsteps.configure(footstepProfile(this.settings));
    this.configureAmmo();
    this.weapon.configureScope(this.settings);
    this.followAdaptive();
    // A round against a group starts over at new places; between rounds the next one takes the change over.
    if(this.squadRounds){if(targetChange&&this.duelResetAt===null)this.resetEncounter();}
    else if(this.mode==='free'&&targetChange)this.resetTargets();
  }
  /** Gives the bot its adaptive difficulty, or the chosen skill while the player has turned that off. */
  private followAdaptive(){
    if(!this.adaptive)return;
    this.adaptive.setActive(this.settings.defenderAuto&&this.settings.combatMode==='gunfight');
    this.defenders?.setDifficulty(this.adaptive.difficulty);
  }
  /** The player asks for a harder or easier bot. */
  shiftDifficulty(direction:AdaptiveDirection){if(this.adaptive?.shift(direction))this.followAdaptive();}
  resetTargets(){this.clearFireView();
    this.renderedTargets.clear();
    // 13.10: the other player stays hidden until its next life (its own round reset).
    if(this.versus){this.targets[0]?.eliminate(this.time);this.versus.stepTarget(this.targets,this.time);return;}
    if(this.drill){this.drill.reset(this.time);
    return;}
    if(this.exercise){this.exercise.resetTargets(this);
    return;}
    if(this.weaponTask?.range)return;
    if(this.scenario){this.applyScenarioTargets();
    return;}
    if(this.practiceMap==='complex'){const sectors=activeAngles(this.settings.peekScenario).slice(0,this.settings.targetCount);
    for(const t of this.targets){const a=sectors[t.id];
    t.enabled=!!a;
    t.active=!!a;
    if(!a)continue;
    const base=this.settings.randomDefenders&&a.alternatives?.length?a.alternatives[Math.floor(this.rng.next()*a.alternatives.length)]:a.position;
    const jitter=this.settings.randomDefenders?this.rng.range(-a.jitter,a.jitter):0;
    t.scale=1;
    t.spawn(base.x+jitter,base.z,this.time,base.y);}
    this.defenders?.setSectors(sectors);
    this.defenders?.retry();
    this.exposure?.reset();
    return;}
    if(this.listen){for(const t of this.targets)t.enabled=t.active=false;return;}
    this.exposure?.reset();
    this.angles?.reset();
    if(this.hold){this.placeHoldBot(this.hold);return;}
    if(this.squadRounds){this.placeSquad(this.squadRounds);return;}
    for(const t of this.targets){if(this.mode==='free'){t.behavior=this.settings.behavior;
    t.enabled=t.id<Math.min(this.settings.targetCount,this.hearing?5:this.settings.behavior==='peek'?1:12)&&!(this.settings.analysisWall&&!this.hearing);}
    if(this.rangeConsole?.flick){t.behavior=this.rangeConsole.behavior(this.settings);t.enabled=this.rangeConsole.targetEnabled(t.id);}
    if(this.angles)t.enabled=t.id<this.level!.angles.length;
    if(t.enabled)this.spawn(t);else t.active=false;}
    this.defenders?.retry();}
  retryTactical(){
    if(this.versus||this.listen||this.weaponTask||this.deathmatch)return;
    const signature=`${this.ticks}:${this.settings.peekScenario}:${this.weaponId}`;
    if(!this.level||!this.running&&this.retrySignature===signature)return;
    this.retrySignature=signature;this.running=false;if(this.hold||this.squadRounds)this.duelResetAt=null;this.resetEncounter();
  }
  /** Resets player, weapons and bots for a new encounter (manual retry or the next duel round). */
  private resetEncounter(){
    if(!this.level)return;
    this.lifeGeneration++;this.clearFireView();this.renderedTargets.clear();if(this.playerTag)delete this.playerTag;
    if(this.currentInput)Object.assign(this.currentInput,emptyInput());
    this.currentInput=emptyInput();this.pendingBrakeShot=null;this.braking=new Braking();
    const zone=this.practiceMap==='complex'?zoneForScenario(this.settings.peekScenario):undefined;
    const hold=this.hold?.begin(this.time);
    if(this.squadRounds){if(this.adaptive){this.adaptive.begin();this.followAdaptive();}
      const {defenderSkill}=this.settings,difficulty=this.adaptive?.difficulty;
      if(this.clutch)this.squadStart=this.clutch.next(defenderSkill,difficulty);
      else if(this.site)this.squadStart=this.siteStart=this.site.next(defenderSkill,difficulty,spotsInside(squadSpots(navGridFor(this.level)),this.practiceMap));
      else if(this.smoke)this.squadStart=this.smokeStart=this.smoke.next(defenderSkill,difficulty);
      else if(this.deathmatch)this.squadStart=this.deathmatch.next(this.level,defenderSkill,difficulty);}
    this.movement.reset(hold?.player??this.squadStart?.player??this.versus?.spawn??this.scenario?.spawn??zone?.entry??this.level.spawn,this.time,true);
    this.yaw=hold?.yaw??this.squadStart?.yaw??this.versus?.yaw??this.scenario?.yaw??this.level.entryYaw??(zone&&zone.center.z>0?Math.PI:0);this.pitch=hold?.pitch??this.scenario?.pitch??0;
    this.versus?.respawn();
    for(const weapon of Object.values(this.weapons))weapon.resetForEncounter(this.time,true);
    this.weapon.equip(this.time);this.ads=false;this.adsAmount=0;this.previousAdsAmount=0;
    this.adsChangedAt=this.time;this.stoppedAt=null;this.operatorLastShot=null;
    this.lastHitAt=-100;this.lastHit='miss';this.lastEarlyAt=-100;this.lastShotAt=-100;
    this.footsteps.resetEncounter();this.landings.resetEncounter(this.movement);this.exposure.reset();this.exposure.max=0;
    if(this.adaptive&&!this.squadRounds){this.adaptive.begin();this.followAdaptive();}
    this.resetTargets();
  }
  /** Rounds against a group: this round's start. Absent in every other mode. */
  private squadStart?:ClutchStart|SiteStart|SmokeStart;private siteStart?:SiteStart;private smokeStart?:SmokeStart;
  /** The bots of a round at their starts, and the round's clock. */
  private placeSquad(rounds:ClutchSession|SiteSession|SmokeSession|DeathmatchSession){
    const {bots,plan}=this.squadStart!,site=this.siteStart,smoke=this.smokeStart,watch=(site??smoke)?.watch,grid=navGridFor(this.level!),spots=squadSpots(grid);
    for(const t of this.targets){const at=bots[t.id];t.enabled=!!at;if(!at){t.active=false;continue;}
      t.behavior='stationary';t.scale=1;t.speedMultiplier=1;t.spawn(at.x,at.z,this.time,at.y);t.updatePose(this.time);}
    const middle={x:(this.level!.bounds[0]+this.level!.bounds[2]/2),z:(this.level!.bounds[1]+this.level!.bounds[3]/2)};
    this.defenders!.setSectors(bots.map((at,i)=>({facingYaw:Math.atan2((watch?.[i]??middle).x-at.x,(watch?.[i]??middle).z-at.z),weapon:SQUAD_WEAPONS[i%SQUAD_WEAPONS.length]})));
    const clear=(...[a,b]:Parameters<SquadWorld['clear']>)=>this.sight(a,b);
    if(this.smoke)this.defenders!.setSmoke(this.smoke.smoke);
    this.defenders!.squad=site?new SiteMind(bots.length,site.plan,{grid,spots:spotsInside(spots,this.practiceMap,SEARCH_MARGIN),clear},this.time)
      :smoke?new SmokeMind(bots.length,smoke.plan,{grid,spots,clear},this.time)
      :this.deathmatch?new DeathmatchMind(bots.length,plan,{grid,spots,clear},this.time,this.movement.position)
      :new SquadMind(bots.length,plan,{grid,spots,clear},this.time);
    this.defenders!.retry();
    if(!rounds.done)rounds.begin(this.time);
  }
  squadLive(){return this.squadRounds?.live(this.time,this.targets.filter(t=>t.enabled&&t.active).length);}
  private squadWatchers(){let n=0;for(const t of this.targets)if(t.enabled&&t.active&&(this.defenders?.memories[t.id]?.visible??0)>0)n++;return n;}
  private sampleClutch(clutch:ClutchSession,dt:number){
    const {x,z}=this.movement.position;clutch.sample({time:this.time,dt,x,z,watching:this.squadWatchers()});
    if(clutch.timedOut(this.time))this.endSquad('timeout');
  }
  /** One tick of a deathmatch: the clock, and the bots whose wait is over come back out of sight. */
  private sampleDeathmatch(match:DeathmatchSession,dt:number){
    const {x,y,z}=this.movement.position;match.sample({time:this.time,dt,x,z,watching:this.squadWatchers()});
    if(match.timedOut(this.time)){if(!match.done)match.close(this.time);this.duelResetAt=this.time;return;}
    if(!match.running)return;
    const id=match.due(this.time);if(id===null)return;
    const others=this.targets.filter(t=>t.enabled&&t.active).map(t=>t.position),at=match.comeBack(this.level!,{x,y,z},others),bot=this.targets[id];
    bot.spawn(at.x,at.z,this.time,at.y);bot.updatePose(this.time);
    if(this.defenders?.squad instanceof DeathmatchMind)this.defenders.squad.comeBack(id,this.time,{x,y,z},HINT_SPREAD);
  }
  private killInDeathmatch(match:DeathmatchSession,bot:number){
    if(!match.running)return;
    match.down(this.time,this.squadWatchers());match.wait(bot,this.time);
    if(this.defenders)this.defenders.health=this.defenders.report.health=KILL_HEALTH;
    if(this.adaptive){this.adaptive.finish('win');this.adaptive.begin();this.followAdaptive();}
  }
  private fallInDeathmatch(match:DeathmatchSession){
    if(this.duelResetAt!==null)return;
    match.finish('loss',this.time);this.adaptive?.finish('loss');this.duelResetAt=this.time+match.rules.pause;
  }
  /** Neither a wall nor the smoke of this round stands between two points. */
  private sight(a:Vec3,b:Vec3){const smoke=this.smoke?.smoke;return !(smoke&&smokeBetween(smoke,a,b))&&visibleBetween(this.obstacles,a,b,this.rules);}
  /** Head or chest of a bot can be seen from the player's eye. For marks on the screen and for the results: the bots have their own test. */
  playerSees(t:Target){
    const {position:p,eyeHeight}=this.movement,eye={x:p.x,y:p.y+eyeHeight,z:p.z};t.headPosition(this.duelHead);const {x,y,z}=this.duelHead;
    return t.enabled&&t.active&&(this.sight(eye,{x,y,z})||this.sight(eye,{x,y:y-SMOKE_CHEST,z}));
  }
  private sampleSmoke(smoke:SmokeSession,dt:number){
    const {position:{x,y,z},eyeHeight}=this.movement;let inView=0;for(const t of this.targets)if(this.playerSees(t))inView++;
    const gaze={eye:{x,y:y+eyeHeight,z},yaw:this.viewYaw,pitch:this.viewPitch};
    smoke.observe({time:this.time,dt,x,z,watching:this.squadWatchers(),inView,gaze},(a,b)=>this.sight(a,b),sound=>this.onFlashSound?.(sound));
    if(smoke.timedOut(this.time))this.endSquad('timeout');
  }
  private sampleSite(site:SiteSession,dt:number){
    const {x,z}=this.movement.position,mind=this.defenders?.squad instanceof SiteMind?this.defenders.squad:null;
    site.observe({time:this.time,dt,x,z,yaw:this.viewYaw,watching:this.squadWatchers(),arrivedAt:mind?.arrivedAt??null});
    if(site.defending&&site.plant(mind!==null&&mind.planting!==null,dt,this.time,this.siteSound))this.endSite('planted');
    else if(site.timedOut(this.time))this.endSite(site.defending?'held':'late');
  }
  private endSite(end:SiteEnd){
    if(this.duelResetAt!==null)return;
    const site=this.site!;site.close(end,this.time);
    this.adaptive?.finish(site.rounds.at(-1)!.result==='win'?'win':'loss');this.duelResetAt=this.time+site.rules.pause;
  }
  /** A clutch or smoke round is over: who is left standing decides it. */
  private endSquad(result:SquadResult){
    const rounds=this.clutch??this.smoke;if(this.duelResetAt!==null||!rounds)return;
    rounds.finish(result,this.time);this.adaptive?.finish(result==='win'?'win':'loss');this.duelResetAt=this.time+rounds.rules.pause;
  }
  /** 13.23: the one bot of this round waits behind its wall, facing the player. */
  private placeHoldBot(hold:HoldSession){
    const {plan}=hold,{second}=plan,bot=this.targets[0],follower=second?this.targets[1]:null;
    for(const t of this.targets){t.enabled=t===bot||t===follower;if(!t.enabled)t.active=false;}
    bot.behavior='stationary';bot.scale=1;bot.spawn(plan.from.x,plan.from.z,this.time,plan.from.y);bot.updatePose(this.time);bot.headPosition(this.duelHead);hold.setStanding(this.duelHead.y);
    const watch={x:plan.player.x,y:this.movement.profile.standingEyeHeight,z:plan.player.z},{reach}=plan;
    this.defenders?.setPeek({kind:plan.kind,setOffAt:plan.setOffAt,from:plan.from,to:plan.to,watch,reach,seed:plan.seed});
    if(second&&follower){
      follower.behavior='stationary';follower.scale=1;follower.spawn(second.from.x,second.from.z,this.time,second.from.y);follower.updatePose(this.time);
      this.defenders?.setPeek({kind:second.kind,setOffAt:second.setOffAt,from:second.from,to:second.to,watch:{...watch},reach:reach+Math.abs(plan.from.x-second.from.x),seed:second.seed},follower.id);
    }
    if(hold.skill)this.defenders?.setSkill(hold.skill.skill,hold.skill.reaction);
    this.defenders?.retry();
  }
  /** 13.23: what the hold recorder reads this tick, and the end of a round nobody wins. */
  private sampleHold(dt:number){
    const hold=this.hold!,m=this.movement,t=this.targets[0];
    if(hold.briefDue(this.time))this.defenders?.brief(hold.plan.player,this.time,BRIEF_SPREAD);
    this.duelEye.set(m.position.x,m.position.y+m.eyeHeight,m.position.z);this.viewDirection(this.duelView);t.headPosition(this.duelHead);
    hold.sample({time:this.time,dt,eye:{x:this.duelEye.x,y:this.duelEye.y,z:this.duelEye.z},view:{x:this.duelView.x,y:this.duelView.y,z:this.duelView.z},speed:Math.hypot(m.velocity.x,m.velocity.z),
      head:{x:this.duelHead.x,y:this.duelHead.y,z:this.duelHead.z},sees:t.active&&visibleBetween(this.obstacles,this.duelEye,this.duelHead),health:this.defenders?.health??150,...(hold.plan.second?{seesSecond:this.seesHoldFollower()}:{})});
    if(this.duelResetAt===null&&hold.timedOut(this.time)){hold.finish('draw',this.time);this.duelResetAt=this.time+hold.pause;}
  }
  private seesHoldFollower(){const t=this.targets[1];t.headPosition(this.duelHead);return t.active&&visibleBetween(this.obstacles,this.duelEye,this.duelHead);}
  /** 12.53: what the duel recorder reads this tick. */
  private sampleDuel(){
    if(!this.duelBriefed&&this.level&&this.defenders){this.defenders.brief(this.level.spawn,this.time);this.duelBriefed=true;}
    const m=this.movement,t=this.targets[0],memory=this.defenders?.memories[0],versus=this.versus;
    this.duelEye.set(m.position.x,m.position.y+m.eyeHeight,m.position.z);this.viewDirection(this.duelView);
    let bot=null,sees=false;
    if(t&&t.enabled&&(memory||versus)){t.headPosition(this.duelHead);const v=memory?.movement.velocity??t.velocity;
      bot={alive:t.active,head:{x:this.duelHead.x,y:this.duelHead.y,z:this.duelHead.z},speed:Math.hypot(v.x,v.z),lastShotTime:memory?memory.lastShot?.time??null:versus!.lastShotTime,
        style:this.defenders?.styleOf(t.id)??null};
      sees=t.active&&visibleBetween(this.obstacles,this.duelEye,this.duelHead);}
    this.duel!.sample({time:this.time,weapon:this.weaponId,eye:{x:this.duelEye.x,y:this.duelEye.y,z:this.duelEye.z},view:{x:this.duelView.x,y:this.duelView.y,z:this.duelView.z},
      playerSpeed:Math.hypot(m.velocity.x,m.velocity.z),reloading:this.weapon.reloadingUntil!==null,bot,sees,health:versus?.health??this.defenders?.health??150});
  }
  /** 13.10: the other player replaces the duel bot (duel arenas only; call before the first step). */
  attachVersus(opponent:VersusOpponent){
    if(!isDuelMap(this.practiceMap)||!this.level)throw new Error('Real-time 1:1 needs a duel arena.');
    this.versus=opponent;this.defenders=null;this.adaptive=null;this.angles=null;this.hearing=null;this.drill=null;
    this.duel=new DuelRecorder(this.weaponId);this.duelResetAt=null;
    this.resetEncounter();
  }
  /** 13.10: the other player's shot struck this player in life `life`; true when it counted. */
  versusHit(damage:number,life:number,slow=0){
    const v=this.versus;if(!v||this.duelResetAt!==null||!v.damage(damage,life))return false;
    if(slow>0)this.tagPlayer(slow);
    if(!v.alive){this.duel?.playerKilled(this.time);this.duelResetAt=this.time+DUEL_ROUND_PAUSE;this.onVersusDeath?.(v.life);}
    return true;
  }
  /** 13.10: the other player reports its death in life `life`. When both fell at once, both hear of it here and the round counts for neither. */
  versusOpponentDied(life:number){
    const v=this.versus,t=this.targets[0];
    // A slow screen may not have shown this life yet; the death still counts, or the two scores would part for good.
    if(!v||!t||life<v.remoteLife)return false;
    if(t.active)this.eliminateTarget(t);else if(this.duelResetAt===null){this.duel?.botKilled(this.time);this.duelResetAt=this.time+DUEL_ROUND_PAUSE;}
    if(!v.alive)this.duel?.drawRound();
    return true;
  }
  /** 13.10: the other player fired (duel recorder). */
  versusShot(){if(this.versus)this.versus.lastShotTime=this.time;}
  versusReport(){const live=this.duel?.live(this.time);return this.versus!.report(live?.wins??0,live?.losses??0);}
  /** 13.10: ends the match once a side reached the rounds needed. */
  private finishVersus(){
    if(!this.versusReport().complete)return false;
    this.completed=true;this.running=false;this.onFinish?.();return true;
  }
  resetStatistics(){this.tap=new TapDrill(this.settings.drill);
    this.stats=new LifetimeStats();
    for(const key of Object.keys(this.operatorStats) as (keyof typeof this.operatorStats)[])this.operatorStats[key]=0;
    this.operatorLastShot=null;
    this.shots.length=0;
    this.kills.length=0;
    this.reactions.length=0;
    this.tracking={samples:0,onHead:0,errorSquared:0};
    this.pendingBrakeShot=null;}
  hudSummary(){return this.stats.apply(this.emptySummary,this.pendingBrakeShot);}
  summary(){return this.stats.apply(summarize(this.shots,this.kills,this.reactions,this.tracking),this.pendingBrakeShot);}
  /** The shots as saved: each with its 13.20 aim reference, when one was measured. */
  private savedShots():ShotEvent[]{return this.shots.map(shot=>{const r=this.aimReferences.get(shot);return r?{...shot,aimReference:r}:shot;});}
  snapshot():SessionData{return {...(this.versus?{versus:this.versusReport()}:{}),duel:this.duel?.snapshot(),...(this.hold?{hold:this.hold.snapshot()}:{}),...(this.listen?{listen:this.listen.snapshot()}:{}),...(this.clutch?{clutch:this.clutch.record()}:{}),...(this.site?{site:this.site.record()}:{}),...(this.adaptive?{adaptive:this.adaptive.snapshot()}:{}),sessionOptions:structuredClone(this.options),exercise:this.exercise?.snapshot(),
    ...(this.weaponTask?{weaponTask:this.weaponTask.report(this)}:{}),...(this.smoke?{smoke:this.smoke.record()}:{}),...(this.deathmatch?{deathmatch:this.deathmatch.record()}:{}),
    movementPractice:this.settings.movementTools?.enabled?this.movementPractice.snapshot():undefined,landings:{events:this.landings.totalEvents,recent:this.landings.historyRecent()},
      physics:{version:this.movement.physicsVersion,...(this.rules!=='legacy-v2'?{rules:this.rules,materialPhysicsVersion:SURFACE_CALIBRATION_VERSION}:{}),current:this.movement.physicsSnapshot(),
        transitions:this.physicsTransitions.map(t=>({...t}))},movement:this.movement.hopSnapshot(),operator:{...this.operatorStats},peeking:this.defenders?.snapshot(),
          tactical:this.level?{clears:this.defenders?.report.clears??this.angles?.clears??0,deaths:this.exposure.deaths,maxExposure:this.exposure.max,lastDeath:this.exposure.death}:undefined,
            drill:{...this.tap.stats},footsteps:{events:this.footsteps.totalEvents,botHeardEvents:this.defenders?.report.heardEvents??this.hearing?.heardEvents??this.angles?.heardEvents??0,
              finalAccumulation:this.footsteps.footstepAccumulation,recent:this.footsteps.historyRecent()},id:globalThis.crypto?.randomUUID?.()??`session-${Date.now()}-${this.settings.seed}`,
                createdAt:Date.now(),mode:this.mode,
                  weapon:this.options.weaponTask?.weapon??this.weaponId,duration:this.time,seed:this.settings.seed,settings:{...this.settings},shots:this.savedShots(),kills:this.kills.slice(),
                  reactions:this.reactions.slice(),tracking:{...this.tracking},summary:this.summary(),weaponTotals:structuredClone(this.stats.weapons),detailLimit:DETAIL_LIMIT};}
}

let constructingMath:MathMode|null=null;
// arsenal-v14 and air-control-v15 sessions ran portable math (12.61) and keep it.
function defaultMathFor(rules:SimulationRulesId):MathMode{
  return rules===CURRENT_SIMULATION_RULES||rules===STANCE_SIMULATION_RULES||rules===COMBAT_SIMULATION_RULES||rules===GUNPLAY_SIMULATION_RULES||rules===GAMEPLAY_SIMULATION_RULES||rules===AIR_CONTROL_SIMULATION_RULES||rules===ARSENAL_SIMULATION_RULES?CURRENT_MATH_MODE:'native';}
// Every method and getter runs under the instance's math mode; while the
// constructor (and its field initialisers) runs, the mode being built is used.
bindMathMode(SimulationCore,instance=>instance.math??constructingMath??CURRENT_MATH_MODE);

/**
 * 12.61: a simulation whose every step, method and construction runs under
 * its math mode (engine/math/deterministic.ts), so a portable session gives
 * the same result on Chrome, Firefox and Safari.
 */
export class Simulation extends SimulationCore {
  constructor(...args:ConstructorParameters<typeof SimulationCore>){
    const mode:MathMode=args[6]??defaultMathFor(args[4]??CURRENT_SIMULATION_RULES),outer=constructingMath;
    constructingMath=mode;
    if(mode!=='native')enterPortableMath(mode==='chromium');
    try{super(...args);}finally{if(mode!=='native')exitPortableMath();constructingMath=outer;}
  }
}

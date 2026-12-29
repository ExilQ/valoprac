import {kitShapesObstacle} from './CourseKit';
import {GpuTimer,type FrameProfiler,type FrameStats} from '../profiling/FrameProfiler';
import {GPU_RESOLUTION_FLOORS,LOW_INTERVAL_FLOOR,RefreshEstimate,gpuBudgetMs} from './GpuResolution';
import {ViewmodelMotion} from './viewmodelMotion';
import {deathFall,DEATH_VISUAL_SECONDS} from './deathPose';
import {cameraAspect,fovAspect} from '../../config/aspect';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {arenaPattern,loadArenaPatterns,type ArenaPatternSpec} from '../../config/arenaPatterns';
import {arenaLight,arenaPalette} from '../../config/arenaAppearance';
import {colorGradeFor,gradedPreset,NEUTRAL_GRADE} from '../../config/colorGrade';
import {arenaSky,DEFAULT_CLOUDS,SKY_CLOUDS,skySeed} from './ArenaAtmosphere';
import {arenaBackdrop,backdropKind} from './ArenaBackdrop';
import {bodyBurst,ImpactField,muzzleBurst,surfaceBurst} from './ImpactField';
import {bulletHoleGeometry,bulletHoleMaterial,HOLE_KIND} from './BulletHoles';
import {CASING_SIZE,casingGeometry,casingKind,SHELL_LIFE,type CasingKind} from './ShellCasings';
import {defenderMuzzle} from './DefenderWeaponGeometry';
import {createWindowGlass,writeWindowUV} from './WindowGlass';
import {arenaGroundPaint} from './ArenaGroundPaint';
import {floorImpactSurface,floorImpactSurfaceAt} from '../collision/floorImpact';
import {SURFACES,SURFACE_PARTICLE_PROFILES,type SurfaceId} from '../../config/surfaces';
import {VISUAL_MATERIALS,type VisualMaterialId} from '../../config/materials';
import {SurfaceMaterialLibrary,writeWorldScaleUV} from './SurfaceMaterials';
import {fetchBakedSurfaceManifest} from './BakedSurfaces';
import type {PenetrationSegment} from '../collision/Ballistics';
import type {Vec3} from '../types';
import {defenderWeaponGeometry} from './DefenderWeaponGeometry';
import {heldWeaponPose,holdTilt} from '../targets/weaponHold';
import {tacticalArchitecture,updateTacticalArchitecture} from './TacticalArchitecture';
import {PEEK_ZONES,zoneForScenario} from '../tactical/complex';
import {characterPartGeometry} from './CharacterGeometry';
import {applyBotAppearance} from './BotAppearance';
import {createEnemyRim,setEnemyRim,useCharacterFinishes,useEnemyRim,type EnemyHighlight} from './CharacterMaterial';
import {ENEMY_HIGHLIGHT_CHANGED,loadEnemyHighlight} from '../../config/enemyHighlight';
import {FIELD_CHARACTER_GEOMETRY,LEGACY_CHARACTER_GEOMETRY,usesWeaponHold} from '../targets/characterProfile';
import {CharacterBodies,bodyLevelsInUse,fieldRestParts,sculptedBodyAsset} from './body/CharacterBodies';
import {crumpleBody} from './body/bodyDeath';
import {bodyFade} from './body/bodyFade';
import {muzzleOf,type HeldMuzzle} from './heldMuzzle';
import {CasingPhysics,DROP_SECONDS,DroppedGuns,type CasingMesh} from './PropPhysics';
import {BODY_ASSETS,loadBodyAsset,type BodyTextureFiles} from './body/bodyAsset';
import {loadBodyLevelMaps} from './body/bodyMaps';
import {Target as RestTarget,type Target} from '../targets/Target';
import {SeededRandom} from '../simulation/random';
import {defenderAim} from '../tactical/DefenderAI';
import {architecturalBox,type BoxFinish} from './ArchitecturalBox';
import {obstacleFinishes} from './ObstacleFinishes';
import type {Obstacle} from '../collision/environment';
import {tacticalBands,tacticalRampGeometry,tacticalSurfaceStyle} from './TacticalSurface';
import {poseMagazine,poseViewmodel,viewmodelVerticalFov} from './viewmodel';
import {ReloadEase,reloadFrame,reloadRounds} from './reloadMotion';
import * as THREE from 'three';
import type { Simulation } from '../simulation/Simulation';
import type { PelletTrace, Settings, ShotEvent, WeaponId } from '../types';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { WEAPON_ORDER, isArsenal } from '../../config/weapons';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {muzzleTracerOrigin,TracerField} from './Tracers';
import {MUZZLE_HEAT_WEIGHT,MuzzleHeat} from './MuzzleEffects';
import {ViewmodelRecoil} from './ViewmodelRecoil';
import {BOUNCE_SHARE,SkyOcclusion} from './SkyOcclusion';
import {VIEWMODEL_LIGHTS,VIEWMODEL_MINIMUM_FILL,viewmodelLights,viewmodelMinimumFill} from './ViewmodelLighting';
import {applyShadowFit,fitDirectionalShadow,shadowCoverage} from './ShadowFit';
import {addUnrealVignette,captureArena,arenaCapturePosition,installUnrealFilmic,setVignetteAspect,unrealLookFor} from './UnrealLook';
installUnrealFilmic();
import {colorBatchSignature,mergeStaticArchitecture} from './StaticGeometry';
import {GroundContacts} from './GroundContacts';
import {SimpleMaterialSwap} from './SimpleMaterials';
import {DynamicResolution,DYNAMIC_RESOLUTION} from './DynamicResolution';
import {createCharacterBatches,useMultiDrawCharacters,type CharacterBatches,type CharacterBatchObject} from './CharacterBatches';
import { loadWeaponFinishes, loadKnifeSkin, KNIFE_SKIN_EVENT, WEAPON_FINISHES } from '../../config/weaponFinishes';
import { createWeaponView, type WeaponVisual } from './WeaponView';
import {FORM_STUDY_IDS,formStudyTemplate,loadFormStudy,sampleFormStudyClip,type FormStudyId} from './FormStudyModels';
import {HdGunLibrary} from './HdGunModels';
import {createArsenalView,isScopedArsenal} from './ArsenalView';
import {hasCombatOptic} from '../../config/gunplay';
import {cycleAction,drawPose,drawStyle,triggerPress} from '../../config/draw';
import {GUN_INSPECT_REST,gunInspectFrame,gunInspectPhase} from './gunInspect';
import { createKnifeView, KNIFE_SWING_SECONDS, knifeInspectPhase, nextKnifeCombo, type KnifeVisual } from './KnifeView';
import {detectGraphicsCapabilities,type GraphicsCapabilities} from './GraphicsCapabilities';
import {automaticGraphicsPatch,renderPixelRatio} from '../../config/graphicsPolicy';
import {cameraVerticalFov} from './projection';
import {subscribeLocale,translateText} from '../../i18n/locale';
import {RangeConsoleView} from './RangeConsoleView';
const nextFrame=()=>new Promise<void>(resolve=>{if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>resolve());else setTimeout(resolve,16);});
interface Impact {mesh:THREE.Mesh;shot:ShotEvent|null}
export interface ShaderPreparationReport {revision:number;milliseconds:number;programs:number;method:'parallel'|'synchronous';disposed:boolean;}
export interface ShaderPreparationStatus {stage:'idle'|'compiling'|'warming'|'gpu'|'ready'|'failed'|'disposed';
  revision:number;
  requestedRevision:number;
  elapsedMs:number;
  completedPrograms:number|null;
  totalPrograms:number;}
/** Layer of the merged static shadow casters: in the shadow pass only. */
export const SHADOW_PROXY_LAYER=7;
/** 12.39: the sun's shadow map is redrawn only when a caster moved, at most this often. */
export const SHADOW_REFRESH_HZ=60;
/** 13.11: how long the first shader preparation waits for eXiL's FORM STUDY rifle files. */
export const FORM_STUDY_WAIT_MS=8000;
/** 13.11: a magazine's front lip (front-top corner, in its own [y, z]): what an AK magazine rocks
 * about. Measured once from its parts at rest and kept on the group. */
function magazineLip(magazine:THREE.Object3D):readonly [number,number]{
  const kept=magazine.userData.lip as [number,number]|undefined;if(kept)return kept;
  const box=new THREE.Box3(),part=new THREE.Box3();
  for(const child of magazine.children)if(child instanceof THREE.Mesh){child.geometry.computeBoundingBox();child.updateMatrix();
    box.union(part.copy(child.geometry.boundingBox!).applyMatrix4(child.matrix));}
  const lip:[number,number]=box.isEmpty()?[0,0]:[box.max.y,box.min.z];magazine.userData.lip=lip;return lip;
}
/** VWE 7.8: largest edge of a floor-slab tile in metres (see floorSlab). */
export const FLOOR_TILE=4;
/** Tiles along one floor edge: at most FLOOR_TILE metres each, and always an odd count. */
export function floorSegments(length:number){const n=Math.max(1,Math.ceil(length/FLOOR_TILE));return n%2?n:n+1;}
/** Share of the fill light's irradiance an average surface keeps when it is folded into the sky light (Low). */
const FILL_FOLD=.35;
/** A casing is drawn along y; the barrel points down -z. */
const CASING_AXIS=new THREE.Vector3(1,0,0);
export class RangeRenderer {
  /** Dev graphics bench only: hide the optional architecture finishes (VWE 7.4 A/B timing). */
  benchArtDetailOff=false;
  private localizedSigns:(()=>void)[]=[];
  /** 13.14: painted face of the free range's settings console. */
  private consoleView:RangeConsoleView|null=null;
  private unsubscribeLocale:(()=>void)|undefined;
  recordFrames=true;
  /** Viewer-only camera. It never writes back into the authoritative movement,
   * aim, hit registration or submitted target-frame history. */
  inspectionCamera:{position:Vec3;target:Vec3;fov?:number}|null=null;
  /** Display-only: a replay bot-view hides the bot whose eyes the camera uses. */
  hiddenTarget:number|null=null;
  readonly capabilities:GraphicsCapabilities;
  renderer:THREE.WebGLRenderer;scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(75,1,0.05,420);
  private weaponScene=new THREE.Scene();private weaponCamera=new THREE.PerspectiveCamera(55,1,.03,4);
  private size=new THREE.Vector3();private position=new THREE.Vector3();
  private geometries=new Set<THREE.BufferGeometry>();private materials=new Set<THREE.Material>();private textures=new Set<THREE.Texture>();
  private architecture:THREE.Group|null=null;private defenderWeapons=new Map<WeaponId,THREE.InstancedMesh>();private heldMatrix=new THREE.Matrix4();private heldPose=new THREE.Object3D();
  /** Minimum preset: Lambert stand-ins for every PBR surface. */
  private readonly simpleMaterials=new SimpleMaterialSwap();
  /** 13.06: the viewmodel's own swap scales metal colours (see VIEWMODEL_MINIMUM_FILL). */
  private readonly simpleViewmodel=new SimpleMaterialSwap({metalLift:VIEWMODEL_MINIMUM_FILL.metalLift});
  private readonly minimumFill=viewmodelMinimumFill();
  /** 12.52 baked sky occlusion (UE Distance Field AO equivalent), High/Ultra only. */
  private skyOcclusion:SkyOcclusion|null=null;private fillLight:THREE.DirectionalLight|null=null;
  private hemiLight:THREE.HemisphereLight|null=null;private readonly hemiSky=new THREE.Color();private simpleRecheck=0;
  /** 12.49 Minimum: dynamic resolution and a flat sky (the equirectangular sky
   * shades every pixel before any geometry; a clear colour costs nothing). */
  private readonly dynamicResolution=new DynamicResolution({floor:DYNAMIC_RESOLUTION.floor,budgetMs:1000/60});
  private skyTexture:THREE.Texture|null=null;private skyWidth=0;
  /** 13.51: scenery outside the map, and the glass of every window (see ArenaBackdrop, WindowGlass). */
  private backdrop:THREE.Mesh|null=null;private glass:ReturnType<typeof createWindowGlass>|null=null;
  private get windowGlass(){return this.glass??=createWindowGlass();}
  private readonly flatSky=new THREE.Color();
  private characterBatches:CharacterBatches|null=null;
  private targetBatches:CharacterBatchObject[]=[];
  private targetMeshes:THREE.Mesh[][]=[];
  /** 13.11 sculpted bodies (null until the asset arrives, and for older character versions). */
  private bodies:CharacterBodies|null=null;private readonly bodyGroup=new THREE.Group();private bodyBuild=0;private bodyParts:THREE.Matrix4[][]=[];
  private targetMatrices:THREE.Matrix4[][]=[];
  private renderedTargetPositions:THREE.Vector3[]=[];
  private groundContacts!:GroundContacts;
  /** 13.53: dust, sparks and flashes in the world (ImpactField), and what each bullet hole looks like (BulletHoles). */
  private impactField:ImpactField|null=null;private holeLook:THREE.InstancedBufferAttribute|null=null;private burstSeed=0;
  /** 13.53: where each bot's gun ends in the world, as last drawn. */
  private readonly heldMuzzles=new Map<number,HeldMuzzle>();
  private impacts:Impact[]=[];
  private impactIndex=0;
  private decalBatch:THREE.InstancedMesh|null=null;private decalsDirty=true;private effectUp=new THREE.Vector3(0,1,0);
  private surfaceImpacts:THREE.Mesh[]=[];private surfaceImpactIndex=0;
  /** 12.53 VALORANT-style travelling tracers (one instanced draw call). */
  private readonly tracerField=new TracerField();private readonly tracerOrigin=new THREE.Vector3();
  /** 12.53 spray recoil animation of the first-person weapon. */
  /** 13.11: barrel heat per gun and the last shot whose flash has been drawn. */
  private readonly muzzleHeat=new MuzzleHeat();private readonly flashDrawn=new Map<string,number>();
  private readonly viewRecoil=new ViewmodelRecoil();private weapon=new THREE.Group();
  private effectNormal=new THREE.Vector3();private effectForward=new THREE.Vector3(0,0,1);
  private debrisGeometries={} as Record<keyof typeof SURFACE_PARTICLE_PROFILES,THREE.BufferGeometry>;
  private previousViewYaw=0;private previousViewPitch=0;
  private environmentTarget:THREE.WebGLRenderTarget|null=null;private sparks:{mesh:THREE.Mesh;velocity:THREE.Vector3;until:number}[]=[];private sparkIndex=0;
  private entryMarker:THREE.Mesh|null=null;
  private visuals={} as Record<WeaponId,WeaponVisual>;
  /** Weapons with a built viewmodel: the original four at start, arsenal guns on first equip. */
  private get builtWeapons(){return Object.keys(this.visuals) as WeaponId[];}private sun!:THREE.DirectionalLight;private readonly enemyRim=createEnemyRim(loadEnemyHighlight());
    private readonly onEnemyHighlight=(event:Event)=>{setEnemyRim(this.enemyRim,(event as CustomEvent<EnemyHighlight>).detail);this.needsDraw=true;};private composer:EffectComposer|null=null;
      /** Tells whether smoke covers the whole picture: no ambient occlusion then (SmokeMarks). */
      veiled:((camera:THREE.Camera)=>boolean)|null=null;
      private bloom:UnrealBloomPass|null=null;private ao:GTAOPass|null=null;private adsBlend=0;private settingsKey='';
  private materialLibrary!:SurfaceMaterialLibrary;
  private readonly patterns=loadArenaPatterns();private environmentSize=0;
  /** 12.51 High/Ultra arena reflection capture (see UnrealLook.ts). */
  private captureTarget:THREE.WebGLRenderTarget|null=null;private captureSize=0;private captureEnergy=1;private captureDynamic:THREE.Object3D[]|null=null;
  private baseExposure=1;private baseEnvironmentIntensity=1;private baseSunIntensity=1;private baseSkyIntensity=1;private baseFillIntensity=1;private output:OutputPass|null=null;
  private surfaceMaterials:THREE.MeshStandardMaterial[]=[];
  /** 13.53: a casing shaped like the round it held (ShellCasings). */
  private casings:Partial<Record<CasingKind,{geometry:THREE.BufferGeometry;material:THREE.Material[]}>>={};
  private shells:CasingMesh[]=[];private shellIndex=0;
  private readonly casingPhysics=new CasingPhysics();private readonly droppedGuns=new DroppedGuns();private readonly casingVelocity=new THREE.Vector3();
  private knife:KnifeVisual|null=null;private meleeSwing:{kind:'slash'|'stab';start:number;combo:number}|null=null;private lastMelee:{kind:'slash'|'stab';start:number;combo:number}|null=null;
  /** 13.10: simulation time the knife inspection (Y) started, null when none runs. */
  private knifeInspectStart:number|null=null;
  private onKnifeSkin=()=>this.refreshKnifeSkin();
  private gunSlide=0;private observer:ResizeObserver;private mounted=true;
  private viewport={ width:0, height:0, ratio:0, composer:null as EffectComposer|null };
  /** 12.39: a still frame (paused, briefing, preview) is redrawn only when
   * something visible changed; the shadow map only when a caster moved. */
  private needsDraw=true;private shadowDirty=true;private shadowForce=true;private shadowAge=Infinity;
  /** Request a redraw of a still frame (settings, resize, weapon, effects). */
  invalidate(){this.needsDraw=true;}
  get drawRequested(){return this.needsDraw;}
  private materialRevision=0;private preparedRevision=-1;private shaderKey='';private preparationPromise:Promise<ShaderPreparationReport>|null=null;
  private canvasWarmHidden=false;private canvasVisibility='';
  private preparationPhase:ShaderPreparationStatus['stage']='idle';private preparationStarted=0;private preparationRevision=-1;private completedPrograms:number|null=null;
  private preparationReport:ShaderPreparationReport={revision:-1,milliseconds:0,programs:0,method:'synchronous',disposed:false};
  constructor(private host:HTMLElement,public simulation:Simulation,private settings:Settings,
    options:{recordFrames?:boolean;/** Verification only: keep per-mesh static shadow casters. */shadowProxy?:boolean;
    /** Dev bench only: compile the filmic curve without the map grade (VWE 7.5 timing). */neutralGrade?:boolean}={}){
    this.recordFrames=options.recordFrames??true;
    // 12.22: native canvas MSAA when no full-screen pass is needed; with a composer,
    // the composer's own multisampled target antialiases instead (no FXAA blur).
    this.renderer=new THREE.WebGLRenderer({antialias:settings.antialias,powerPreference:'high-performance',alpha:false});
    this.capabilities=detectGraphicsCapabilities(this.renderer.getContext());
    settings={...settings,...automaticGraphicsPatch(settings,this.capabilities.recommendLow,this.capabilities.kind)};this.settings=settings;
    this.materialLibrary=new SurfaceMaterialLibrary({quality:settings.textureQuality,anisotropy:this.renderer.capabilities.getMaxAnisotropy(),
      scalarLow:this.capabilities.kind==='software',detail:settings.graphicsPreset!=='minimum'});
    // 13.13: baked 1024/2048px surface maps for High and Ultra replace the procedural ones as they load.
    if(typeof window!=='undefined'&&this.capabilities.kind!=='software')void fetchBakedSurfaceManifest().then(manifest=>{
      if(manifest&&!this.materialLibrary.stats().disposed)this.materialLibrary.useBakedSurfaces(manifest);
    });
    const light=arenaLight(simulation.practiceMap);
    // VWE 7.5: this renderer's programs are compiled with the map's colour grade
    // (Medium and up; Low skips it to stay inside its frame budget).
    // VWE 8: Low (no grade) compiles the cheaper rational fit of the same curve.
    installUnrealFilmic(options.neutralGrade||!gradedPreset(settings.graphicsPreset)?NEUTRAL_GRADE:colorGradeFor(simulation.practiceMap),
      settings.graphicsPreset==='low'&&!options.neutralGrade);
    // The painted sky is built on first use (after the sun is placed), never on Minimum.
    this.scene.background=this.flatSky;
    // Minimum's flat sky: the horizon tone a third of the way toward the zenith.
    this.flatSky.set(light.horizon).lerp(new THREE.Color(light.zenith),.35);
    this.renderer.info.autoReset=false;
    this.renderer.shadowMap.autoUpdate=false;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure=this.baseExposure=light.exposure;
    // 12.63: PCF soft blends its taps bilinearly; plain PCF summed hard
    // nearest-texel tests, so shadow edges stair-stepped at texel size.
    this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(light.horizon);
    this.renderer.setPixelRatio(renderPixelRatio(window.devicePixelRatio,settings.renderScale,host.clientWidth,host.clientHeight));
    if(this.recordFrames)simulation.renderedTargets.attach();this.renderer.domElement.setAttribute('aria-label',translateText('전술 사격 훈련장'));host.appendChild(this.renderer.domElement);
    this.scene.environmentIntensity=this.baseEnvironmentIntensity=light.environmentIntensity;this.ensureEnvironment(settings.graphicsPreset);
    this.scene.fog=new THREE.Fog(light.horizon,light.fogNear,light.fogFar);this.camera.rotation.order='YXZ';this.scene.add(this.camera);
    const hemi=this.hemiLight=new THREE.HemisphereLight(light.ambient,light.ground,this.baseSkyIntensity=light.ambientIntensity);this.hemiSky.copy(hemi.color);this.scene.add(hemi);
    const sun=this.sun=new THREE.DirectionalLight(light.sun,this.baseSunIntensity=light.sunIntensity);
    sun.position.set(-8,14,8);
    sun.target.position.set(0,0,-16);
    this.scene.add(sun,sun.target);
    sun.shadow.camera.left=-18;
    sun.shadow.camera.right=18;
    sun.shadow.camera.top=26;
    sun.shadow.camera.bottom=-26;
    sun.shadow.camera.near=1;
    sun.shadow.camera.far=65;
    sun.shadow.bias=-0.00025;
    sun.shadow.normalBias=0.025;
    sun.shadow.radius=2;
    const fill=this.fillLight=new THREE.DirectionalLight(light.fill,this.baseFillIntensity=light.fillIntensity);fill.position.set(4,5,-18);this.scene.add(fill);
    if(typeof window!=='undefined')window.addEventListener(ENEMY_HIGHLIGHT_CHANGED,this.onEnemyHighlight);
    this.buildEnvironment();const beforeDynamic=new Set(this.scene.children);this.buildTargets();this.buildDefenderWeapons();this.buildWeapon();this.startFormStudyLoad();this.buildImpacts();this.buildShells();
    if(simulation.rangeConsole){this.consoleView=new RangeConsoleView();this.scene.add(this.consoleView.mesh);}
    // Targets, bots, decals and shells stay out of the High/Ultra reflection capture
    // (static architecture merged later by batchStaticArchitecture stays in).
    this.captureDynamic=this.scene.children.filter(child=>!beforeDynamic.has(child));
    this.buildPolish();
    this.buildGroundPaint();
    this.buildEntryMarker();
    this.shadowProxyAllowed=options.shadowProxy!==false;
    this.batchStaticArchitecture();
    this.fitSunShadow();
    this.buildBackdrop();
    this.syncMetalEnvironment();
    this.applySettings(settings);
    this.observer=new ResizeObserver(()=>{this.resize();this.needsDraw=true;});this.observer.observe(host);this.resize();
    // A browser may reject WebGL construction entirely. Subscribe only after
    // initialization succeeds so failed attempts do not retain the renderer.
    this.unsubscribeLocale=subscribeLocale(()=>{
      this.renderer.domElement.setAttribute('aria-label',translateText('전술 사격 훈련장'));
      for(const paint of this.localizedSigns)paint();this.consoleView?.invalidate();this.needsDraw=true;
    });
  }
  get canvas(){return this.renderer.domElement;}
  /** Render pacing follows the effective hardware policy, independently of
   * authoritative settings recorded for deterministic replay. */
  get effectiveFrameLimit(){return this.settings.frameLimit;}
  get preparationReady(){return this.mounted&&this.preparedRevision===this.materialRevision;}
  get preparationStatus():ShaderPreparationStatus {
    const ready=this.preparationReady,phase=this.preparationPhase??'idle';
    return {stage:!this.mounted?'disposed':ready?'ready':phase==='ready'?'idle':phase,revision:this.preparationRevision??-1,requestedRevision:this.materialRevision,
      elapsedMs:ready?this.preparationReport.milliseconds:this.preparationStarted?Math.max(0,performance.now()-this.preparationStarted):0,completedPrograms:this.completedPrograms??null,
        totalPrograms:this.renderer.info.programs?.length??0};
  }
  /** Eagerly await before offering PointerLock. Calling this repeatedly shares
   * work; quality changes during compilation are prepared at their latest revision. */
  prepare():Promise<ShaderPreparationReport>{
    if(!this.mounted)return Promise.resolve({...this.preparationReport,disposed:true});
    if(this.preparationReady)return Promise.resolve(this.preparationReport);
    if(this.preparationPromise)return this.preparationPromise;
    this.preparationPromise=this.prepareLatest().finally(()=>{this.preparationPromise=null;});return this.preparationPromise;
  }
  private async prepareLatest():Promise<ShaderPreparationReport>{
    if(this.formStudyLoad&&!this.formStudyClosed){let timer:ReturnType<typeof setTimeout>|undefined;
      await Promise.race([this.formStudyLoad,new Promise<void>(resolve=>{timer=setTimeout(resolve,FORM_STUDY_WAIT_MS);})]);clearTimeout(timer);}
    this.formStudyClosed=true;
    while(this.mounted&&this.preparedRevision!==this.materialRevision){
      const revision=this.materialRevision,start=performance.now(),parallel=this.renderer.extensions.has('KHR_parallel_shader_compile');
      this.preparationRevision=revision;this.preparationStarted=start;this.preparationPhase='compiling';this.completedPrograms=null;
      try{
        this.renderer.compile(this.scene,this.camera);this.renderer.compile(this.weaponScene,this.weaponCamera);
        // Three's compileAsync owns an uncancellable material polling timer.
        // Poll the same KHR completion flag here so disposal or a changed
        // material revision cannot dereference destroyed programs later.
        if(parallel)await this.waitForPrograms(revision,start);
        if(!this.mounted)break;
        if(revision!==this.materialRevision)continue;
        // Material compilation alone does not allocate shadow/postprocessing
        // buffers or upload all hidden viewmodels. Warm those real paths into an
        // offscreen target without submitting a frame to shooting registration.
        this.preparationPhase='warming';this.warmRenderPaths();this.firstUse(this.renderer.info.programs??[]);this.preparationPhase='gpu';
        await this.waitForWarmDraw(revision,start);
      }catch(error){if(this.mounted){this.preparationPhase='failed';throw error;}break;}
      if(this.mounted&&revision===this.materialRevision){this.preparedRevision=revision;
        this.preparationPhase='ready';
        this.completedPrograms=this.renderer.info.programs?.length??0;
        this.preparationReport={revision,milliseconds:performance.now()-start,programs:this.renderer.info.programs?.length??0,method:parallel?'parallel':'synchronous',disposed:false};}
    }
    return {...this.preparationReport,disposed:!this.mounted};
  }
  /**
   * 13.0.12: runs each compiled program's first use (its error check and uniform lookup), which otherwise waits for
   * the driver on the first frame that draws it. The hidden guns are drawn only offscreen while warming, so the
   * on-screen variants of their shaders were first used on the first switch: a stall of a few hundred ms.
   */
  private firstUse(programs:readonly {getUniforms?:()=>unknown}[]){for(const program of programs)program.getUniforms?.();}
  private async waitForPrograms(revision:number,start:number){
    const gl=this.renderer.getContext(),extension=gl.getExtension('KHR_parallel_shader_compile');if(!extension)return;
    while(this.mounted&&revision===this.materialRevision){
      if(gl.isContextLost())throw new Error('Graphics context lost during shader preparation');
      const programs=this.renderer.info.programs??[];
      this.completedPrograms=programs.reduce((count,program)=>count+Number(!program.program||!!gl.getProgramParameter(program.program,extension.COMPLETION_STATUS_KHR)),0);
      const pending=this.completedPrograms<programs.length;
      if(!pending)return;if(performance.now()-start>45000)throw new Error('Shader preparation did not complete within45seconds');
      await new Promise<void>(resolve=>setTimeout(resolve,8));
    }
  }
  private async waitForWarmDraw(revision:number,start:number){
    const gl=this.renderer.getContext() as WebGL2RenderingContext;
    if(typeof gl.fenceSync!=='function'){gl.finish();return;}
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!fence){gl.finish();return;}
    gl.flush();
    try{
      while(this.mounted&&revision===this.materialRevision){
        if(gl.isContextLost())throw new Error('Graphics context lost during warm rendering');
        const status=gl.clientWaitSync(fence,0,0);
        if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED)return;
        if(status===gl.WAIT_FAILED)throw new Error('Shader warm render fence failed');
        if(performance.now()-start>45000)throw new Error('Graphics preparation did not complete within45seconds');
        await new Promise<void>(resolve=>setTimeout(resolve,8));
      }
    }finally{if(!gl.isContextLost())gl.deleteSync(fence);}
  }
  private warmRenderPaths(){
    const previousTarget=this.renderer.getRenderTarget(),previousClear=this.renderer.autoClear,weaponVisible=this.weapon.visible;
    const built=this.builtWeapons,weaponVisibility=built.map(id=>this.visuals[id].root.visible),probe=new THREE.WebGLRenderTarget(16,16);
    const composerScreen=this.composer?.renderToScreen;
    const candidates:(THREE.Object3D|undefined)[]=[this.impacts[0]?.mesh,this.surfaceImpacts[0],this.tracerField.mesh,this.impactField?.mesh,this.shells[0]?.mesh,this.sparks[0]?.mesh,
      ...this.builtWeapons.map(id=>this.visuals[id].muzzle)];
    const representatives=candidates.filter((v):v is THREE.Object3D=>!!v);
    const effectVisibility=representatives.map(mesh=>mesh.visible),effectCulling=representatives.map(mesh=>mesh.frustumCulled);
    try{
      if(!this.canvasWarmHidden){this.canvasVisibility=this.canvas.style.visibility;this.canvas.style.visibility='hidden';this.canvasWarmHidden=true;}
      this.updateCharacters(1);
      this.weapon.visible=true;for(const id of built)this.visuals[id].root.visible=true;if(this.knife){this.knife.root.visible=true;this.knife.showAll(true);}
        for(const mesh of representatives){mesh.visible=true;mesh.frustumCulled=false;}this.decalsDirty=true;this.updateSurfaceDecals();
      this.scene.updateMatrixWorld(true);this.weaponScene.updateMatrixWorld(true);this.renderer.setRenderTarget(probe);
      // The shadow map no longer updates every frame (12.39), so request one
      // pass here; otherwise its depth shaders compile on the first real frame.
      if(this.renderer.shadowMap.enabled){this.renderer.shadowMap.needsUpdate=true;this.shadowDirty=true;}
      this.renderer.render(this.scene,this.camera);this.renderer.clearDepth();this.renderer.render(this.weaponScene,this.weaponCamera);
      // Regular offscreen targets use linear output in Three. Also warm the
      // actual default framebuffer's sRGB variant while the canvas is hidden;
      // otherwise the first visible frame can compile a second shader set.
      this.renderer.setRenderTarget(null);for(const id of built)this.visuals[id].root.visible=id===this.simulation.weaponId;if(this.knife){this.knife.showAll(false);
        this.knife.root.visible=this.simulation.weaponId==='knife';}
      this.renderer.render(this.scene,this.camera);this.renderer.clearDepth();this.renderer.render(this.weaponScene,this.weaponCamera);
      if(this.composer){this.composer.renderToScreen=true;this.composer.render(0);}
    }finally{
      if(this.composer&&composerScreen!==undefined)this.composer.renderToScreen=composerScreen;
      this.weapon.visible=weaponVisible;built.forEach((id,i)=>{this.visuals[id].root.visible=weaponVisibility[i];});if(this.knife){this.knife.showAll(false);
        this.knife.root.visible=this.simulation.weaponId==='knife';}representatives.forEach((mesh,i)=>{mesh.visible=effectVisibility[i];mesh.frustumCulled=effectCulling[i];});this.decalsDirty=true;
          this.updateSurfaceDecals();
      this.renderer.autoClear=previousClear;this.renderer.setRenderTarget(previousTarget);probe.dispose();
    }
  }
  private ensureEnvironment(quality:Settings['graphicsPreset']){
    // PBR metal still has an indirect reflection on Low. The previous renderer
    // generated a256px PMREM even when its Low preset discarded the result.
    // Minimum draws Lambert only (no reflections anywhere): build no probe.
    if(quality==='minimum'){this.scene.environment=null;this.weaponScene.environment=null;this.syncMetalEnvironment();return;}
    const size={low:32,medium:64,high:128,ultra:128}[quality];
    if(size!==this.environmentSize){const probe=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(this.renderer);
      let next:THREE.WebGLRenderTarget;
      try{next=pmrem.fromScene(probe,.04,.1,100,{size});}finally{probe.dispose();
      pmrem.dispose();}
      this.environmentTarget?.dispose();
      this.environmentTarget=next;
      this.environmentSize=size;}
    let environment=this.environmentTarget?.texture??null,energy=1;
    // Medium/High/Ultra: Unreal-style reflection capture of the real arena, once
    // the static map exists (the first call runs before it is built).
    const look=unrealLookFor(quality);
    if(look.captureSize>0&&this.captureDynamic){
      if(this.captureSize!==look.captureSize){this.captureTarget?.dispose();this.captureTarget=null;this.captureSize=look.captureSize;
        const probe=new RoomEnvironment();
        try{const capture=captureArena(this.renderer,this.scene,this.capturePosition(),look.captureSize,this.captureDynamic,probe);
          this.captureTarget=capture.target;
          this.captureEnergy=capture.energyScale;}
        catch{this.captureTarget=null;this.captureEnergy=1;}finally{probe.dispose();}}
      if(this.captureTarget){environment=this.captureTarget.texture;energy=this.captureEnergy;}
    }
    this.scene.environment=quality==='low'?null:environment;this.weaponScene.environment=environment;
    this.scene.environmentIntensity=this.baseEnvironmentIntensity*energy*look.skyScale;this.weaponScene.environmentIntensity=.8*energy;
    this.syncMetalEnvironment();
  }
  /**
   * 12.52 High/Ultra: static casters write their sun-facing (front) faces into
   * the shadow map. With back faces (Three's default) the depth stored at a wall
   * base is the shaded face flush with the floor, so floor points within a texel
   * of it read as lit — a bright sliver along every wall base. Front faces put a
   * whole wall thickness between caster and floor, which also allows a larger
   * bias without acne. Other presets keep the previous settings.
   */
  private applyContactShadows(enabled:boolean,resolution:number){
    const skip=new Set(this.captureDynamic??[]);
    const visit=(object:THREE.Object3D)=>{if(skip.has(object))return;const mesh=object as THREE.Mesh;
      if(mesh.isMesh&&mesh.castShadow)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
        if(!('contactShadowSide' in material.userData))material.userData.contactShadowSide=material.shadowSide;
        const side=enabled?THREE.FrontSide:material.userData.contactShadowSide as THREE.Side|null;
        if(material.shadowSide!==side){material.shadowSide=side;material.needsUpdate=true;}}
      for(const child of object.children)visit(child);};
    visit(this.scene);
    const shadow=this.sun.shadow;
    if(enabled){shadow.bias=resolution>=4096?-.0004:-.0006;shadow.normalBias=resolution>=4096?.03:.04;}else{shadow.bias=-.00025;shadow.normalBias=.025;}
  }
  /** Sky occlusion plus the sun's first bounce off this map's floor colour. */
  private createSkyOcclusion(){
    const toSun=this.sun.position.clone().sub(this.sun.target.position).normalize();
    // Irradiance at a wall base from a half-plane of sunlit floor: ½ · albedo · E · cos θ.
    const floor=new THREE.Color(arenaPalette(this.simulation.practiceMap).floor);
    const bounce=floor.multiply(this.sun.color).multiplyScalar(.5*this.sun.intensity*Math.max(0,toSun.y)*BOUNCE_SHARE);
    // Sun's share of the direct light on an open floor (the fill light keeps the rest).
    const fill=this.fillLight,up=new THREE.Vector3(0,1,0);
    const sunUp=this.sun.intensity*Math.max(0,toSun.y),fillUp=fill?fill.intensity*Math.max(0,fill.position.clone().sub(fill.target.position).normalize().dot(up)):0;
    return new SkyOcclusion(this.simulation.obstacles,this.simulation.level?.bounds,toSun,bounce,sunUp+fillUp>0?sunUp/(sunUp+fillUp):0);
  }
  /** Eye height at the middle of the playable area (the range: mid-lane). */
  private capturePosition(){return arenaCapturePosition(this.simulation.level?.bounds);}
  /** Low keeps the arena without an environment map (cheaper fragments), but a
   * metal surface lit only directly renders near-black (steel decks measured
   * luminance 12 on Low vs 55 on Medium). Give only metallic arena materials
   * the existing small probe on Low; other presets use the scene environment. */
  private syncMetalEnvironment(){
    const fallback=this.settings.graphicsPreset==='low'?this.environmentTarget?.texture??null:null;
    // A material envMap ignores scene.environmentIntensity, so match it here.
    // Weapon and knife views keep their own environment (and intensity) on Low.
    const intensity=fallback?this.scene.environmentIntensity:1,viewmodel=new Set<THREE.Material>();
    this.weaponScene.traverse(o=>{const m=(o as THREE.Mesh).material;if(m)for(const x of Array.isArray(m)?m:[m])viewmodel.add(x);});
    for(const m of this.materials)if(m instanceof THREE.MeshStandardMaterial&&m.userData.surfaceMaterialManaged&&m.metalness>=.5&&!viewmodel.has(m)){m.envMapIntensity=intensity;
      if(m.envMap!==fallback){m.envMap=fallback;
      m.needsUpdate=true;}}
  }
  get materialMemory(){return this.materialLibrary.stats();}
  get characterRendering(){return this.characterBatches?.getStats()??null;}
  private material(color:number,_roughness=.8,family:VisualMaterialId='painted-concrete',pattern:ArenaPatternSpec={}){
    const m=this.materialLibrary.material(family,{tint:color,...pattern});this.materials.add(m);return m;
  }
  /** 12.52: a box standing on the floor is sunk by its bevel radius into the floor
   *  slab, so its rounded bottom edge cannot leave a lit gap under the wall
   *  (sunlight leaked through that 3.5 cm tunnel at every wall base). */
  private box(w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material,finishes?:readonly BoxFinish[]){const r=Math.min(.035,Math.min(w,h,d)*.12);
    if(Math.abs(y-h/2)<.01&&r>0&&(finishes||Math.min(w,h,d)>.09)){h+=r;
    y-=r/2;}
    const g=finishes||Math.min(w,h,d)>.09?architecturalBox(w,h,d,r,finishes):new THREE.BoxGeometry(w,h,d);
    this.geometries.add(g);
    const m=new THREE.Mesh(g,material);
    m.position.set(x,y,z);
    m.updateMatrix();
    const family=material.userData.visualMaterialId as VisualMaterialId|undefined;
    if(family)writeWorldScaleUV(g,material.userData.surfaceMetersPerTile??VISUAL_MATERIALS[family].metersPerTile,m.matrix);
    m.castShadow=true;
    m.receiveShadow=true;
    m.userData.staticRange=true;
    this.scene.add(m);
    return m;}
  /**
   * VWE 7.8: the floor slab's top is split into tiles of at most FLOOR_TILE metres. As one
   * pair of 65 m triangles, the software renderer read the baked sky light and sun shadow
   * from the wrong place near the camera (VWE_7_7.md). Same draw call, a few hundred vertices.
   * The tile count is odd, so no vertex sits under the arena capture point (the floor's
   * centre): a vertex there lies on the w = 0 plane of the side cube faces, and the
   * software renderer turned it into NaN that blacked out the whole capture.
   */
  private floorSlab(w:number,d:number,x:number,z:number,material:THREE.Material){
    const g=new THREE.BoxGeometry(w,.15,d,floorSegments(w),1,floorSegments(d));g.clearGroups();
    this.geometries.add(g);
    const m=new THREE.Mesh(g,material);m.position.set(x,-.075,z);m.updateMatrix();
    const family=material.userData.visualMaterialId as VisualMaterialId|undefined;
    if(family)writeWorldScaleUV(g,material.userData.surfaceMetersPerTile??VISUAL_MATERIALS[family].metersPerTile,m.matrix);
    m.castShadow=true;m.receiveShadow=true;m.userData.staticRange=true;
    this.scene.add(m);
    return m;
  }
  private obstacleBox(obstacle:Obstacle,material:THREE.MeshStandardMaterial){
    const {x:w,y:h,z:d}=obstacle.box.getSize(this.size);
    const {x,y,z}=obstacle.box.getCenter(this.position);
    const finishes=tacticalBands(obstacle,this.simulation.practiceMap);
    if(!finishes){
      const mesh=this.box(w,h,d,x,y,z,material);
      if(material.transparent){mesh.userData.staticRange=false;mesh.castShadow=false;}
      return mesh;
    }
    const family=material.userData.visualMaterialId as VisualMaterialId;
    const painted=this.materialLibrary.material(family,{
      tint:0xffffff,roughness:material.roughness,metalness:material.metalness,
      normalStrength:material.normalScale.x,vertexColors:true,
      surfacePattern:material.userData.surfacePattern,metersPerTile:material.userData.surfaceMetersPerTile,
    });
    this.materials.add(painted);
    return this.box(w,h,d,x,y,z,painted,finishes);
  }
  /** 13.51: added after the shadow fit, the static batches and the capture list, so it changes none of them. */
  private buildBackdrop(){
    const map=this.simulation.practiceMap,light=arenaLight(map),bounds=map==='range'?[-12,-30,24,40]:this.simulation.level?.bounds??[-24,-24,48,48];
    const sun=this.sun.position.clone().sub(this.sun.target.position);
    const geometry=arenaBackdrop(backdropKind(map),{bounds,seed:skySeed(map),horizon:light.horizon,sunColor:light.sun,sun});
    // Shaded and hazed when built. The painted sky skips tone mapping in the forward pass, so this does too.
    const material=new THREE.MeshBasicMaterial({vertexColors:true,fog:false,toneMapped:false});
    const mesh=this.backdrop=new THREE.Mesh(geometry,material);
    mesh.name='VALOPRAC distant scenery';mesh.matrixAutoUpdate=false;
    this.geometries.add(geometry);this.materials.add(material);this.scene.add(mesh);
    this.captureDynamic?.push(mesh);
  }
  private buildGroundPaint(){
    const geometry=arenaGroundPaint(this.simulation.practiceMap);
    if(!geometry)return;
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='VALOPRAC route and lane paint';
    mesh.receiveShadow=true;
    this.geometries.add(geometry);this.materials.add(material);this.scene.add(mesh);
  }
  private buildEnvironment(){
    if(this.simulation.practiceMap!=='range'){this.buildTactical();return;}

    const style=arenaPalette('range');
    const floor=this.material(style.floor,.94,style.floorFamily,arenaPattern('range',true,this.patterns)),trim=this.material(style.trim,.7,'painted-metal'),metal=this.material(style.skirt,.55,
      'brushed-metal'),accent=this.material(style.accent,.85,'painted-concrete');
    this.floorSlab(24,40,0,-10,floor);
    // Broad expansion seams give depth without high-frequency combat clutter.
    const seam=this.material(0x7a8d90,.95);for(let z=5;z>-30;z-=5)this.box(23.9,.006,.024,0,.004,z,seam);
    for(const o of this.simulation.obstacles)this.obstacleBox(o,this.tacticalSurface(o));
    for(let z=6;z>-30;z-=6){this.box(0.12,5,0.3,-11.94,2.5,z,metal);this.box(0.12,5,0.3,11.94,2.5,z,metal);this.box(24,0.22,0.3,0,5,z,trim);}
    for(let x=-10;x<=10;x+=5){this.box(0.06,0.015,35,x,0.013,-10,metal);}
    this.box(21,0.08,0.06,0,0.014,0,accent);this.box(0.06,0.015,28,0,0.013,-14,accent);
    this.box(18,3.9,0.08,0,2,-29.94,this.material(0x557783,.92,'painted-concrete'));
    const points:THREE.Vector3[]=[];
    for(let x=-9;x<=9;x+=0.5){points.push(new THREE.Vector3(x,0.1,-29.885),new THREE.Vector3(x,3.9,-29.885));}
    for(let y=0.1;y<=3.9;y+=0.5){points.push(new THREE.Vector3(-9,y,-29.885),new THREE.Vector3(9,y,-29.885));}
    const geometry=new THREE.BufferGeometry().setFromPoints(points);
    this.geometries.add(geometry);
    const mat=new THREE.LineBasicMaterial({color:0xb5d4cb,transparent:true,opacity:0.36});
    this.materials.add(mat);
    this.scene.add(new THREE.LineSegments(geometry,mat));
    for(const radius of [0.07,0.3,0.65,1.1]){const g=new THREE.RingGeometry(radius-0.009,radius,64);
      this.geometries.add(g);
      const m=new THREE.MeshBasicMaterial({color:0xe7dcab,side:THREE.DoubleSide});
      this.materials.add(m);
      const ring=new THREE.Mesh(g,m);
      ring.position.set(0,1.64,-29.87);
      this.scene.add(ring);}
    this.addSign('01',-10,3.4,-29.82,1.2);this.addSign('머리만 유효',0,4.5,-29.82,2.6);
    for(const [label,z] of [['10 미터',-5],['20 미터',-15],['30 미터',-25]] as const)this.addSign(label,-10.7,0.025,z,1.6,true);
    // Simple faux skylight strips use emissive materials with no dynamic shadow cost.
    const light=new THREE.MeshBasicMaterial({color:0xcde7df});this.materials.add(light);
    for(let z=3;z>-29;z-=6){this.box(3,0.04,0.25,-6,4.85,z,light);this.box(3,0.04,0.25,6,4.85,z,light);}
  }
  private buildEntryMarker(){
    const gate=this.simulation.scenario?.entryGate;
    if(!gate)return;
    const geometry=new THREE.BoxGeometry(gate.halfWidth*2,.016,.075);
    const material=new THREE.MeshBasicMaterial({color:0xc782f4});
    const marker=new THREE.Mesh(geometry,material);
    marker.position.set(gate.center.x,gate.center.y+.022,gate.center.z);
    marker.rotation.y=Math.atan2(-gate.forwardX,-gate.forwardZ);
    this.geometries.add(geometry);this.materials.add(material);
    this.entryMarker=marker;
    this.scene.add(marker);
  }
  private addSign(text:string,x:number,y:number,z:number,width:number,floor=false,reverse=false){const canvas=document.createElement('canvas');
    canvas.width=512;
    canvas.height=128;
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textures.add(texture);
    const paint=()=>{ctx.clearRect(0,0,512,128);
      ctx.fillStyle='#fff3cd';
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.font='600 48px sans-serif';
      ctx.fillText(translateText(text),256,64,490);
      texture.needsUpdate=true;};
    paint();this.localizedSigns.push(paint);
    const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false});
    this.materials.add(material);
    const g=new THREE.PlaneGeometry(width,width/4);
    this.geometries.add(g);
    const mesh=new THREE.Mesh(g,material);
    mesh.position.set(x,y,z);
    if(floor)mesh.rotation.x=-Math.PI/2;else if(reverse)mesh.rotation.y=Math.PI;
    this.scene.add(mesh);
  }
  private buildTargets(){
    // The canonical animated surface matrices remain the hit-registration input.
    // GPU grouping and visibility compaction never alter those world poses.
    const version=this.simulation.characterGeometry,field=version!==LEGACY_CHARACTER_GEOMETRY;
    const familyFor=(part:number):VisualMaterialId=>part===0?'composite':field||part<7?'fabric':'rubber';
    const byFamily=new Map<VisualMaterialId,THREE.MeshStandardMaterial>(),geometries:THREE.BufferGeometry[]=[],perPart:THREE.MeshStandardMaterial[]=[];
    const count=this.simulation.targets.length;
    for(let j=0;j<11;j++){
      const family=familyFor(j),geometry=applyBotAppearance(characterPartGeometry(j,version),this.settings.botAppearance),part=this.simulation.targets[0]?.parts[j];
      let material=byFamily.get(family);
      if(!material){
        const options=field?{tint:0xffffff,vertexColors:true,roughness:1,normalStrength:.12}:{tint:0xffffff,vertexColors:true};
        material=this.materialLibrary.material(family,options);
        if(field)useCharacterFinishes(material);
        useEnemyRim(material,this.enemyRim);
        byFamily.set(family,material);
        this.materials.add(material);
      }
      const scale=part?new THREE.Matrix4().makeScale(part.size.x,part.size.y,part.size.z):undefined;
      writeWorldScaleUV(geometry,VISUAL_MATERIALS[family].metersPerTile,scale);
      this.geometries.add(geometry);
      geometries.push(geometry);
      perPart.push(material);
    }
    this.characterBatches=createCharacterBatches(geometries,perPart,count,this.settings.graphicsPreset!=='minimum'&&useMultiDrawCharacters(this.capabilities,
      !!this.renderer.getContext().getExtension('WEBGL_multi_draw')));
    this.targetBatches=[...this.characterBatches.objects];for(const batch of this.targetBatches)this.scene.add(batch);
    for(let i=0;i<count;i++){
      const meshes=geometries.map((geometry,j)=>{const mesh=new THREE.Mesh(geometry,perPart[j]);mesh.matrixAutoUpdate=false;return mesh;});
      this.targetMeshes.push(meshes);this.targetMatrices.push(meshes.map(mesh=>mesh.matrix));this.renderedTargetPositions.push(new THREE.Vector3());
    }
    this.buildBodies(version,count,byFamily);
    this.groundContacts=new GroundContacts(count,g=>this.geometries.add(g),m=>this.materials.add(m),t=>this.textures.add(t));this.scene.add(this.groundContacts.rings,this.groundContacts.shadows);
  }
  /** 13.11: the sculpted, skinned bodies replace the part meshes once their asset has loaded. */
  private buildBodies(version:string,count:number,byFamily:Map<VisualMaterialId,THREE.MeshStandardMaterial>){
    this.bodyGroup.name='sculpted characters';this.scene.add(this.bodyGroup);
    this.bodyParts=Array.from({length:count},()=>Array.from({length:11},()=>new THREE.Matrix4()));
    if(version!==FIELD_CHARACTER_GEOMETRY||count===0||typeof fetch==='undefined')return;
    const build=++this.bodyBuild,head=byFamily.get('composite'),outfit=byFamily.get('fabric');if(!head||!outfit)return;
    // 13.58: each look is its own asset (the training bot's head is a helmet, not a painted face).
    const look=this.settings.botAppearance==='agent'?'agent':'trainingBot',url=BODY_ASSETS[look].url;
    void sculptedBodyAsset(url,()=>loadBodyAsset(url)).then(async asset=>{
      if(!asset||build!==this.bodyBuild||!this.characterBatches)return;
      // 13.12: the baked maps of the levels this preset draws (the rest keep vertex colours).
      const anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy());
      const used=new Set(this.settings.graphicsPreset==='minimum'?[]:bodyLevelsInUse(this.settings.graphicsPreset,asset.lods.length));
      const maps=await Promise.all(asset.lods.map((lod,i)=>{const files=lod.userData.texture as BodyTextureFiles|undefined;
        return files&&used.has(i)?loadBodyLevelMaps(files,url.replace(/[^/]*$/,''),asset.header.sourceHash,anisotropy):null;}));
      if(build!==this.bodyBuild||!this.characterBatches){for(const m of maps)if(m){m.albedo.dispose();m.normal.dispose();m.orm.dispose();}return;}
      // The asset carries its look's own colours: no recolouring.
      const prepare=(g:THREE.BufferGeometry)=>{writeWorldScaleUV(g,VISUAL_MATERIALS.fabric.metersPerTile);return g;};
      const rest=fieldRestParts(()=>new RestTarget(0,'stationary',new SeededRandom(0)));
      this.useShadowProxyLayer();
      // 13.58: the bot's body carries its visor band in its shape; only the lit line is added (botVisor.ts).
      this.bodies=new CharacterBodies(asset,count,{head,outfit},prepare,rest,maps,look==='trainingBot'?'line':false,SHADOW_PROXY_LAYER);
      this.bodyGroup.add(this.bodies.group);this.needsDraw=true;this.shadowDirty=true;
    });
  }
  private buildDefenderWeapons(){
    if(!this.simulation.defenders&&!this.simulation.versus)return;
    const material=this.materialLibrary.material('painted-metal',{tint:0xffffff,vertexColors:true});this.materials.add(material);
    for(const id of WEAPON_ORDER){const geometry=defenderWeaponGeometry(id);
      writeWorldScaleUV(geometry,VISUAL_MATERIALS['painted-metal'].metersPerTile);
      this.geometries.add(geometry);
      geometry.computeBoundingBox();
      const batch=new THREE.InstancedMesh(geometry,material,this.simulation.targets.length);
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      batch.frustumCulled=false;
      batch.name=`${id} defender equipment`;
      this.scene.add(batch);
      this.defenderWeapons.set(id,batch);}
  }
  private defenderWeaponPoses=new Map<string,Float32Array>();private defenderWeaponsMoved=false;
  private updateDefenderWeapons(alpha:number){
    const ai=this.simulation.defenders,versus=this.simulation.versus;if(!ai&&!versus)return;
    for(const [id,batch] of this.defenderWeapons){
      let equipped=0;
      // 13.10: in a 1:1 match target 0 is the other player, holding the gun it has out.
      // Target 1 is this player's own body, in a match replay only.
      if(versus)for(let i=0;i<2;i++){const shown=i?versus.self:versus.held,t=this.simulation.targets[i];
        if(shown&&t&&shown.weapon===id&&t.enabled&&t.active)this.placeHeldWeapon(batch,id,equipped++,t,shown.pose,shown.pitch,0,alpha);}
      else for(const t of this.simulation.targets){const memory=ai!.memories[t.id];
        if(!memory||memory.weapon!==id||!t.enabled||!t.active)continue;
        const [pitch,yaw]=defenderAim(memory);
        this.placeHeldWeapon(batch,id,equipped++,t,(memory as {pose?:number}).pose??.35,pitch,yaw,alpha);
      }
      // 13.53: a dead bot's gun falls to the floor and stays there as long as the body does.
      for(const t of this.simulation.targets){const held=this.heldMuzzles.get(t.id),age=this.simulation.time-t.deadAt;
        if(!held||held.weapon!==id||!t.enabled||t.active||age<0||age>=DROP_SECONDS||equipped>=this.simulation.targets.length)continue;
        batch.setMatrixAt(equipped++,this.droppedGuns.pose(t.id,this.simulation.obstacles,t.deadAt,age,held.matrix,batch.geometry.boundingBox!,this.heldMatrix));}
      // Upload only when a held weapon moved: an unchanged pose needs no buffer write or shadow pass.
      const array=batch.instanceMatrix.array as Float32Array,previous=this.defenderWeaponPoses.get(id),length=equipped*16;
      let changed=!previous||batch.count!==equipped;if(!changed)for(let i=0;i<length;i++)if(previous![i]!==array[i]){changed=true;break;}
      if(changed){this.defenderWeaponPoses.set(id,array.slice(0,length));batch.instanceMatrix.needsUpdate=true;this.defenderWeaponsMoved=true;}
      batch.count=equipped;batch.visible=equipped>0;batch.castShadow=this.settings.shadowQuality!=='off';
    }
  }
  /** Writes instance `slot` of `batch`: the gun `t` holds at `pose`, aimed at `pitch` and `yaw`. */
  private placeHeldWeapon(batch:THREE.InstancedMesh,id:WeaponId,slot:number,t:Target,pose:number,pitch:number,yaw:number,alpha:number){
    if(usesWeaponHold(t.characterGeometry)){
      // 13.06: the gun sits in the upper body where both hands hold it (engine/targets/weaponHold.ts).
      heldWeaponPose(id,pose,pitch,yaw,this.heldPose,holdTilt(t));this.heldMatrix.multiplyMatrices(t.upper.matrixWorld,this.heldPose.matrix);
    }else{
      this.heldPose.position.set(.13,.9+.37*pose,.1+.35*pose);
      this.heldPose.rotation.set((1-pose)*.75-pitch*pose,yaw,0);
      this.heldPose.scale.setScalar(1);
      this.heldPose.updateMatrix();
      this.heldMatrix.multiplyMatrices(t.root.matrixWorld,this.heldPose.matrix);
    }
    this.heldMatrix.elements[12]+=(t.previous.x-t.position.x)*(1-alpha);
    this.heldMatrix.elements[14]+=(t.previous.z-t.position.z)*(1-alpha);
    batch.setMatrixAt(slot,this.heldMatrix);
    let gun=this.heldMuzzles.get(t.id);if(!gun)this.heldMuzzles.set(t.id,gun={at:new THREE.Vector3(),holder:new THREE.Vector3(),matrix:new THREE.Matrix4(),weapon:id,time:0});
    defenderMuzzle(id,gun.at).applyMatrix4(this.heldMatrix);gun.matrix.copy(this.heldMatrix);gun.holder.copy(t.position);gun.weapon=id;gun.time=this.simulation.time;
  }
  /**
   * 13.0.12: builds the player's primary and sidearm ahead, so preparation warms them and the first switch (number
   * key 2 to the Classic) no longer builds a gun, compiles its shaders and loads its HD model in the middle of a fight.
   * A gun chosen after preparation (in the shop) compiles in the background.
   */
  prebuildWeapons(ids:readonly WeaponId[]){
    const fresh=[...new Set(ids)].filter(id=>id!=='knife'&&isArsenal(id)&&!this.visuals[id]);if(!fresh.length||!this.mounted)return;
    const prepared=this.preparationReady;for(const id of fresh)this.buildArsenalVisual(id);
    // With KHR_parallel_shader_compile the programs link while play goes on.
    if(prepared)for(const id of fresh)this.renderer.compile(this.visuals[id].root,this.weaponCamera,this.weaponScene);
  }
  private buildArsenalVisual(id:WeaponId){
    if(!isArsenal(id)||this.visuals[id])return;
    const visual=createArsenalView(id,g=>{this.geometries.add(g);return g;},m=>{this.materials.add(m);return m;},this.materialLibrary);
    visual.root.visible=false;this.visuals[id]=visual;this.weapon.add(visual.root);void this.loadHdGun(id);
    visual.accent.emissiveIntensity=this.settings.premiumTheme?0.65:0.08;
    if(this.simpleViewmodel.active)this.simpleViewmodel.apply([this.weaponScene],true);
  }
  private buildWeapon(){
    this.weaponCamera.add(this.weapon);
    this.weaponScene.add(this.weaponCamera);
    this.weaponScene.environment=this.scene.environment;
    this.weaponScene.environmentIntensity=VIEWMODEL_LIGHTS.environment;
    for(const light of viewmodelLights())this.weaponScene.add(light);
    this.weaponScene.add(this.minimumFill);
    const finishes=loadWeaponFinishes();
    for(const id of WEAPON_ORDER){
      const finish=finishes[id];
      const visual=createWeaponView(id,g=>{this.geometries.add(g);return g;},m=>{this.materials.add(m);return m;},this.materialLibrary,finish&&finish!=='original'?WEAPON_FINISHES[finish]:undefined);
      this.visuals[id]=visual;
      this.weapon.add(visual.root);
    }
    // Arsenal guns already equipped at start (primary/sidearm) get a model now so
    // preparation warms their shaders; others build on first equip.
    if(this.simulation.weaponId!=='knife'&&isArsenal(this.simulation.weaponId))this.buildArsenalVisual(this.simulation.weaponId);
    this.knife=createKnifeView(g=>{this.geometries.add(g);return g;},m=>{this.materials.add(m);return m;},this.materialLibrary,loadKnifeSkin());
    this.knife.root.visible=this.simulation.weaponId==='knife';this.weapon.add(this.knife.root);
    if(typeof window!=='undefined')window.addEventListener(KNIFE_SKIN_EVENT,this.onKnifeSkin);
  }
  /** 13.11: eXiL's FORM STUDY rifles load in the background. They replace the built-in Vandal and
   * Phantom only if they arrive before shader preparation (which waits up to FORM_STUDY_WAIT_MS for them),
   * so a slow download never swaps a model, or compiles a shader, in the middle of play. */
  // 13.11: the inspect key played eXiL's Inspect clip on a FORM STUDY rifle only.
  // 13.22: every gun has its own inspect (gunInspect.ts), started here and posed in render().
  private inspectRequested=false;private inspectStart:number|null=null;private inspectWeapon:string|null=null;
  inspect(){this.inspectRequested=true;this.invalidate();}
  private formStudyLoad:Promise<void>|null=null;private formStudyClosed=false;private readonly studyPose={position:new THREE.Vector3(),quaternion:new THREE.Quaternion()};
  private startFormStudyLoad(){
    if(typeof window==='undefined'||typeof document==='undefined'||typeof fetch!=='function')return;
    const finishes=loadWeaponFinishes(),original=(id:string)=>{const finish=finishes[id as FormStudyId];return !finish||finish==='original';};
    const ids=FORM_STUDY_IDS.filter(original),base=import.meta.env?.BASE_URL??'/';
    this.hdGuns=new HdGunLibrary(base,this.settings.textureQuality,this.renderer.capabilities.getMaxAnisotropy(),async data=>{
      const {GLTFLoader}=await import('three/examples/jsm/loaders/GLTFLoader.js');return new GLTFLoader().parseAsync(data,'');});
    // 13.12: the other guns' HD models; the sidearm, the Operator and an equipped arsenal gun load now.
    const hd=['sheriff','operator'].filter(original).concat(isArsenal(this.simulation.weaponId)?[this.simulation.weaponId]:[]);
    const study=ids.map(id=>loadFormStudy(id,base).then(template=>{if(template&&this.mounted&&!this.formStudyClosed)this.useFormStudy(id);}));
    this.formStudyLoad=Promise.all([...study,...hd.map(id=>this.loadHdGun(id))]).then(()=>{});
  }
  /** 13.12: HD models also arrive after preparation (an arsenal gun loads on its first equip); they swap in when ready. */
  private hdGuns:HdGunLibrary|null=null;
  private loadHdGun(id:string){return this.hdGuns?.load(id).then(template=>{if(template&&this.mounted)this.useHdGun(id);})??Promise.resolve();}
  /**
   * 13.0.12: a model that arrives in the middle of play is compiled and its maps uploaded in the background first,
   * then swapped in with drawing going on. Before, the swap invalidated the shader preparation and the game stopped
   * drawing (a frozen picture) until a settings change, after the first draw of a gun such as the Classic.
   */
  private readonly hdWarming=new Set<string>();
  private useHdGun(id:string){
    const visual=this.visuals[id as WeaponId];if(!visual||!this.hdGuns)return;
    // Before or during preparation, the swap is prepared with everything else.
    if(!this.preparationReady){this.swapHdGun(id,false);return;}
    if(this.hdWarming.has(id))return;this.hdWarming.add(id);
    void this.warmHdGun(id,visual).catch(error=>console.warn('HD gun warm-up failed',error))
      .then(()=>{this.hdWarming.delete(id);if(this.mounted)this.swapHdGun(id,true);});
  }
  private async warmHdGun(id:string,visual:WeaponVisual){
    const parts=this.hdGuns?.preview(id,visual);if(!parts?.length)return;
    const textures=await this.hdGuns!.loadedTextures();if(!this.mounted)return;
    const proxies=new THREE.Group();
    for(const {mesh,geometry,material} of parts){const proxy=new THREE.Mesh(geometry,material);
      proxy.castShadow=mesh.castShadow;proxy.receiveShadow=mesh.receiveShadow;proxies.add(proxy);}
    // Programs compile in parallel (KHR_parallel_shader_compile); poll like prepare() so a disposal cannot fault.
    const materials=this.renderer.compile(proxies,this.weaponCamera,this.weaponScene);
    const program=(m:THREE.Material)=>(this.renderer.properties.get(m) as {currentProgram?:{isReady():boolean;getUniforms():unknown}}).currentProgram;
    while(this.mounted&&[...materials].some(m=>!(program(m)?.isReady()??true)))await new Promise(resolve=>setTimeout(resolve,16));
    // One program and one map per frame: each first use and each large upload costs a few milliseconds.
    for(const m of materials){if(!this.mounted)return;const p=program(m);if(p)this.firstUse([p]);await nextFrame();}
    for(const texture of textures){if(!this.mounted)return;this.renderer.initTexture(texture);await nextFrame();}
  }
  private swapHdGun(id:string,warmed:boolean){
    const visual=this.visuals[id as WeaponId],prepared=this.preparationReady,old=visual&&this.hdGuns?.upgrade(id,visual);if(!old)return;
    for(const g of old)if(this.geometries.delete(g))g.dispose();
    if(this.simpleViewmodel.active)this.simpleViewmodel.apply([this.weaponScene],true);
    this.materialRevision++;if(warmed&&prepared)this.preparedRevision=this.materialRevision;this.invalidate();
  }
  private liteViewmodel=false;
  private useFormStudy(id:FormStudyId){
    const old=this.visuals[id];if(!old)return;
    const visual=createWeaponView(id,g=>{this.geometries.add(g);return g;},m=>{this.materials.add(m);return m;},this.materialLibrary);
    visual.root.visible=old.root.visible;this.weapon.remove(old.root);this.weapon.add(visual.root);this.visuals[id]=visual;
    visual.lite?.(this.liteViewmodel);
    old.dispose?.();old.root.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.isMesh&&this.geometries.delete(mesh.geometry))mesh.geometry.dispose();});
    visual.accent.emissiveIntensity=this.settings.premiumTheme?0.65:0.08;
    if(this.simpleViewmodel.active)this.simpleViewmodel.apply([this.weaponScene],true);
    this.materialRevision++;this.invalidate();
  }
  refreshKnifeSkin(){this.needsDraw=true;const skin=loadKnifeSkin();if(this.knife&&this.knife.skin!==skin)this.knife.setSkin(skin);}
  /** 13.10: start the knife inspection. Ignored unless the knife is out and ready
   * (not drawing or swinging) and no inspection is running. Cosmetic only. */
  inspectKnife(){const s=this.simulation;
    if(!this.knife||s.weaponId!=='knife'||s.weapon.equipUntil>s.time||this.meleeSwing&&s.time-this.meleeSwing.start<KNIFE_SWING_SECONDS[this.meleeSwing.kind])return false;
    if(knifeInspectPhase(this.knifeInspectStart,s.time)!==null)return false;
    this.knifeInspectStart=s.time;this.needsDraw=true;return true;}
  /** Start the viewmodel swing; wall contact throws a few sparks. An attack cancels the inspection. */
  addMelee(e:import('../types').MeleeEvent){this.needsDraw=true;this.knifeInspectStart=null;
    // Slashes in quick succession run the three-swing combo; a stab or a pause restarts it.
    this.meleeSwing=this.lastMelee={kind:e.kind,start:e.timestamp,combo:nextKnifeCombo(this.lastMelee,e.kind,e.timestamp)};
    if(e.hit==='wall'&&e.impact&&this.settings.effectsQuality!=='low'){for(let i=0;i<3;i++){const p=this.sparks[this.sparkIndex++%this.sparks.length];
      p.mesh.position.set(e.impact.x,e.impact.y,e.impact.z);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xffd7a4);
      p.mesh.geometry=this.debrisGeometries['metal-sparks'];
      p.mesh.scale.setScalar(.8);
      p.velocity.set((i-1)*.35,.5+i*.15,.3);
      p.until=this.simulation.time+.16;
      p.mesh.visible=true;}}
  }
  private buildShells(){
    const m=this.material(0xc9a24a,0.28,'brushed-metal'),hull=this.material(0x9c2f28,0.55);
    for(const kind of ['pistol','rifle','shotgun'] as const){const geometry=casingGeometry(kind);this.geometries.add(geometry);
      this.casings[kind]={geometry,material:kind==='shotgun'?[hull,m]:[m,m]};}
    for(let i=0;i<24;i++){const mesh=new THREE.Mesh(this.casings.rifle!.geometry,this.casings.rifle!.material);
      mesh.visible=false;this.scene.add(mesh);this.shells.push({mesh,body:null,until:0});}
    this.debrisGeometries={'wood-chips':new THREE.BoxGeometry(.012,.004,.024),'metal-sparks':new THREE.OctahedronGeometry(.009,0),'masonry-dust':new THREE.IcosahedronGeometry(.01,0),
      'glass-shards':new THREE.TetrahedronGeometry(.014,0)};
    for(const geometry of Object.values(this.debrisGeometries))this.geometries.add(geometry);
    const particleGeometry=this.debrisGeometries['metal-sparks'];
    this.geometries.add(particleGeometry);
    const particleMaterial=new THREE.MeshBasicMaterial({color:0xffd7a4});
    this.materials.add(particleMaterial);
    for(let i=0;i<32;i++){const pm=particleMaterial.clone();
      this.materials.add(pm);
      const mesh=new THREE.Mesh(particleGeometry,pm);
      mesh.visible=false;
      this.scene.add(mesh);
      this.sparks.push({mesh,velocity:new THREE.Vector3(),until:0});}
  }
  clearImpacts(){this.invalidate();
    this.tracerField.clear();this.impactField?.clear();this.heldMuzzles?.clear();
    this.viewRecoil.reset();
    this.shadowDirty=this.shadowForce=true;
    this.meleeSwing=null;
    this.lastMelee=null;
    this.knifeInspectStart=null;
    this.previousViewYaw=this.simulation.viewYaw;
    this.previousViewPitch=this.simulation.viewPitch;
    this.adsBlend=0;
    this.gunSlide=0;
    for(const p of [...this.sparks,...this.shells])p.mesh.visible=false;
    this.casingPhysics?.clear();this.droppedGuns?.clear();
    for(const p of this.surfaceImpacts)p.visible=false;
    this.decalsDirty=true;
    for(const entry of this.impacts){entry.shot=null;
    entry.mesh.visible=false;}}
  private tacticalSurface(obstacle:Obstacle){
    const {family,tint,glass}=tacticalSurfaceStyle(obstacle,this.simulation.practiceMap);
    const pattern=obstacle.material||glass||obstacle.ramp||obstacle.kind==='cover'?{}:arenaPattern(this.simulation.practiceMap,false,this.patterns);
    const material=this.materialLibrary.material(family,{tint,...pattern,...(glass?{transparent:true,opacity:.32,depthWrite:false}:{})});
    this.materials.add(material);
    return material;
  }
  private buildTactical(){
    const style=arenaPalette(this.simulation.practiceMap);
    const trim=this.material(style.trim,.68,'painted-metal'),floor=this.material(style.floor,.96,style.floorFamily,arenaPattern(this.simulation.practiceMap,true,this.patterns)),
      light=new THREE.MeshBasicMaterial({color:style.accent});
    this.materials.add(light);
    const b=this.simulation.level?.bounds??[-24,-24,48,48];this.floorSlab(b[2],b[3],b[0]+b[2]/2,b[1]+b[3]/2,floor);
    for(const obstacle of this.simulation.obstacles){
      // 13.12: shaped kit props (drums, tanks, pipes, urns) are drawn by the course kit.
      if(!obstacle.ramp){if(!kitShapesObstacle(obstacle))this.obstacleBox(obstacle,this.tacticalSurface(obstacle));continue;}
      const material=this.tacticalSurface(obstacle),geometry=tacticalRampGeometry(obstacle);
      writeWorldScaleUV(geometry,VISUAL_MATERIALS[material.userData.visualMaterialId as VisualMaterialId].metersPerTile);
      const mesh=new THREE.Mesh(geometry,material);
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData.staticRange=true;
      this.geometries.add(geometry);
      this.scene.add(mesh);
    }
    const course=this.simulation.level?.landmark?this.simulation.level:null;
    if(course){
      this.addSign(course.title,course.spawn.x,0.03,course.spawn.z-1.3,3,true);
      for(const sector of course.angles)this.addSign(sector.label,sector.position.x,sector.position.y+.025,sector.position.z+.9,1.8,true);
      if(course.transfer)for(const [label,p] of [['전이문 입구',course.transfer.entry],['전이문 출구',course.transfer.exit]] as const){
        this.box(2,.025,2,p.x,.013,p.z,trim);this.addSign(label,p.x,.033,p.z,1.85,true);
        for(const dx of [-1,1])this.box(.08,.035,2,p.x+dx,.019,p.z,light);
      }
    }else for(const x of [-17,-7,7,17])for(const z of [-17,-3,12,19])this.box(1.5,.015,.06,x,.015,z,light);
    if(!course&&this.simulation.level&&this.simulation.practiceMap!=='complex'){const l=this.simulation.level;
      this.addSign(l.title,l.spawn.x+2,.025,l.spawn.z,3,true);
      for(let i=0;i<l.angles.length;i++){const a=l.angles[i];
      this.addSign(a.label,l.route[i*3+2].x,3,-.38,3);
      const x=l.route[i*3+2].x;
      this.addSign(`${i+1} →`,x,.025,5,1.5,true);
      this.box(2.9,.08,.08,x,4.8,-.5,light);
      this.box(.06,4.6,.09,x-1.5,2.3,-.5,trim);
      this.box(.06,4.6,.09,x+1.5,2.3,-.5,trim);
      for(let z=-4;z>l.angles[i].position.z;z-=5)this.box(2,.04,.15,x,5.2,z,light);}}else if(!course&&this.simulation.practiceMap!=='complex')this.addSign('코너 피킹 · 발소리 훈련장',-7,.025,16,4,true);
    if(this.simulation.practiceMap==='complex'){for(const zone of PEEK_ZONES){this.addSign(`${zone.id} / ${zone.name}`,zone.center.x-6,4.1,Math.sign(zone.center.z)*7.93,3.6,false,zone.center.z>0);
      this.addSign(`${zone.id} →`,zone.center.x-6,.045,zone.entry.z,2,true);}
      this.scene.fog=new THREE.Fog(arenaLight('complex').horizon,65,160);}
    this.sun.shadow.camera.left=-30;this.sun.shadow.camera.right=30;this.sun.shadow.camera.top=36;this.sun.shadow.camera.bottom=-30;this.sun.shadow.camera.updateProjectionMatrix();
    const centerX=b[0]+b[2]/2,centerZ=b[1]+b[3]/2,span=Math.max(b[2],b[3])*.64;
    this.sun.position.set(centerX-35,65,centerZ+38);this.sun.target.position.set(centerX,0,centerZ);
    this.sun.shadow.camera.left=-span;
    this.sun.shadow.camera.right=span;
    this.sun.shadow.camera.top=span;
    this.sun.shadow.camera.bottom=-span;
    this.sun.shadow.camera.far=220;
    this.sun.shadow.camera.updateProjectionMatrix();
  }
  /** 12.63 painted sky with the sun where the shadows say it is (ArenaAtmosphere.ts). */
  private paintedSky(){
    // 13.51: High and Ultra paint the sky at twice the resolution; Low and Medium keep the smaller one.
    const width=this.settings.graphicsPreset==='high'||this.settings.graphicsPreset==='ultra'?2048:1024;
    if(this.skyTexture&&this.skyWidth===width)return this.skyTexture;
    if(this.skyTexture){this.textures.delete(this.skyTexture);this.skyTexture.dispose();}
    this.skyWidth=width;
    const map=this.simulation.practiceMap,light=arenaLight(map);
    const toSun=this.sun.position.clone().sub(this.sun.target.position);
    const sky=this.skyTexture=arenaSky(light.zenith,light.horizon,{sun:toSun,sunColor:light.sun,clouds:SKY_CLOUDS[map]??DEFAULT_CLOUDS,seed:skySeed(map),width});
    this.windowGlass.uniforms.valopracGlassSky.value=sky;
    this.textures.add(sky);return sky;
  }
  /** Light-space fit of the sun's shadow camera to everything that casts or receives shadows (ShadowFit.ts). */
  shadowTexelMetres=0;
  private fitSunShadow(){
    const skip=new Set(this.captureDynamic??[]),statics=this.scene.children.filter(child=>!skip.has(child)&&(child as THREE.Mesh).isMesh);
    const coverage=shadowCoverage(this.simulation.level?.bounds??null,this.simulation.obstacles,statics);
    if(coverage.isEmpty())return;
    this.sun.updateMatrixWorld();this.sun.target.updateMatrixWorld();
    const fit=fitDirectionalShadow(this.sun.getWorldPosition(new THREE.Vector3()),this.sun.target.getWorldPosition(new THREE.Vector3()),coverage);
    this.shadowTexelMetres=applyShadowFit(this.sun.shadow.camera,fit,this.sun.shadow.mapSize.x||2048);
  }
  private buildPolish(){
    if(this.simulation.practiceMap==='range')this.buildRangePolish();
    this.buildObstacleFinishes();
    this.buildArchitecturalLayers();
    if(this.simulation.practiceMap!=='range'){this.architecture=tacticalArchitecture(this.simulation.practiceMap,this.simulation.obstacles,g=>{this.geometries.add(g);
      return g;},m=>{this.materials.add(m);
      return m;},t=>{this.textures.add(t);
      return t;},this.materialLibrary,this.patterns,this.windowGlass.material);
      this.scene.add(this.architecture);}
  }
  private buildRangePolish(){
    const style=arenaPalette('range');
    const concrete=this.material(style.wall,.92,style.wallFamily),paint=this.material(style.trim,.7,'painted-metal'),rubber=this.material(0x6c8a8e,.97,'rubber',arenaPattern('range',true,
      this.patterns)),edge=this.material(style.coverPanel,.65,'aluminum');
    this.surfaceMaterials.push(concrete,rubber);concrete.userData.surface='concrete';rubber.userData.surface='rubber';
    this.box(23.8,0.012,9.4,0,-0.004,5,rubber);this.box(24,0.26,0.4,0,0.13,9.7,paint);
    for(const x of [-11.85,11.85]){this.box(0.12,1.15,39,x,0.58,-10,concrete);
      this.box(0.13,0.045,39,x,1.2,-10,edge);
      for(let z=7;z>-30;z-=4){this.box(0.16,2.6,0.11,x,2.75,z,paint);
      this.box(0.05,0.08,1.8,x+(x<0?0.03:-0.03),2.3,z-1,edge);}}
    const glow=new THREE.MeshStandardMaterial({color:0xc4d7cc,emissive:0x81958b,emissiveIntensity:0.12,roughness:0.8});this.materials.add(glow);
    for(const x of [-10.9,10.9])this.box(0.04,0.022,34,x,0.025,-12,glow);
    for(let z=3;z>-29;z-=6){this.box(24,0.15,0.17,0,5.3,z,paint);this.box(24,0.018,0.08,0,5.2,z,glow);}
    for(let x=-9;x<=9;x+=4.5){this.box(3.8,0.07,0.04,x,4.55,-29.83,glow);this.box(0.07,4.1,0.1,x-2.12,2.35,-29.84,paint);}
    for(let i=0;i<4;i++){const x=-8.1+i*5.4;this.box(0.045,0.009,6,x,0.027,5,edge);this.addSign(`사선 0${i+1}`,x+1.8,0.033,7,1.3,true);}
    this.addSign('발로프랙 · 전술 훈련 시설',0,5.4,-29.8,5.2);
  }
  private buildObstacleFinishes(){
    const geometry=obstacleFinishes(this.simulation.obstacles,this.simulation.practiceMap);
    if(!geometry)return;
    const family='painted-metal';
    writeWorldScaleUV(geometry,VISUAL_MATERIALS[family].metersPerTile);
    const material=this.materialLibrary.material(family,{tint:0xffffff,vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='flush obstacle cladding';
    mesh.receiveShadow=true;
    this.geometries.add(geometry);
    this.materials.add(material);
    this.scene.add(mesh);
  }
  private archMaterials=new Map<string,THREE.MeshStandardMaterial>();
  private archMaterial(key:string,color:number,roughness:number){let m=this.archMaterials.get(key);
    if(!m){const family:VisualMaterialId=/metal|trim|frame/.test(key)?'painted-metal':/base|concrete/.test(key)?'raw-concrete':/warm/.test(key)?'wood':'painted-concrete';
    m=this.materialLibrary.material(family,{tint:color,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    this.materials.add(m);
    m.polygonOffset=true;
    m.polygonOffsetFactor=-1;
    m.polygonOffsetUnits=-1;
    this.archMaterials.set(key,m);}
    return m;}
  private buildArchitecturalLayers(){
    const style=arenaPalette(this.simulation.practiceMap);
    this.materials.add(this.windowGlass.material);
    const frame=this.archMaterial('metal',style.trim,.63),glass=this.windowGlass.material,warm=this.archMaterial('warm',style.accent,.88);
    if(this.simulation.practiceMap==='range'){
      // High clerestory openings and paired ribs compose an original training
      // campus. All new forms are above combat height or outside the play area.
      for(const x of [-11.98,11.98])for(let z=3;z>-29;z-=6){{const pane=this.box(.025,1.08,3.6,x,3.4,z,glass);writeWindowUV(pane.geometry,x,3.4,z);}
        this.box(.04,.055,3.75,x,2.84,z,frame);
        this.box(.04,.055,3.75,x,3.96,z,frame);
        for(const k of [-1,0,1])this.box(.05,1.12,.045,x,3.4,z+k,frame);}
      for(let z=3;z>-29;z-=6){this.box(23.9,.06,.42,0,5.43,z,warm);this.box(23.9,.08,.08,0,5.31,z-.24,frame);}
      this.addSign('VALOPRAC  /  전술 훈련 시설',0,4.6,-29.8,8);
    }else{
      const level=this.simulation.level;
      if(level&&!level.landmark&&this.simulation.practiceMap!=='complex'){for(let i=0;i<level.angles.length;i++){
        const x=level.route[i*3+2].x;
        // Threshold construction remains within the pre-existing doorway wall.
        this.box(3.1,.17,.65,x,5.63,0,frame);this.box(2.55,.07,.72,x,5.5,0,warm);
        this.addSign(`훈련 구역 0${i+1}`,x,4.1,.365,2.2);
        // Raised platforms retain their exact top surfaces; riser stripes sit on
        // the solids, with no floating railings that would imply false collision.
        const a=level.angles[i];if(a.position.y>0)this.addSign('상단 수비각',x,a.position.y+.02,a.position.z+2,1.8,true);
      }}
      const bounds=level?.bounds??[-24,-24,48,48];const x=bounds[0]+bounds[2]/2;
      this.addSign('VALOPRAC  /  전술 훈련 단지',x,5,bounds[1]+1.05,8);
    }
  }
  /** 12.39: every static shadow caster merged into one position-only mesh per
   * face side, drawn only in the shadow pass (about 25 draws become 1-2). */
  private shadowProxies:THREE.Mesh[]=[];private shadowProxyAllowed=true;private shadowProxyBuilt=false;
  private buildShadowProxy(){
    if(this.shadowProxyBuilt||!this.shadowProxyAllowed)return;this.shadowProxyBuilt=true;
    this.scene.updateMatrixWorld(true);const groups=new Map<string,{side:THREE.Side;shadowSide:THREE.Side|null;parts:THREE.BufferGeometry[]}>(),sources:THREE.Mesh[]=[];
    this.scene.traverse(object=>{
      if(!(object instanceof THREE.Mesh)||object instanceof THREE.InstancedMesh||object instanceof THREE.SkinnedMesh||(object as {isBatchedMesh?:boolean}).isBatchedMesh||!object.castShadow||object.morphTargetInfluences)return;
      const materials=(Array.isArray(object.material)?object.material:[object.material]) as THREE.Material[],first=materials[0],position=object.geometry.getAttribute('position');
      if(!first||!position||materials.some(m=>m.transparent||m.alphaTest>0||(m as THREE.MeshStandardMaterial).alphaMap||(m as THREE.MeshStandardMaterial).displacementMap||m.side!==first.side||m.shadowSide!==first.shadowSide||m.clippingPlanes?.length))return;
      const positions=new Float32Array(position.count*3);for(let i=0;i<position.count;i++){positions[i*3]=position.getX(i);positions[i*3+1]=position.getY(i);positions[i*3+2]=position.getZ(i);}
      const part=new THREE.BufferGeometry();part.setAttribute('position',new THREE.BufferAttribute(positions,3));
      const index=object.geometry.index;part.setIndex(index?Array.from(index.array as ArrayLike<number>):Array.from({length:position.count},(_,i)=>i));part.applyMatrix4(object.matrixWorld);
      const key=`${first.side}|${first.shadowSide}`,group=groups.get(key)??{side:first.side,shadowSide:first.shadowSide,parts:[]};group.parts.push(part);groups.set(key,group);sources.push(object);
    });
    if(!sources.length)return;
    for(const {side,shadowSide,parts} of groups.values()){
      const merged=mergeGeometries(parts,false);for(const part of parts)part.dispose();if(!merged)continue;merged.computeBoundingSphere();this.geometries.add(merged);
      const material=new THREE.MeshBasicMaterial({side,colorWrite:false,depthWrite:false});material.shadowSide=shadowSide;this.materials.add(material);
      const proxy=new THREE.Mesh(merged,material);proxy.name='static shadow casters';proxy.castShadow=true;proxy.receiveShadow=false;proxy.layers.set(SHADOW_PROXY_LAYER);proxy.matrixAutoUpdate=false;
      this.scene.add(proxy);this.shadowProxies.push(proxy);
    }
    for(const source of sources)source.castShadow=false;
    this.useShadowProxyLayer();
  }
  private shadowLayerReady=false;
  /**
   * Three builds the colour render list before the shadow pass, so the proxy layer is visible to the camera
   * only while the shadow map renders. 13.58: the sculpted bodies' shadow copies use it too.
   */
  private useShadowProxyLayer(){
    if(this.shadowLayerReady)return;this.shadowLayerReady=true;
    const shadowMap=this.renderer.shadowMap,render=shadowMap.render.bind(shadowMap);
    shadowMap.render=(lights,scene,camera)=>{const mask=camera.layers.mask;camera.layers.enable(SHADOW_PROXY_LAYER);try{render(lights,scene,camera);}finally{camera.layers.mask=mask;}};
  }
  private batchStaticArchitecture(){
    this.scene.updateMatrixWorld(true);const groups=new Map<string,{material:THREE.Material;list:THREE.Mesh[];palette:boolean}>();
    for(const child of this.scene.children){if(!(child instanceof THREE.Mesh)||!child.userData.staticRange||Array.isArray(child.material))continue;
      const signature=colorBatchSignature(child.material),key=signature??child.material.uuid;
      const group=groups.get(key)??{material:child.material,list:[] as THREE.Mesh[],palette:signature!==null};
      group.list.push(child);
      groups.set(key,group);}
    for(const {material,list,palette} of groups.values()){if(list.length<2)continue;
      const merged=mergeStaticArchitecture(list,'world',palette);
      if(!merged)continue;
      let surface=material;
      if(palette){const family=material.userData.visualMaterialId as VisualMaterialId|undefined;
      const source=material as THREE.MeshStandardMaterial;
      const tinted=family?this.materialLibrary.material(family,{tint:0xffffff,vertexColors:true,roughness:source.roughness,metalness:source.metalness,normalStrength:source.normalScale.x,
        surfacePattern:source.userData.surfacePattern,metersPerTile:source.userData.surfaceMetersPerTile,polygonOffset:source.polygonOffset,polygonOffsetFactor:source.polygonOffsetFactor,
          polygonOffsetUnits:source.polygonOffsetUnits}):material.clone() as THREE.MeshStandardMaterial;
      tinted.color.setHex(0xffffff);
      tinted.vertexColors=true;
      surface=tinted;
      this.materials.add(surface);}
      this.geometries.add(merged);
      merged.computeBoundingSphere();
      const mesh=new THREE.Mesh(merged,surface);
      mesh.name='batched structural palette';
      mesh.castShadow=true;
      mesh.receiveShadow=true;
      this.scene.add(mesh);
      for(const item of list){this.scene.remove(item);
      this.geometries.delete(item.geometry);
      item.geometry.dispose();}}
  }
  applySettings(settings:Settings){
    this.invalidate();this.shadowDirty=this.shadowForce=true;
    settings={...settings,...automaticGraphicsPatch(settings,this.capabilities.recommendLow,this.capabilities.kind)};
    const shaderKey=[settings.graphicsPreset,settings.shadowQuality,settings.textureQuality,settings.postProcessing,settings.ambientOcclusion,settings.antialias,settings.effectsQuality,
      settings.renderScale].join(':');
    if(shaderKey!==this.shaderKey){this.shaderKey=shaderKey;this.materialRevision++;}
    this.settings={...settings};
    // VWE 8.3: sun against sky, set before the reflection capture and the sky-light bake read them.
    const balance=unrealLookFor(settings.graphicsPreset);this.sun.intensity=this.baseSunIntensity*balance.sunScale;
    if(this.hemiLight)this.hemiLight.intensity=this.baseSkyIntensity*balance.skyScale;
    if(this.fillLight)this.fillLight.intensity=this.baseFillIntensity*balance.fillScale;
    this.materialLibrary.setDetail(settings.graphicsPreset!=='minimum');this.materialLibrary.setQuality(settings.textureQuality);
    this.hdGuns?.setQuality(settings.textureQuality);this.ensureEnvironment(settings.graphicsPreset);
    this.syncPixelRatio();
    const shadows=settings.shadowQuality!=='off';this.renderer.shadowMap.enabled=shadows;this.sun.castShadow=shadows;
    // Built only once shadows are on: the low preset keeps no extra geometry.
    if(shadows)this.buildShadowProxy();
    for(const batch of [...this.targetBatches,...this.defenderWeapons.values()])batch.castShadow=shadows;
    // 12.52: Ultra shadows 4096² (static map, redrawn only when the scene changes).
    const resolution={off:256,low:512,medium:1024,high:2048,ultra:4096}[settings.shadowQuality];
    if(this.sun.shadow.mapSize.x!==resolution){this.sun.shadow.map?.dispose();this.sun.shadow.map=null;this.sun.shadow.mapSize.set(resolution,resolution);}
    // 12.51 / VWE 7.1: UE Filmic tone curve on Low to Ultra; Neutral on Minimum.
    const look=unrealLookFor(settings.graphicsPreset);
    this.applyContactShadows(look.contactShadows&&shadows,resolution);
    this.renderer.toneMapping=look.filmic?THREE.CustomToneMapping:THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure=this.baseExposure*look.exposure;
    const key=[settings.postProcessing,settings.ambientOcclusion,settings.antialias,settings.effectsQuality,look.vignette].join(':');
    if(key!==this.settingsKey){this.settingsKey=key;this.disposeComposer();
      // A composer is only built for real full-screen effects, or when MSAA was
      // requested after the context was created without it.
      const nativeMSAA=!!this.renderer.getContext().getContextAttributes()?.antialias;
      if(settings.postProcessing||settings.ambientOcclusion||(settings.antialias&&!nativeMSAA)){
        const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:settings.antialias?4:0});
        this.composer=new EffectComposer(this.renderer,target);this.composer.addPass(new RenderPass(this.scene,this.camera));
        // Optional ambient occlusion: GTAO renders one normal/depth pass and
        // blends half-resolution occlusion over the full-resolution image.
        // (SSAO re-rendered the beauty image as well and replaced it with its
        // own half-resolution copy.)
        if(settings.ambientOcclusion){const ao=this.ao=new GTAOPass(this.scene,this.camera,1,1);
          // VWE 8.4: Ultra effects reach further (0.9 m) with more samples and blend in fully.
          const deep=settings.effectsQuality==='ultra';
          ao.updateGtaoMaterial({radius:deep?.9:.6,distanceExponent:1.5,thickness:1,scale:1,samples:deep?12:8});
          ao.updatePdMaterial({lumaPhi:10,depthPhi:2,normalPhi:3,radius:4,rings:2,samples:8});
          ao.blendIntensity=deep?1:.85;
          // 13.51: the scenery outside the map takes no part: at its distance the pass only finds depth noise.
          const occlude=ao.render.bind(ao);
          ao.render=(...args:Parameters<GTAOPass['render']>)=>{
            // 13.53: nor do the effects: the pass would draw their quads with its own material, at the middle of the map.
            const left=[this.backdrop,this.impactField?.mesh,this.tracerField.mesh].filter(mesh=>mesh?.visible);
            for(const mesh of left)mesh!.visible=false;
            try{occlude(...args);}finally{for(const mesh of left)mesh!.visible=true;}};
          const fullSize=ao.setSize.bind(ao);
          ao.setSize=(width:number,height:number)=>fullSize(Math.max(1,Math.ceil(width/2)),Math.max(1,Math.ceil(height/2)));
          this.composer.addPass(ao);}
        if(settings.postProcessing){this.bloom=new UnrealBloomPass(new THREE.Vector2(1,1),0.12,0.3,1.4);this.composer.addPass(this.bloom);}
        const weaponPass=new RenderPass(this.weaponScene,this.weaponCamera);weaponPass.clear=false;weaponPass.clearDepth=true;this.composer.addPass(weaponPass);
        const output=this.output=new OutputPass();if(look.vignette>0)addUnrealVignette(output,look.vignette);this.composer.addPass(output);
      }
    }
    this.surfaceImpacts.forEach((mesh,i)=>{if(i>={low:12,medium:24,high:48,ultra:96}[settings.effectsQuality])mesh.visible=false;});this.decalsDirty=true;
    for(const id of this.builtWeapons)this.visuals[id].accent.emissiveIntensity=settings.premiumTheme?0.65:0.08;
    // Minimum: flat lit materials and no floor contact discs/rings.
    const minimum=settings.graphicsPreset==='minimum';
    this.scene.background=minimum?this.flatSky:this.paintedSky();if(this.backdrop)this.backdrop.visible=!minimum;
    if(minimum){this.gpuResolution=this.intervalResolution=false;this.gpuResolutionKey='minimum';
      this.dynamicResolution.configure({floor:DYNAMIC_RESOLUTION.floor,budgetMs:1000/(settings.frameLimit>0?Math.min(settings.frameLimit,60):60)});}
    else this.configureGpuResolution(settings);
    // 12.52: sky occlusion on static surfaces (targets, bots and effects excluded).
    this.applySkyLight(look.skyOcclusion&&!!this.captureDynamic,shadows);
    // VWE 8: Low also draws the held weapon and arms with Minimum's diffuse-only materials and
    // fill light. Their physically based shading (three lights, clearcoat, a reflection probe)
    // over a fifth of the screen cost about a third of Low's frame on the software renderer.
    const flatViewmodel=minimum||settings.graphicsPreset==='low';
    this.simpleMaterials.apply([this.scene],minimum);this.simpleViewmodel.apply([this.weaponScene],flatViewmodel);this.minimumFill.visible=flatViewmodel;
    // VWE 9.2: with them, the FORM STUDY rifles switch to their lighter model (a third of the triangles).
    this.liteViewmodel=flatViewmodel;for(const id of this.builtWeapons)this.visuals[id].lite?.(flatViewmodel);
    if(this.groundContacts){this.groundContacts.rings.visible=!minimum;this.groundContacts.shadows.visible=!minimum;}
    this.resize();
  }
  /** Baked sky light on static surfaces (targets, bots and effects excluded).
   *  VWE 7.2: without a shadow map (Low) floors also take the baked soft sun shadow,
   *  and the weak fill light is folded into the sky light (one directional light
   *  fewer per pixel pays for the baked lookup). */
  private applySkyLight(on:boolean,shadows:boolean){
    if(on&&!this.skyOcclusion){try{this.skyOcclusion=this.createSkyOcclusion();this.skyOcclusion.vertexFetch=this.renderer.capabilities.maxVertexTextures>0;}catch{this.skyOcclusion=null;}}
    const occlusion=this.skyOcclusion,fold=on&&!shadows&&!!occlusion;
    occlusion?.apply([this.scene],on,new Set(this.captureDynamic??[]),!shadows);
    if(occlusion)occlusion.uniforms.valopracSunShare.value=fold?1:occlusion.sunShare;
    const fill=this.fillLight,hemi=this.hemiLight;if(!fill||!hemi)return;
    fill.visible=!fold;hemi.color.copy(this.hemiSky);
    if(fold)hemi.color.add(fill.color.clone().multiplyScalar(fill.intensity*FILL_FOLD/Math.max(.01,hemi.intensity)));
  }
  private disposeComposer(){if(this.composer){
    // Three r180 GTAOPass.dispose leaves its AO and blend materials and the
    // depth texture it created; release them when changing settings.
    this.ao?.gtaoMaterial.dispose();this.ao?.blendMaterial.dispose();this.ao?.depthTexture?.dispose();
    for(const pass of this.composer.passes)pass.dispose();this.composer.dispose();
  }this.composer=null;this.ao=null;this.bloom=null;this.output=null;}
  private buildImpacts(){
    const geo=new THREE.SphereGeometry(0.022,6,4);this.geometries.add(geo);const mat=new THREE.MeshBasicMaterial({color:0xc0ff98});this.materials.add(mat);
    const {geometry:decal,look}=bulletHoleGeometry(96);this.holeLook=look;
    this.geometries.add(decal);
    for(let i=0;i<96;i++){const material=new THREE.MeshBasicMaterial({color:0x303530,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
      this.materials.add(material);
      const mesh=new THREE.Mesh(decal,material);
      mesh.visible=false;
      this.surfaceImpacts.push(mesh);}
    const surfaceMaterial=bulletHoleMaterial({color:0xffffff,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    this.materials.add(surfaceMaterial);
    this.decalBatch=new THREE.InstancedMesh(decal,surfaceMaterial,96);
    this.decalBatch.name='pooled surface decals';
    this.decalBatch.frustumCulled=false;
    this.decalBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.decalBatch.setColorAt(0,new THREE.Color(0xffffff));
    this.decalBatch.count=0;
    this.scene.add(this.decalBatch);
    for(let i=0;i<160;i++){const mesh=new THREE.Mesh(geo,mat);mesh.visible=false;this.scene.add(mesh);this.impacts.push({mesh,shot:null});}
    this.scene.add(this.tracerField.mesh);
    this.impactField=new ImpactField();this.scene.add(this.impactField.mesh);
  }
  private updateSurfaceDecals(){
    const batch=this.decalBatch;if(!batch||!this.decalsDirty)return;let count=0;
    for(const mesh of this.surfaceImpacts)if(mesh.visible){mesh.updateMatrix();
      const hole=mesh.userData.hole as {kind:number;seed:number}|undefined;this.holeLook?.setXY(count,hole?.kind??0,hole?.seed??0);
      batch.setMatrixAt(count,mesh.matrix);batch.setColorAt(count,(mesh.material as THREE.MeshBasicMaterial).color);count++;}
    batch.count=count;batch.instanceMatrix.needsUpdate=true;if(this.holeLook)this.holeLook.needsUpdate=true;if(batch.instanceColor)batch.instanceColor.needsUpdate=true;this.decalsDirty=false;
  }
  private placeSurfaceImpact(material:SurfaceId,p:Vec3,n:Vec3,exit:boolean,thickness=0,lift=.004,debris=3){
    const definition=SURFACES[material],profile=SURFACE_PARTICLE_PROFILES[definition.particleProfile],budget={low:12,medium:24,high:48,ultra:96}[this.settings.effectsQuality],
      mesh=this.surfaceImpacts[this.surfaceImpactIndex++%budget];
    mesh.position.set(p.x+n.x*lift,p.y+n.y*lift,p.z+n.z*lift);this.effectNormal.set(n.x,n.y,n.z);mesh.quaternion.setFromUnitVectors(this.effectForward,this.effectNormal);
    (mesh.material as THREE.MeshBasicMaterial).color.setHex(profile.decalColor);mesh.scale.setScalar(exit?1.5:1);mesh.visible=true;this.decalsDirty=true;
    const seed=this.burstSeed=((this.burstSeed??0)+1)%997;mesh.userData.hole={kind:HOLE_KIND[definition.particleProfile],seed:seed*.618%1};
    if(this.settings.effectsQuality!=='low'){
      if(this.impactField)surfaceBurst(this.impactField,definition.particleProfile,p,n,seed,this.simulation.time,this.burstDetail*(debris<3?.4:1));
      const count=Math.min(profile.count,exit?debris+1:debris);
      for(let i=0;i<count;i++){const particle=this.sparks[this.sparkIndex++%this.sparks.length];
        particle.mesh.geometry=this.debrisGeometries[definition.particleProfile];
        particle.mesh.position.copy(mesh.position);
        (particle.mesh.material as THREE.MeshBasicMaterial).color.setHex(profile.color);
        particle.mesh.scale.setScalar(exit?1.15:1);
        particle.mesh.rotation.set(i*.7,thickness*.5,i*1.1);
        particle.velocity.set(n.x*(.4+i*.16)+(i-1)*.12,n.y*.7+.3+i*.12,n.z*(.4+i*.16)).multiplyScalar(profile.speed);
        particle.until=this.simulation.time+profile.lifetime;
        particle.mesh.visible=true;}
    }
  }
  /** Share of the dust and sparks each effects quality draws. */
  private get burstDetail(){return {low:0,medium:.5,high:1,ultra:1.3}[this.settings.effectsQuality];}
  private penetrationEffects(segments:readonly PenetrationSegment[],debris=3){
    for(const segment of segments){
      if(segment.entrySurface!==false)this.placeSurfaceImpact(segment.material,segment.entry,segment.entryNormal,false,segment.thickness,.004,debris);
      if(segment.penetrated&&segment.exitSurface!==false)this.placeSurfaceImpact(segment.material,segment.exit,segment.exitNormal,true,segment.thickness,.004,debris);
    }
  }
  /** 13.25: every pellet of a shotgun shot leaves its own mark and tracer; until then only the best pellet was drawn,
   * so a shotgun looked like it fired one bullet. An air burst flies as one round and splits where it detonates. */
  private addPellets(pellets:readonly PelletTrace[],muzzle:Vec3){
    let burst=false;
    for(const p of pellets){
      this.penetrationEffects(p.segments,1);
      const floor=p.hit==='wall'&&p.stop==='floor'?floorImpactSurfaceAt(this.simulation.practiceMap,p.to,this.simulation.rules):null;
      if(floor)this.placeSurfaceImpact(floor,p.to,this.effectUp,false,0,.008,1);
      else if(p.hit==='wall'&&!p.segments.length)this.placeSpark(p.to);
      this.tracerField.fire(burst?p.from:muzzle,p.to,this.simulation.time,'player');
      if(!p.burst)continue;
      burst=true;
      if(this.settings.effectsQuality!=='low')for(let i=0;i<8;i++){const a=i*Math.PI/4,q=this.sparks[this.sparkIndex++%this.sparks.length];
        q.mesh.geometry=this.debrisGeometries['metal-sparks'];q.mesh.position.set(p.to.x,p.to.y,p.to.z);q.mesh.scale.setScalar(1.6);
        (q.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xffc46b);
        q.velocity.set(Math.cos(a)*2.2,Math.sin(a)*2.2+.5,Math.sin(a*3)*1.2);q.until=this.simulation.time+.16;q.mesh.visible=true;}
    }
  }
  private placeSpark(at:Vec3,shot:ShotEvent|null=null){const entry=this.impacts[this.impactIndex++%this.impacts.length];
    entry.shot=shot;entry.mesh.position.set(at.x,at.y,at.z+.015);entry.mesh.visible=true;}
  addDefenderShot(shot:{bot?:number;origin:Vec3;impact:Vec3;segments?:PenetrationSegment[]}){
    this.penetrationEffects(shot.segments??[]);
    const floor=floorImpactSurfaceAt(this.simulation.practiceMap,shot.impact,this.simulation.rules);
    if(floor)this.placeSurfaceImpact(floor,shot.impact,this.effectUp,false,0,.008);
    // 13.53: the round leaves the gun you see, with a flash there; until now its tracer left the bot's head.
    const gun=muzzleOf(this.heldMuzzles,shot,this.simulation.time);
    if(gun&&this.impactField&&this.settings.effectsQuality!=='low')
      muzzleBurst(this.impactField,gun.at,gun.weapon==='rifleB',this.burstSeed=(this.burstSeed+1)%997,this.simulation.time);
    this.tracerField.fire(gun?.at??shot.origin,shot.impact,this.simulation.time,'enemy');
    this.invalidate();
  }
  addShot(shot:ShotEvent){
    if(shot.lifeGeneration!==undefined&&shot.lifeGeneration!==this.simulation.lifeGeneration)return;
    const pellets=this.simulation.pelletsOf?.(shot)??[],single=!pellets.length;
    if(single)this.penetrationEffects(shot.penetrationSegments??[]);
    const floor=single?floorImpactSurface(this.simulation.practiceMap,shot,this.simulation.rules):null;
    if(floor)this.placeSurfaceImpact(floor,shot.impact,this.effectUp,false,0,.008);
    this.gunSlide=1;this.viewRecoil.shot(shot.weapon,shot.shotIndex,shot.magazineShot);
    if(shot.weapon!=='sheriff'&&this.settings.effectsQuality!=='low'){
      const shell=this.shells[this.shellIndex++%this.shells.length];
      shell.mesh.position.set(0.16,-0.12,-0.2).applyMatrix4(this.camera.matrixWorld);
      this.casingVelocity.set(1.5,1.8,-0.3).applyQuaternion(this.camera.quaternion);
      const kind=casingKind(shot.weapon),casing=this.casings?.[kind],[length,radius]=CASING_SIZE[kind];
      // It leaves lying along the barrel, as the round did.
      shell.mesh.quaternion.setFromAxisAngle(CASING_AXIS,-Math.PI/2).premultiply(this.camera.quaternion);
      this.casingPhysics.throw(this.simulation.obstacles,shell,this.casingVelocity,length,radius);
      if(casing){shell.mesh.geometry=casing.geometry;shell.mesh.material=casing.material;}
      shell.until=this.simulation.time+SHELL_LIFE;
      shell.mesh.visible=true;
    }
    if(shot.hit!=='wall'&&shot.hit!=='miss'&&this.impactField&&this.settings.effectsQuality!=='low'){
      const back=this.effectNormal.set(shot.position.x-shot.impact.x,shot.position.y+this.simulation.movement.eyeHeight-shot.impact.y,
        shot.position.z-shot.impact.z).normalize();
      bodyBurst(this.impactField,shot.impact,back,shot.hit==='head',this.burstSeed=(this.burstSeed+1)%997,this.simulation.time,this.burstDetail);}
    if(!floor&&shot.hit!=='miss'&&(shot.hit!=='wall'||!shot.penetrationSegments?.length)&&this.settings.effectsQuality!=='low'){const count=this.settings.effectsQuality==='ultra'?6:this.settings.effectsQuality==='high'?4:2;
      for(let i=0;i<count;i++){const p=this.sparks[this.sparkIndex++%this.sparks.length];
      p.mesh.position.set(shot.impact.x,shot.impact.y,shot.impact.z+0.02);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xffd7a4);
      p.mesh.geometry=this.debrisGeometries['metal-sparks'];
      p.mesh.scale.setScalar(1);
      p.velocity.set(((shot.magazineShot+i*7)%9-4)*0.24,0.4+i*0.12,0.5+(i%3)*0.2);
      p.until=this.simulation.time+0.18;
      p.mesh.visible=true;}}
    if(single&&shot.hit==='wall'&&!shot.penetrationSegments?.length&&!floor)this.placeSpark(shot.impact,shot);
    // Tracer from the viewmodel muzzle's screen position (projected into the world).
    const muzzle=this.visuals?.[shot.weapon as keyof typeof this.visuals]?.muzzle;
    if(muzzle){this.camera.updateMatrixWorld();
      this.weaponCamera.updateMatrixWorld();
      this.weapon.updateMatrixWorld(true);
      muzzleTracerOrigin(muzzle,this.weaponCamera,this.camera,undefined,this.tracerOrigin);}
    else this.tracerOrigin.set(shot.position.x,shot.position.y+this.simulation.movement.eyeHeight-.12,shot.position.z);
    if(single)this.tracerField.fire(this.tracerOrigin,shot.impact,this.simulation.time,'player');else this.addPellets(pellets,this.tracerOrigin);
  }
  /** Recompute the capped drawing-buffer ratio for the current size and scale. */
  private syncPixelRatio(){
    const dynamic=this.resolutionFactor;
    const ratio=renderPixelRatio(window.devicePixelRatio,this.settings.renderScale*dynamic,this.host.clientWidth,this.host.clientHeight);
    if(Math.abs(this.renderer.getPixelRatio()-ratio)>1e-6)this.renderer.setPixelRatio(ratio);
  }
  resize(){
    if(!this.mounted)return;
    this.syncPixelRatio();
    const width=this.host.clientWidth,height=this.host.clientHeight,ratio=this.renderer.getPixelRatio();
    if(!width||!height)return;
    const sizeChanged=width!==this.viewport.width||height!==this.viewport.height;
    const ratioChanged=ratio!==this.viewport.ratio;
    if(sizeChanged)this.renderer.setSize(width,height);
    // 12.58: a stretched fixed aspect renders at that aspect across the whole stage.
    const aspect=cameraAspect(width,height,this.settings);
    if(sizeChanged||aspect!==this.camera.aspect){
      this.camera.aspect=aspect;
      this.weaponCamera.aspect=aspect;
      this.weaponCamera.fov=viewmodelVerticalFov(fovAspect(aspect,this.settings));
      this.weaponCamera.updateProjectionMatrix();
    }
    if(this.composer&&(sizeChanged||ratioChanged||this.composer!==this.viewport.composer)){
      if(ratioChanged||this.composer!==this.viewport.composer)this.composer.setPixelRatio(ratio);
      this.composer.setSize(width,height);
    }
    setVignetteAspect(this.output,width,height);
    this.updateFov();
    this.viewport={width,height,ratio,composer:this.composer};
  }
  private updateFov(){this.camera.fov=cameraVerticalFov(this.settings.fov,1,fovAspect(this.camera.aspect,this.settings));this.camera.updateProjectionMatrix();}
  private readonly viewmodelMotion=new ViewmodelMotion();
  private readonly deathBody=new THREE.Matrix4();private readonly deathUpper=new THREE.Matrix4();
  private updateCharacters(alpha:number){
    const s=this.simulation;
    for(let i=0;i<s.targets.length;i++){
      const t=s.targets[i],dx=(t.previous.x+(t.position.x-t.previous.x)*alpha)-t.position.x,dz=(t.previous.z+(t.position.z-t.previous.z)*alpha)-t.position.z;
      // 12.59 death: the bot crumples away from you (knees give, it topples and
      // folds at the waist), lies a moment, then sinks out. Purely visual: a
      // dead bot has no hitboxes. `death` runs 0→1 over DEATH_VISUAL_SECONDS.
      const dead=!t.active,age=s.time-t.deadAt,death=THREE.MathUtils.clamp(age/DEATH_VISUAL_SECONDS,0,1);
      const sculpted=this.bodies!==null&&this.settings.graphicsPreset!=='minimum',shown=t.enabled&&(t.active||death<1)&&i!==this.hiddenTarget;
      if(dead)deathFall(age,t.position.x+dx,t.position.y,t.position.z+dz,s.movement.position,t.scale,this.deathBody,this.deathUpper,!sculpted);
      for(let j=0;j<t.parts.length;j++){
        const p=t.parts[j],mesh=this.targetMeshes[i][j];
        mesh.visible=shown&&!sculpted;
        mesh.castShadow=this.settings.shadowQuality!=='off';
        mesh.matrix.copy(p.node.matrixWorld);
        mesh.matrix.elements[12]+=dx;mesh.matrix.elements[14]+=dz;
        // The sculpted body folds its own legs (crumpleBody) from the pose it died in.
        if(dead&&sculpted)this.bodyParts[i]?.[j]?.copy(mesh.matrix);
        if(dead)mesh.matrix.premultiply(p.zone==='leg'?this.deathBody:this.deathUpper);
        if(!(dead&&sculpted))this.bodyParts[i]?.[j]?.copy(mesh.matrix);
        mesh.matrix.scale(p.size);
        if(!mesh.visible)mesh.matrix.scale(this.size.setScalar(0));this.characterBatches!.setPartMatrix(i,j,mesh.matrix,mesh.visible);
      }
      this.renderedTargetPositions[i].set(t.position.x+dx,t.position.y,t.position.z+dz);
      if(this.bodies){
        if(dead&&sculpted&&this.bodyParts[i])crumpleBody(this.bodyParts[i],age,this.deathUpper,t.position.y,t.scale,false);
        const detail=sculpted?this.settings.graphicsPreset:'minimum',distance=this.camera.position.distanceTo(this.renderedTargetPositions[i]);
        this.bodies.update(i,this.bodyParts[i],{ground:t.position.y,scale:t.scale,air:t.legAir??0,limp:dead?1:0,fade:dead?bodyFade(age):0},shown&&sculpted,distance,detail,
          this.settings.shadowQuality!=='off');
      }
    }
    if(this.settings.graphicsPreset!=='minimum')this.groundContacts.update(s.targets,alpha,this.camera);
    this.updateDefenderWeapons(alpha);
    const moved=this.characterBatches?.commit()??false;this.characterBatches?.setShadow(this.settings.shadowQuality!=='off');
    if(moved||this.defenderWeaponsMoved){this.shadowDirty=true;this.defenderWeaponsMoved=false;}
  }
  private readonly easedReload=new ReloadEase();
  render(alpha:number,elapsed:number,preview:boolean,_ads:boolean){
    const profiler=this.profiler,prepareStart=profiler?.now()??0;
    if(this.entryMarker)this.entryMarker.visible=!this.simulation.targets[0].enabled;
    this.renderer.info.reset();const s=this.simulation,m=s.movement;
    if(this.consoleView&&s.rangeConsole)this.consoleView.update(s.rangeConsole.snapshot(s.settings,s.time));
    if(preview){if(s.practiceMap==='complex'){
      const zone=zoneForScenario(this.settings.peekScenario)??PEEK_ZONES[0],sign=Math.sign(zone.center.z);
      // Preview the selected real bay, including rear-facing zones. The old
      // fixed camera pointed into a gallery wall for half of the complex.
      this.camera.position.set(zone.entry.x+2,3.1,sign*10.4);this.camera.lookAt(zone.center.x+2,1.5+zone.vertical*.45,zone.center.z);
    }else if(s.level?.entryYaw!==undefined){
      this.camera.position.set(s.level.spawn.x,2.6,s.level.spawn.z);this.camera.rotation.set(-.035,s.level.entryYaw,0,'YXZ');
    }else if(s.level){this.camera.position.set(s.level.spawn.x,3.8,8);
      const focus=s.level.angles[1]?.position??s.level.route[Math.min(3,s.level.route.length-1)]??s.level.spawn;
      this.camera.lookAt(focus.x,focus.y+1.5,focus.z);}else if(s.practiceMap==='tactical'){this.camera.position.set(-7,3.8,18);
      this.camera.lookAt(-7,1.05,0);}else{this.camera.position.set(3.6,2.3,6.5);
      this.camera.lookAt(0,1.05,-16);}
    this.weapon.visible=false;}
    else{
      this.camera.position.lerpVectors(m.previous,m.position,alpha);this.camera.position.y+=m.previousEyeHeight+(m.eyeHeight-m.previousEyeHeight)*alpha;
      // Mouse rotation is applied directly at render cadence; no extra look smoothing.
      this.camera.rotation.set(s.viewPitch,s.viewYaw,0,'YXZ');
      const swayX=THREE.MathUtils.clamp((s.viewYaw-this.previousViewYaw)*2,-0.04,0.04),swayY=THREE.MathUtils.clamp((s.viewPitch-this.previousViewPitch)*2,-0.04,0.04);
      this.adsBlend=s.previousAdsAmount+(s.adsAmount-s.previousAdsAmount)*alpha;
      this.gunSlide*=Math.exp(-(s.weaponId==='sheriff'?13:22)*elapsed);
      // 13.11: the reload runs over its real length (a shotgun topping up one shell is shorter than reloadTime).
      const w=s.weapon,length=w.reloadingUntil===null?0:w.reloadingUntil-w.reloadStarted,
        rf=this.easedReload.update(s.weaponId,reloadFrame(s.weaponId,s.time-w.reloadStarted,length,reloadRounds(length,w.profile.reloadPerRound)),length>0,elapsed),
        equip=THREE.MathUtils.clamp((w.equipUntil-s.time)/w.profile.equipTime,0,1);
      // 12.59: bob and sway come from ViewmodelMotion (springs, distance-timed steps, landing dip);
      // the base pose keeps only aim, kick, equip and reload.
      poseViewmodel(s.weaponId,this.adsBlend,this.gunSlide,equip,rf.cant,s.time,0,0,0,this.weapon);
      this.weapon.position.x+=rf.x;this.weapon.position.y+=rf.y;this.weapon.position.z+=rf.z;
      this.weapon.rotation.x+=rf.pitch;this.weapon.rotation.z+=rf.roll;
      const motion=this.viewmodelMotion.update({dt:elapsed,yaw:s.viewYaw,pitch:s.viewPitch,velocity:m.velocity,grounded:m.grounded,crouch:m.crouch,ads:this.adsBlend});
      this.weapon.position.x+=motion.x;
      this.weapon.position.y+=motion.y;
      this.weapon.position.z+=motion.z;
      this.weapon.rotation.x+=motion.pitch;
      this.weapon.rotation.y+=motion.yaw;
      this.weapon.rotation.z+=motion.roll;
      if(this.viewmodelMotion.settling)this.invalidate();
      void swayX;
      void swayY;
      if(s.weaponId!=='knife'){const r=this.viewRecoil.update(elapsed,w.recoil,this.adsBlend);
        this.weapon.position.x+=r.x;
        this.weapon.position.y+=r.y;
        this.weapon.position.z+=r.z;
        this.weapon.rotation.x+=r.pitch;
        this.weapon.rotation.y+=r.yaw;
        this.weapon.rotation.z+=r.roll;
        if(this.viewRecoil.settling)this.invalidate();}
      if(s.weaponId!=='knife'&&!this.visuals[s.weaponId])this.buildArsenalVisual(s.weaponId);
      for(const id of this.builtWeapons){const v=this.visuals[id];
        v.root.visible=id===s.weaponId;
        if(id!==s.weaponId)continue;
        // 13.11: eXiL's Equip clip raises a FORM STUDY rifle at its authored speed (the draw motion of poseViewmodel is off for it).
        const study=formStudyTemplate(id),equipClip=study?.clips.get('Equip');
        // Firing, aiming, reloading or drawing cuts an inspect short, as in the shooters it comes from.
        const busy=equip>0||w.reloadingUntil!==null||this.adsBlend>.05||s.time-s.lastShotAt<.05;
        // 13.22: a press during a running inspect is ignored (it plays to its end).
        const running=this.inspectWeapon===id?gunInspectPhase(id,this.inspectStart,s.time):null;
        if(this.inspectRequested){this.inspectRequested=false;if(!busy&&running===null){this.inspectStart=s.time;this.inspectWeapon=id;}}
        const inspectPhase=busy||this.inspectWeapon!==id?null:gunInspectPhase(id,this.inspectStart,s.time);
        if(inspectPhase===null)this.inspectStart=null;
        const ins=inspectPhase===null?GUN_INSPECT_REST:gunInspectFrame(id,inspectPhase);
        if(equipClip&&equip>0){sampleFormStudyClip(equipClip,(1-equip)*w.profile.equipTime,this.studyPose);v.root.position.copy(this.studyPose.position);v.root.quaternion.copy(this.studyPose.quaternion);}
        else if(study){v.root.position.set(0,0,0);v.root.quaternion.identity();}
        // The inspect brings the whole viewmodel in a little and turns the gun alone; the hands follow it
        // and the shoulders stay at the screen edge.
        if(inspectPhase!==null){const [x,y,z,pitch,yaw,roll]=ins.view;this.weapon.position.x+=x;this.weapon.position.y+=y;this.weapon.position.z+=z;
          this.weapon.rotation.x+=pitch;this.weapon.rotation.y+=yaw;this.weapon.rotation.z+=roll;v.inspect?.(ins);this.invalidate();}
        else v.inspect?.(null);
        // 13.06: the magazine drops from where its model seats it; a fixed
        // -0.06 pulled arsenal magazines out of their wells (Stinger 24 mm)
        // and pistol baseplates 6 cm below the grip.
        poseMagazine(v.magazine,rf.magazine+ins.magazine,rf.magazineTilt+ins.magazineTilt,rf.magazineZ,magazineLip(v.magazine));v.magazine.visible=rf.magazineShown;
        v.cylinder.position.x=-Math.min(1,rf.cylinder+ins.cylinder)*0.09;
        v.cylinder.rotation.z=-w.magazineShot*Math.PI/3+rf.spin+ins.spin;
        v.hammer.rotation.x=-this.gunSlide*0.45;
        // 13.11: the original rifles carry real low iron sights, shown at the hip too.
        v.sights.visible=id==='operator'||id==='rifleA'||id==='rifleB'||this.adsBlend>.1;
        const draw=drawPose(drawStyle(id),1-equip);
        v.animateBolt?.(Math.max(s.weapon.boltProgress,draw.action*.5,ins.bolt));
        v.animateAction?.(Math.max(draw.action,cycleAction(id,s.time-w.lastShot),ins.action));
        v.animateTrigger?.(triggerPress(s.time-w.lastShot,w.profile.fireRate,w.profile.fireMode==='auto'));
        if(id==='sheriff')v.cylinder.rotation.z-=draw.action*Math.PI*2;
        // 13.11: flash phases, smoke and heat glow run on the time since the shot (any frame rate);
        // the first frame after a shot always shows the flash, and a cold suppressor flashes brighter.
        const effect=v.muzzleEffect;
        if(effect){const heat=this.muzzleHeat.update(id,s.time,w.lastShot,w.magazineShot,MUZZLE_HEAT_WEIGHT[effect.spec.caliber]),age=s.time-w.lastShot,
          firstFrame=this.flashDrawn.get(id)!==w.lastShot&&age<.25;this.flashDrawn.set(id,w.lastShot);
          effect.update({age,firstFrame,ads:this.adsBlend,time:s.time,heat:heat.heat,coldShot:heat.restBefore>1.5,seed:(w.magazineShot*.618034)%1,
            enabled:this.settings.effectsQuality!=='low'});
          if(v.muzzle.visible)this.invalidate();}
        else v.muzzle.visible=s.time-w.lastShot<0.027&&this.settings.effectsQuality!=='low';
        v.animate?.(s.time,m.speed,rf.support+ins.support,this.gunSlide,this.adsBlend);}
      if(this.knife){const knife=s.weaponId==='knife';
        this.knife.root.visible=knife;
        if(knife){const swing=this.meleeSwing,phase=swing?(s.time-swing.start)/KNIFE_SWING_SECONDS[swing.kind]:2;
        if(phase>=1)this.meleeSwing=null;
        const attack=swing&&phase<1&&phase>=0?{kind:swing.kind,phase,combo:swing.combo}:null;
        // 13.10: the inspection runs on simulation time (pausing freezes it); a draw or a swing ends it.
        const inspect=attack||equip>0?null:knifeInspectPhase(this.knifeInspectStart,s.time);
        if(inspect===null)this.knifeInspectStart=null;
        this.knife.animate(s.time,m.speed,attack,equip,inspect??undefined);}else this.knifeInspectStart=null;}
      this.weapon.visible=!(s.weaponId==='operator'&&s.weapon.scopeAmount>.75||isArsenal(s.weaponId)&&(isScopedArsenal(s.weaponId)||hasCombatOptic(s.weaponId))&&this.adsBlend>.75);this.previousViewYaw=s.viewYaw;
        this.previousViewPitch=s.viewPitch;
    }
    const inspection=this.inspectionCamera;
    if(inspection){this.camera.position.set(inspection.position.x,inspection.position.y,inspection.position.z);
      this.camera.lookAt(inspection.target.x,inspection.target.y,inspection.target.z);
      this.weapon.visible=false;}
    if(this.architecture)updateTacticalArchitecture(this.architecture,this.camera.position,this.benchArtDetailOff?'minimum':this.settings.graphicsPreset);
    const zoom=preview?1:s.weaponId==='operator'?s.scopeZoom:1+(s.weapon.profile.adsZoom-1)*this.adsBlend;
    const vf=cameraVerticalFov(inspection?.fov??this.settings.fov,inspection?1:zoom,inspection?this.camera.aspect:fovAspect(this.camera.aspect,this.settings));
    if(Math.abs(this.camera.fov-vf)>0.001){this.camera.fov=vf;
      this.camera.updateProjectionMatrix();}
    this.updateCharacters(alpha);
    if(this.tracerField.update(s.time,this.viewport.width||1920,this.viewport.height||1080))this.invalidate();
    if(this.impactField?.update(s.time,this.viewport.width||1920,this.viewport.height||1080))this.invalidate();
    for(const shell of this.shells)if(shell.mesh.visible&&s.time>=shell.until){shell.mesh.visible=false;this.casingPhysics.remove(shell);}
    if(s.running)this.casingPhysics.update(Math.min(elapsed,.05));
    for(const p of this.sparks){if(!p.mesh.visible)continue;
      if(s.time>=p.until){p.mesh.visible=false;
      continue;}
      const dt=s.running?Math.min(elapsed,0.05):0;
      p.velocity.y-=5*dt;
      p.mesh.position.addScaledVector(p.velocity,dt);}
    this.updateSurfaceDecals();
    const intervals=this.settings.graphicsPreset==='minimum'||this.intervalResolution;
    // resize(), not just syncPixelRatio(): a composer (Low with antialias) must follow the new ratio too.
    if(intervals&&s.running&&!preview&&this.dynamicResolution.sample(elapsed*1000))this.resize();
    if(this.simpleMaterials.active||this.simpleViewmodel.active){this.simpleMaterials.sync();this.simpleViewmodel.sync();
      this.simpleRecheck+=Math.max(0,elapsed);
      if(this.simpleRecheck>=1){this.simpleRecheck=0;
      if(this.simpleMaterials.active)this.simpleMaterials.apply([this.scene],true);this.simpleViewmodel.apply([this.weaponScene],true);}}
    // Moving characters refresh the shadow map at most SHADOW_REFRESH_HZ; a
    // settings or scene change refreshes it at once.
    this.shadowAge+=Math.max(0,elapsed);
    const interval=1/SHADOW_REFRESH_HZ;
    if(this.shadowDirty&&(this.shadowForce||this.shadowAge>=interval-1e-4)){
      this.shadowDirty=this.shadowForce=false;this.shadowAge=Number.isFinite(this.shadowAge)?Math.max(0,Math.min(interval,this.shadowAge-interval)):0;
      this.renderer.shadowMap.needsUpdate=true;
    }
    this.needsDraw=false;
    const submitStart=profiler?.now()??0;
    if(profiler)profiler.add('prepare',submitStart-prepareStart);
    const gpuTimer=this.frameGpuTimer(!!profiler||this.gpuResolution);gpuTimer?.begin();
    if(this.ao&&this.veiled){this.camera.updateMatrixWorld();this.ao.enabled=!this.veiled(this.camera);}
    if(this.composer)this.composer.render();else this.renderer.render(this.scene,this.camera);
    if(!preview&&!this.composer&&!inspection){this.renderer.autoClear=false;this.renderer.clearDepth();this.renderer.render(this.weaponScene,this.weaponCamera);this.renderer.autoClear=true;}
    if(gpuTimer){gpuTimer.end();this.gpuFrameRunning=s.running&&!preview;gpuTimer.poll(this.onGpuTime);}
    if(profiler)profiler.add('submit',profiler.now()-submitStart);
    if(s.running&&!preview)this.refresh.sample(elapsed*1000);
    if(!preview&&this.recordFrames)s.renderedTargets.capture(s.targets,this.targetMatrices,performance.now(),this.renderedTargetPositions,{tick:s.ticks,alpha});
    if(this.canvasWarmHidden){this.canvas.style.visibility=this.canvasVisibility;this.canvasWarmHidden=false;}
  }
  get calls(){return this.renderer.info.render.calls;}
  /** VWE 1: the frame profiler that times this renderer's frames (null when no overlay is shown). */
  profiler:FrameProfiler|null=null;
  /** VWE 1 phase 2: Low to Ultra scale their resolution by measured GPU time (see GpuResolution.ts). */
  private gpuResolution=false;private gpuResolutionKey='';
  /** VWE 7.6: Low without timer queries scales by frame interval instead (see LOW_INTERVAL_FLOOR). */
  private intervalResolution=false;private timerQuerySupport:boolean|undefined;
  private timerQueries(){return this.timerQuerySupport??=!!this.gl?.getExtension('EXT_disjoint_timer_query_webgl2');}
  private gpuTimer:GpuTimer|null=null;private gpuFrameRunning=false;
  private readonly refresh=new RefreshEstimate();
  /** The renderer's GPU timer, created on first use; null when nothing needs GPU time. */
  private frameGpuTimer(needed:boolean){
    if(!needed){if(this.gpuTimer){this.gpuTimer.dispose();this.gpuTimer=null;}return null;}
    const gl=this.gl;if(!gl)return null;
    if(!this.gpuTimer){this.gpuTimer=new GpuTimer(gl);}
    if(this.profiler)this.profiler.gpuSupported=this.gpuTimer.supported;
    return this.gpuTimer.supported?this.gpuTimer:null;
  }
  private readonly onGpuTime=(ms:number)=>{
    this.profiler?.recordGpu(ms);
    if(!this.gpuResolution||!this.gpuFrameRunning)return;
    this.dynamicResolution.setBudget(gpuBudgetMs(this.refresh.ms,this.settings.frameLimit));
    if(this.dynamicResolution.sample(ms))this.resize();
  };
  private configureGpuResolution(settings:Settings){
    const floor=settings.dynamicResolution?GPU_RESOLUTION_FLOORS[settings.graphicsPreset]:undefined;
    const interval=floor!==undefined&&settings.graphicsPreset==='low'&&!this.timerQueries();
    const key=floor===undefined?'':interval?`low:interval:${settings.frameLimit}`:`${settings.graphicsPreset}`;
    this.gpuResolution=floor!==undefined&&!interval;this.intervalResolution=interval;
    if(key===this.gpuResolutionKey)return;this.gpuResolutionKey=key;
    this.dynamicResolution.reset();this.refresh.reset();
    if(interval)this.dynamicResolution.configure({floor:LOW_INTERVAL_FLOOR,budgetMs:1000/(settings.frameLimit>0?Math.min(settings.frameLimit,60):60)});
    else if(floor!==undefined)this.dynamicResolution.configure({floor,budgetMs:gpuBudgetMs(this.refresh.ms,settings.frameLimit)});
    this.resize();
  }
  /** Current dynamic resolution factor (1 when no preset scales). */
  get resolutionFactor(){return this.settings.graphicsPreset==='minimum'||this.gpuResolution||this.intervalResolution?this.dynamicResolution.factor:1;}
  /** Draw statistics of the last frame for the engine overlay. */
  frameStats(skipped=0):FrameStats{const size=this.renderer.getDrawingBufferSize(this.statSize);
    return {calls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles,width:size.x,height:size.y,pixelRatio:this.renderer.getPixelRatio(),
      skipped,resolution:this.resolutionFactor};}
  /** The WebGL2 context, for GPU timer queries. */
  get gl():WebGL2RenderingContext|null{const gl=this.renderer.getContext();
    return typeof WebGL2RenderingContext!=='undefined'&&gl instanceof WebGL2RenderingContext?gl:null;}
  private readonly statSize=new THREE.Vector2();
  dispose(){this.gpuTimer?.dispose();this.gpuTimer=null;
    if(typeof window!=='undefined')window.removeEventListener(ENEMY_HIGHLIGHT_CHANGED,this.onEnemyHighlight);
    if(typeof window!=='undefined')window.removeEventListener(KNIFE_SKIN_EVENT,this.onKnifeSkin);
    this.knife?.dispose();
    this.knife=null;
    this.simpleMaterials.apply([this.scene],false);this.simpleViewmodel.apply([this.weaponScene],false);
    this.simpleMaterials.dispose();this.simpleViewmodel.dispose();
    this.mounted=false;
    this.unsubscribeLocale?.();
    this.localizedSigns.length=0;this.consoleView?.dispose();this.consoleView=null;
    this.observer.disconnect();
    this.disposeComposer();
    this.tracerField.dispose();this.impactField?.dispose();
    this.skyOcclusion?.dispose();
    this.skyOcclusion=null;
    this.captureTarget?.dispose();
    this.captureTarget=null;
    this.environmentTarget?.dispose();
    this.groundContacts.dispose();
    this.characterBatches?.dispose();
    this.characterBatches=null;
    this.bodyBuild++;this.bodies?.dispose();this.bodies=null;
    this.decalBatch?.dispose();
    this.decalBatch=null;
    for(const batch of this.defenderWeapons.values())batch.dispose();
    this.sun.shadow.map?.dispose();
    for(const g of this.geometries)g.dispose();
    for(const m of this.materials)if(!m.userData.surfaceMaterialManaged)m.dispose();
    this.materialLibrary.dispose();this.hdGuns?.dispose();
    for(const t of this.textures)t.dispose();
    const skeletons=new Set<THREE.Skeleton>();
    this.weaponScene.traverse(node=>{if(node instanceof THREE.SkinnedMesh)skeletons.add(node.skeleton);});
    for(const skeleton of skeletons)skeleton.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.scene.clear();
    this.weaponScene.clear();
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
    this.archMaterials.clear();
    this.targetMeshes.length=this.targetMatrices.length=this.renderedTargetPositions.length=0;
    this.targetBatches.length=this.surfaceImpacts.length=this.impacts.length=this.sparks.length=this.shells.length=this.surfaceMaterials.length=0;this.casingPhysics.clear();this.droppedGuns.clear();
    this.defenderWeapons.clear();}
}

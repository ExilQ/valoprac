import {DamageFeed,splitVitals,type DamageEvent} from './combat/vitals';
import {loadInspectKey,resolveInspectKey} from '../config/inspectKey';
import {loadAimKey,resolveAimKey} from '../config/aimKey';
import {loadUseKey,resolveUseKey} from '../config/useKey';
import {incomingCue} from './audio/incoming';
import {floorImpactSurface,floorImpactSurfaceAt} from './collision/floorImpact';
import {CombatCapture,type CombatAssessmentContext} from '../aim/CombatCapture';
import { InputLatencyProbe } from '../benchmarks/InputLatencyProbe';
import { RenderCadence } from './rendering/RenderCadence';
import {FrameProfiler,type EngineProfile} from './profiling/FrameProfiler';
import {FramePacer} from './rendering/FramePacer';
import {visibleBetween} from './tactical/levels';
import { Simulation } from './simulation/Simulation';
import {activeVersusLink,matchAllows} from '../versus/active';
import {bindVersus,type VersusBridge} from '../versus/bridge';
import {keepMatch} from '../versus/replay/store';
import type {VersusLink} from '../versus/link';
import { FixedClock } from './simulation/FixedClock';
import { RangeRenderer } from './rendering/RangeRenderer';
import { BrowserInput } from './input/Input';
import { TrainingAudio } from './audio/Audio';
import {spaceForMap} from './audio/soundBank';
import {standing} from '../ranking/challenge';
import type {SimulationRulesId} from './simulation/rules';
import {ReplayRecorder} from './replay/recording';
import type {ReplayRecording} from './replay/types';
import {MovementReview} from './rendering/MovementReview';
import {HoldMarks} from './rendering/HoldMarks';
import {ListenMarks} from './rendering/ListenMarks';
import {SiteMarks} from './rendering/SiteMarks';
import {SmokeMarks} from './rendering/SmokeMarks';
import type {ListenSound} from '../training/listen/listenTypes';
import {buildMovementGhost,sampleMovementGhost,type MovementGhost} from '../training/movementTools/GhostFromReplay';
import type {SimulationOptions} from '../training/platform/SessionOptions';
import type {MovementAction,MovementActionResult,MovementPracticeSnapshot} from '../training/movementTools/types';
import type {ExerciseReport} from '../training/exercises/types';
import {nextAttemptSeed} from './freshSeed';
import type { Mode, Settings, WeaponId, GunId, SessionData, SessionSummary } from './types';
import {isPrimary,isSidearm,weaponForSlot} from '../config/weapons';
import {hasCombatOptic} from '../config/gunplay';
import {RANGE_CONSOLE_VERSION} from '../training/range/RangeConsole';
export interface Telemetry {duel?:import('../training/duel/duel').DuelLive;
  /** 13.23 hold practice. */hold?:import('../training/hold/holdTypes').HoldLive;
  /** 13.45 clutch and 13.46 site rounds. */squad?:import('../training/squad/SquadRounds').SquadLive;
  /** 13.47: smoke and flash. */smoke?:import('../training/smoke/smokeTypes').SmokeLive;/** 13.46: the beacon. */site?:import('../training/site/siteTypes').SiteLive;
  /** 13.38 hearing drill. */listen?:import('../training/listen/listenTypes').ListenLive;
  /** 13.14 free-range console: current values, flick run and last result. */
  rangeConsole?:import('../training/range/RangeConsole').RangeConsoleSnapshot;
  /** 13.42 adaptive bot. */adaptive?:import('../training/adaptive/adaptive').AdaptiveLive;
  /** 13.10 real-time 1:1 state. */
  versus?:import('../versus/opponent').VersusLive;
  /** VWE 1: engine timing, present only while the engine overlay is on. */
  engine?:EngineProfile;
  ghostStatus?:'idle'|'preparing'|'ready'|'failed';
  ghostError?:string;
  exercise?:ExerciseReport;
  /** Score and next step of a weapon task. */
  weaponTask?:import('../training/weaponTasks/WeaponTaskRun').WeaponTaskLive;
  movementPractice?:MovementPracticeSnapshot;
  replayStatus?:'recording'|'complete'|'unavailable'|'preview';
  replayIssue?:string;
  graphicsPreparation?:RangeRenderer['preparationStatus'];
  graphicsReady?:boolean;
  scopeZoom?:number;
  scopeLevel?:number;
  scopeAmount?:number;
  operatorState?:string;
  peeking?:import('./tactical/DefenderAI').PeekReport;
  health?:number;
  lastDamage?:number;
  weapon:WeaponId;
  reserve:number;
  ads:boolean;
  summary:SessionSummary|null;
  time:number;
  ammo:number;
  reloading:number|null;
  score:number;
  shots:number;
  speed:number;
  accurate:boolean;
  release:number|null;
  ready:number|null;
  thresholdDelta:number|null;
  early:boolean;
  hit:string;
  hitAge:number;
  fps:number;
  p95:number;
  calls:number;
  debt:number;
  spread:number;
  recoil:number;
  grounded:boolean}
export const INITIAL_TELEMETRY:Telemetry={graphicsReady:false,weapon:'rifleA',reserve:50,ads:false,summary:null,time:0,ammo:25,reloading:null,score:0,shots:0,speed:0,accurate:true,release:null,
  ready:0,thresholdDelta:null,early:false,hit:'miss',hitAge:100,fps:0,p95:0,calls:0,debt:0,spread:0,recoil:0,grounded:true};
/** A still frame is refreshed this often even if nothing reported a change. */
export const STILL_REFRESH_MS=5000;
/** HUD telemetry while paused: values only change through explicit actions. */
export const STILL_HUD_MS=500;
/** How often a still view checks for changes (no rendering unless something changed). */
export const STILL_POLL_MS=50;
/** 13.48: a run of today's challenge keeps to the day's ruleset and settings, and is played standing. */
export interface RuntimeChallenge {rules:SimulationRulesId;settings:Partial<Settings>}
export class Runtime {
  graphicsReady=false;private preparationEpoch=0;
  private aimCapture:CombatCapture|null=null;
  private replayRecorder:ReplayRecorder|null=null;private replayState:'recording'|'complete'|'unavailable'|'preview'='preview';private replayIssue:string|undefined;private finishNotified=false;
  private lastExerciseCue=0;private completedReplay:ReplayRecording|null=null;
  /** Hold practice: where to wait, and after a round where the crosshair waited. */
  private holdMarks:HoldMarks|null=null;
  /** Hearing drill: the player's shots, and after each answer who made the sound. */
  private listenMarks:ListenMarks|null=null;
  /** Site rounds: the beacon and the edge of the site. */
  private siteMarks:SiteMarks|null=null;
  /** Smoke and flash: both of them. */
  private smokeMarks:SmokeMarks|null=null;
  private movementReview:MovementReview|null=null;private movementVisual:MovementPracticeSnapshot|null=null;
  private movementGhost:MovementGhost|null=null;
  private ghostState:'idle'|'preparing'|'ready'|'failed'='idle';
  private ghostError:string|undefined;
  private ghostAbort:AbortController|null=null;
  private ghostStartTime=0;
  private ghostCandidate:{recording:ReplayRecording;startTick:number;endTick:number}|null=null;private ghostCandidateId=-1;
  readonly latency=new InputLatencyProbe();
  /** VWE 1: per-frame engine timing for the overlay; off unless the player turns it on. */
  readonly profiler=new FrameProfiler();
  /** VWE 1 phase 2: GPU fence pacing; rebuilt when the renderer's context changes. */
  private pacer:FramePacer|null=null;
  private pacerFor:WebGL2RenderingContext|null=null;
  private framePacer(){const gl=this.renderer.gl;
    if(gl!==this.pacerFor){this.pacer?.dispose();this.pacer=gl?new FramePacer(gl):null;this.pacerFor=gl;}
    return this.pacer;}
  /** Weapon that number key 1 returns to: the last primary the player held. */
  private primary:GunId='rifleA';private sidearm:GunId='classic';
  /** B key: the training stage opens its buy menu (pointer lock is already released). */
  onShop:(()=>void)|null=null;
  /** 13.14: a setting changed by shooting the range console, for the app to save. */
  onRangeConsole:((patch:Partial<Settings>)=>void)|null=null;
  simulation:Simulation;renderer:RangeRenderer;input!:BrowserInput;audio=new TrainingAudio();clock=new FixedClock();
  /** 12.56 damage taken, for the HUD's damage effects. */
  readonly damage=new DamageFeed();
  /** 13.10 real-time 1:1: the match this session plays, if any. */
  private versusLink:VersusLink|null=null;private versusBridge:VersusBridge|null=null;
  private cadence=new RenderCadence();
  /** Last written crosshair gap: writing a custom property every frame forces style recalculation of the whole HUD subtree. */
  private movementGap=Number.NaN;
  private lastDraw=0;
  private frame=0;
  private previousTime=0;
  private hudAt=0;
  private frameTimes=new Float64Array(180);
  private sampleIndex=0;
  private sampleCount=0;
  private preview:boolean;
  private disposed=false;
  constructor(host:HTMLElement,mode:Mode,weapon:WeaponId,settings:Settings,preview:boolean,
    private onTelemetry:(t:Telemetry)=>void,private onLock:(locked:boolean)=>void,private onError:(message:string)=>void,private onFinish:(data:SessionData)=>void,
      private onWeapon:(id:WeaponId)=>void=()=>{},private assessment?:CombatAssessmentContext,options:SimulationOptions={},private readonly challenge:RuntimeChallenge|null=null){
    this.preview=preview;if(isPrimary(weapon))this.primary=weapon;if(isSidearm(weapon))this.sidearm=weapon;
    // 13.14: a live free-range session gets the shootable settings console on its boundary ledge.
    const consoleRange=!preview&&mode==='free'&&settings.practiceMap==='range'&&!options.exercise&&!options.scenario&&!options.weaponTask&&!options.rangeConsole;
    this.simulation=new Simulation(mode,weapon,settings,consoleRange?{...options,rangeConsole:RANGE_CONSOLE_VERSION}:options,challenge?.rules);
    this.versusLink=preview?null:activeVersusLink(this.simulation.practiceMap);
      this.renderer=new RangeRenderer(host,this.simulation,settings);
    this.audio.setOcclusionResolver((source,listener)=>!visibleBetween(this.simulation.obstacles,listener,source));
    // Sounds render in a worker while the briefing is open; the map picks the room.
    if(!preview){this.audio.prefetch(weapon,spaceForMap(this.simulation.practiceMap));this.audio.prefetchGun(this.sidearm);}this.audio.setSpace(spaceForMap(this.simulation.practiceMap));
    if(!preview){this.movementReview=new MovementReview();this.renderer.scene.add(this.movementReview.root);}
    if(!preview&&this.simulation.hold){this.holdMarks=new HoldMarks(this.simulation.practiceMap);this.renderer.scene.add(this.holdMarks.root);}
    if(!preview&&this.simulation.listen){this.listenMarks=new ListenMarks();this.renderer.scene.add(this.listenMarks.root);}
    if(!preview&&this.simulation.site){this.siteMarks=new SiteMarks(this.simulation.site.site);this.renderer.scene.add(this.siteMarks.root);}
    if(!preview&&this.simulation.smoke){this.smokeMarks=new SmokeMarks();this.renderer.scene.add(this.smokeMarks.root);this.renderer.veiled=this.smokeMarks.veiled;}
    this.bindSimulation();
    this.renderer.canvas.addEventListener('webglcontextlost',this.contextLost);
    this.renderer.canvas.addEventListener('mousemove',this.probeMouse,{passive:true});this.renderer.canvas.addEventListener('mousedown',this.probeClick,{passive:true});
    if(!preview)this.renderer.prebuildWeapons([this.primary,this.sidearm]);
    this.prepareGraphics();this.frame=requestAnimationFrame(this.animate);
  }
  /** Bind callbacks to a fresh authority while retaining renderer resources. */
  private bindSimulation(){
    // The renderer attaches displayed-target history before recording begins.
    // Preview navigation never creates a training recording.
    // 13.10: the other player is outside the input record, so a match has no input replay; the bridge records positions instead.
    if(this.versusLink){this.versusBridge=bindVersus(this.simulation,this.versusLink,{audio:this.audio,renderer:this.renderer,damage:this.damage,
      publish:()=>this.publishTelemetry(),finish:()=>this.finish()});}
    else if(!this.preview){try{this.replayRecorder=new ReplayRecorder(this.simulation);this.replayState='recording';}catch(error){this.recordingUnavailable(error);}}
    this.input=new BrowserInput(this.renderer.canvas,this.simulation,this.handleLock,this.onError,()=>{this.publishTelemetry();if(!this.preview)this.onShop?.();},slot=>{
      // The number keys answer the hearing drill instead of changing weapons.
      if(this.simulation.listen){if(this.simulation.answerListen(slot))this.audio.answerCue();this.publishTelemetry();return;}
      const id=weaponForSlot(slot,this.primary,this.sidearm);
      if(!id||this.disposed||this.preview||this.challenge||this.simulation.options.skillTest||!this.simulation.allowsWeapon(id)||id===this.simulation.weaponId||
        this.versusLink&&!matchAllows(id))return;
      this.switchWeapon(id);this.onWeapon(id);},action=>{this.performMovementAction(action);});
    if(this.challenge)this.input.adjust=standing;
    this.input.onInspect=()=>this.renderer.inspect();
    this.input.inspectKey=()=>resolveInspectKey(loadInspectKey(),this.simulation.settings);
    this.input.aimKey=()=>resolveAimKey(loadAimKey(),this.simulation.settings);
    this.input.useKey=()=>this.simulation.site?resolveUseKey(loadUseKey(),this.simulation.settings):null;
    if(!this.preview)this.input.onKnifeInspect=()=>{if(this.renderer.inspectKnife())this.publishTelemetry();};
    if(!this.preview){this.aimCapture=new CombatCapture(this.simulation,()=>this.input.rawMode,this.assessment,()=>this.input.rawConfirmation);this.input.observer=this.aimCapture;}
    if(this.simulation.defenders){this.simulation.defenders.onShot=e=>{if(this.simulation.defenders?.memories[e.bot]?.lastShot!==e)return;// 12.56: every enemy shot is heard (distance, cover and air absorption shape it);
      // only impacts near the player stay limited to observed shots.
      this.audio.enemyShot(e.weapon,e.origin,e.time,e.bot);
      if(e.observed){this.audio.impacts(e.penetration??[],e.time,.55);
        const floor=floorImpactSurfaceAt(this.simulation.practiceMap,e.impact,this.simulation.rules);
        if(floor)this.audio.surfaceImpact(floor,e.impact,e.time,.55,`enemy-floor:${e.bot}`);}
      this.renderer.addDefenderShot({...e,segments:e.penetration});
      // 12.53 incoming fire: damage taken, or a whiz where the round passed the head.
      const m=this.simulation.movement,cue=incomingCue(e.origin,e.impact,{x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z},e.hit);
      const defenders=this.simulation.defenders;let hit:DamageEvent|null=null;
      if(defenders&&e.hit!=='miss'&&(e.damage??0)>0)hit=this.damage.push(e.time,e.damage!,e.hit==='head',e.origin,defenders.health);
      if(cue?.kind==='hurt'){this.audio.hurt(cue.head,e.time,!!hit&&splitVitals(hit.before).shield>0);
        if(hit?.shieldBroken)this.audio.shieldBreak(e.time);}else if(cue?.kind==='whiz')this.audio.nearMiss(cue.point,e.time);};
      this.simulation.defenders.onFootstep=event=>this.audio.botFootstep(event.bot,event);}
    this.simulation.onFootstep=e=>this.audio.footstep(e);
    this.simulation.onLanding=e=>this.audio.landing(e);
    this.simulation.onJump=e=>this.audio.jump(e);
    this.simulation.onListenSound=this.playListenSound;
    this.simulation.onSiteSound=sound=>this.audio.beacon(sound);
    this.simulation.onFlashSound=sound=>this.audio.flash(sound);
    this.simulation.onShot=s=>{if(s.lifeGeneration!==undefined&&s.lifeGeneration!==this.simulation.lifeGeneration)return;
      // The Marshal leaves its scope with the shot: the next press aims again.
      const gun=this.simulation.weapon;if(gun.profile.gunplay?.dropScope&&this.simulation.ads&&!this.simulation.settings.operatorAutoRescope)this.aimEnds=true;
      this.renderer.addShot(s);this.audio.shot(s);this.versusBridge?.shot(s);
      const floor=floorImpactSurface(this.simulation.practiceMap,s,this.simulation.rules);if(floor)this.audio.surfaceImpact(floor,s.impact,s.timestamp);this.aimCapture?.shot(s);};
    for(const w of Object.values(this.simulation.weapons))w.onAction=action=>{if(action==='reload'&&w===this.simulation.weapon)this.aimEnds=true;
      this.audio.action(w.profile.id,action,action==='reload'?w.profile.magazine-w.ammo:0);};
    this.simulation.onFinish=()=>this.deliverSession();
    this.simulation.onKill=()=>this.audio.kill(this.simulation.time);
    this.simulation.onRangeConsole=patch=>{this.onRangeConsole?.(patch);this.publishTelemetry();};
    // 12.53 duel: a new round clears decals and bot footstep state.
    this.simulation.onDuelRound=()=>{this.renderer.clearImpacts();this.audio.resetBotSteps();this.publishTelemetry();};
    this.simulation.onMelee=e=>{if(e.lifeGeneration!==this.simulation.lifeGeneration)return;this.renderer.addMelee(e);this.audio.melee(e);this.versusBridge?.melee(e);};
  }
  private playListenSound=({kind,id,source,time,position,material,weapon}:ListenSound)=>{
    if(kind==='step')this.audio.botFootstep(source,{id,timestamp:time,position,material,radius:0,speed:0});
    else if(kind==='landing')this.audio.enemyLanding(material,position,time);
    else if(kind==='reload')this.audio.enemyReload(weapon,position,time);
    else this.audio.enemyShot(weapon,position,time,'listen');
  };
  private unbindSimulation(){
    this.input?.dispose();this.aimCapture?.dispose();this.aimCapture=null;this.replayRecorder?.dispose();this.replayRecorder=null;
    this.versusBridge?.unbind();this.versusBridge=null;
    const s=this.simulation;
    if(s.defenders){s.defenders.onShot=null;
      s.defenders.onFootstep=null;}
    s.onFootstep=null;
    s.onLanding=null;
    s.onListenSound=null;
    delete s.onSiteSound;delete s.onFlashSound;
    s.landings.onLanding=null;
    s.footsteps.onStep=null;
    s.onShot=null;
    s.onMelee=null;
    s.onFinish=null;
    s.onKill=null;s.onRangeConsole=null;
    for(const w of Object.values(s.weapons))w.onAction=null;
  }
  private probeMouse=(e:MouseEvent)=>{if(this.input.locked)this.latency.mark('look',e.timeStamp,performance.now());};
  private probeClick=(e:MouseEvent)=>{if(this.input.locked&&e.button===0)this.latency.mark('click',e.timeStamp,performance.now());};
  private handleLock=(locked:boolean)=>{if(this.preview)return;
    if(locked)this.wake();
    this.simulation.running=locked&&!this.simulation.completed;
    this.previousTime=0;
    if(!locked){this.audio.stop();
    this.audio.idle();
    this.latency.clearPending();}else this.audio.sync(this.simulation.time);
    this.onLock(locked);};
  prepareGraphics(){if(this.renderer.preparationReady)return;
    const epoch=++this.preparationEpoch;
    this.graphicsReady=false;
    void this.renderer.prepare().then(()=>{if(this.disposed||epoch!==this.preparationEpoch)return;
    this.graphicsReady=false;
    this.previousTime=0;
    this.publishTelemetry();}).catch(error=>{if(this.disposed||epoch!==this.preparationEpoch)return;
    console.error(error);
    this.onError('훈련 그래픽을 준비하지 못했습니다. 다시 준비하거나 하드웨어 가속 설정을 확인하세요.');
    this.publishTelemetry();});}
  async resume(capture=false){if(this.disposed||this.preview)return;
    if(!this.graphicsReady){this.onError('훈련 그래픽을 준비하고 있습니다. 준비가 끝나면 시작하세요.');
    this.prepareGraphics();
    return;}
    void this.audio.unlock().then(()=>{this.audio.levels(this.simulation.settings);
    this.audio.sync(this.simulation.time);}).catch(()=>this.onError('소리를 활성화하지 못했습니다. 소리 없이 훈련을 진행합니다.'));
    this.audio.levels(this.simulation.settings);
    if(capture)await this.input.captureKeyboard(this.renderer.canvas.closest('.game-stage') as HTMLElement??this.renderer.canvas);
    await this.input.lock();}
  flushAimAssessment(){return this.aimCapture?.flush()??Promise.resolve([]);}
  replaySnapshot(){return this.completedReplay??this.replayRecorder?.snapshot()??null;}
  getMovementGhost(){return this.movementGhost;}
  private clearMovementReview(){this.ghostAbort?.abort();
    this.ghostAbort=null;
    this.ghostCandidate=null;
    this.ghostCandidateId=-1;
    this.movementGhost=null;
    this.movementVisual=null;
    this.ghostState='idle';
    this.ghostError=undefined;}
  async prepareMovementGhost():Promise<boolean>{
    const candidate=this.ghostCandidate;if(this.disposed||!candidate){this.ghostState='failed';this.ghostError='완료한 점프·착지 시도가 필요합니다. 기록이 너무 길면 새 훈련에서 시도하세요.';this.publishTelemetry();return false;}
    this.ghostAbort?.abort();const controller=this.ghostAbort=new AbortController(),source=this.simulation;this.ghostState='preparing';this.ghostError=undefined;this.publishTelemetry();
    try{const ghost=await buildMovementGhost(candidate.recording,{startTick:candidate.startTick,endTick:candidate.endTick},{signal:controller.signal});
      if(this.disposed||controller.signal.aborted||source!==this.simulation)return false;
      this.movementGhost=ghost;
      this.ghostStartTime=source.time;
      this.ghostState='ready';
      return true;}
    catch(error){if(!controller.signal.aborted&&!this.disposed){this.ghostState='failed';this.ghostError=error instanceof Error?error.message:'고스트를 준비하지 못했습니다.';}return false;}
    finally{if(this.ghostAbort===controller)this.ghostAbort=null;if(!this.disposed&&source===this.simulation)this.publishTelemetry();}
  }
  /** Keep elapsed simulation time monotonic when a practice action teleports. */
  performMovementAction(action:MovementAction):MovementActionResult {
    if(this.disposed||this.preview||this.challenge||this.simulation.completed)return{ok:false,message:'진행 중인 훈련에서 이동 도구를 사용하세요.'};
    const result=this.simulation.trainingAction(action);
    if(result.ok&&result.restored){this.ghostStartTime=this.simulation.time;
      this.input.reset();
      this.clock=new FixedClock();
      this.previousTime=0;
      this.latency.clearPending();
      this.renderer.clearImpacts();}
    this.onError(result.ok?'':result.message);this.publishTelemetry();return result;
  }
  /** A retry starts a new authority/recording, retaining the prepared map and
   * viewmodel resources. It never rewinds a continuing replay's clock. */
  restartExercise():boolean {
    const old=this.simulation;
    if(this.disposed||this.preview||!old.options.exercise||!old.completed||!this.finishNotified)return false;
    return this.rebuildSession();
  }
  /** ESC menu "restart": the current attempt is discarded (nothing is saved)
   * and the same course starts again with the equipped weapon. */
  restartSession():boolean {
    // 13.10: a match cannot restart alone (the other player keeps the score).
    if(this.disposed||this.preview||this.versusLink||this.challenge)return false;
    if(document.pointerLockElement===this.renderer.canvas)document.exitPointerLock();
    return this.rebuildSession();
  }
  /** Draws a seed for the next attempt; unset keeps the current one (exercises, scenarios, challenges). */
  reseed?:()=>number;
  /** The seed choice made in settings during this session; it applies to the next attempt. */
  private nextSeed?:Pick<Settings,'randomSeed'|'seed'>;
  private rebuildSession():boolean {
    const old=this.simulation;
    let next:Simulation;
    const choice=this.nextSeed??old.settings;
    const seed=nextAttemptSeed(old.settings.seed,choice,this.reseed);
    const settings={...old.settings,randomSeed:choice.randomSeed,seed};
    try{next=new Simulation(old.mode,old.weaponId,settings,old.options);}catch(error){this.onError(error instanceof Error?error.message:'훈련을 다시 준비하지 못했습니다.');return false;}
    if(next.practiceMap!==old.practiceMap||next.targets.length!==old.targets.length||next.targets.some((target,i)=>target.parts.length!==old.targets[i].parts.length))return false;
    this.audio.resetSession(next.time);this.unbindSimulation();this.simulation=next;this.renderer.simulation=next;next.renderedTargets.attach();
    this.finishNotified=false;this.replayState='preview';this.replayIssue=undefined;this.completedReplay=null;this.lastExerciseCue=0;this.clearMovementReview();
    this.clock=new FixedClock();this.cadence.reset();this.previousTime=0;this.lastDraw=0;this.hudAt=0;this.sampleIndex=0;this.sampleCount=0;this.frameTimes.fill(0);this.latency.clearPending();this.profiler.reset();this.pacer?.reset();
    this.bindSimulation();this.renderer.clearImpacts();this.renderer.applySettings(next.settings);this.graphicsReady=this.renderer.preparationReady;
    this.audio.levels(next.settings);this.onError('');this.onLock(false);this.prepareGraphics();
    // A weapon task starts over with its own gun, whichever was in hand.
    if(next.weaponId!==old.weaponId){this.input.releaseCombat();this.audio.selectWeapon(next.weaponId);this.onWeapon(next.weaponId);}
    this.publishTelemetry();return true;
  }
  finish(){if(this.finishNotified)return;this.simulation.completed=true;this.simulation.running=false;this.deliverSession();}
  private recordingUnavailable(reason:unknown){
    if(this.preview)return;const detail=typeof reason==='string'?reason:reason instanceof Error?reason.message:'';
    this.replayState='unavailable';const message='리플레이를 기록하지 못했습니다. 훈련과 결과 저장은 계속됩니다.'+(detail?' '+detail.slice(0,200):'');
    if(this.replayIssue===message)return;this.replayIssue=message;this.onError(message);
  }
  private pollRecording(){if(this.replayState!=='recording'||!this.replayRecorder)return;
    const status=this.replayRecorder.status;
    if(status.state==='failed')this.recordingUnavailable(status.reason??'기록 제한을 초과했습니다.');}
  private deliverSession(){
    if(this.finishNotified||this.disposed)return;this.finishNotified=true;const data=this.simulation.snapshot();
    if(this.replayRecorder){try{const replay=this.replayRecorder.finish();
      if(replay){data.replay=replay;
      this.completedReplay=replay;
      this.replayState='complete';}else this.recordingUnavailable(this.replayRecorder.status.reason??'완전한 기록을 만들지 못했습니다.');}catch(error){this.recordingUnavailable(error);
      try{this.replayRecorder.dispose();}catch{/* Recording failure must not interrupt result delivery. */}}}
    if(this.replayIssue)data.replayIssue=this.replayIssue;
    const match=data.versus&&this.versusBridge?.recorder.finish(data.createdAt,data.versus.wins,data.versus.losses);if(match)void keepMatch(data.id,match);
    if(document.pointerLockElement===this.renderer.canvas)document.exitPointerLock();this.onFinish(data);
  }
  private contextLost=(event:Event)=>{event.preventDefault();
    this.simulation.running=false;
    this.input.reset();
    this.audio.stop();
    if(this.input.locked)document.exitPointerLock();
    this.onError('그래픽 연결이 중단되었습니다. 결과를 저장한 뒤 새로고침하세요.');};
  private animate=(now:number)=>{
    try{this.renderFrame(now);}catch(error){console.error(error);
      this.simulation.running=false;
      this.input.reset();
      this.audio.stop();
      if(this.input.locked)document.exitPointerLock();
      this.onError('훈련 화면에 오류가 발생했습니다. 결과를 저장한 뒤 새로고침하세요.');}
  };
  private renderFrame=(now:number)=>{
    if(this.disposed)return;
    const movement=this.simulation.movement;
    this.audio.listener({x:movement.position.x,y:movement.position.y+movement.eyeHeight,z:movement.position.z},this.simulation.viewYaw,this.simulation.viewPitch);
    if(!this.previousTime&&this.simulation.running)this.input.startMovementClock(this.simulation.time,now);
    const elapsed=this.previousTime?(now-this.previousTime)/1000:0;this.previousTime=now;

    if(this.simulation.exposure.death&&this.input.locked){this.input.reset();document.exitPointerLock();this.audio.stop();this.onLock(false);}
    if(this.simulation.running&&elapsed>0.5){this.audio.stop();
      this.simulation.running=false;
      this.input.reset();
      if(this.input.locked)document.exitPointerLock();
      this.onLock(false);
      this.onError('긴 화면 정지를 감지해 일시정지했습니다. 클릭하면 이어서 훈련합니다.');}
    const profiler=this.profiler;profiler.setEnabled(!this.preview&&this.simulation.settings.engineProfiler);
    if(profiler.enabled&&this.renderer.profiler!==profiler)this.renderer.profiler=profiler;
    else if(!profiler.enabled&&this.renderer.profiler)this.renderer.profiler=null;
    const simulationStart=profiler.now();
    let alpha=1;if(this.simulation.running)alpha=this.clock.advance(elapsed,this.step);
    profiler.add('simulation',profiler.now()-simulationStart);
    // 12.39: a still view (paused, briefing, menu preview) redraws only when
    // something changed, plus once a second; a running session keeps its cadence.
    const still=!this.simulation.running;
    // VWE 1 phase 2: a running frame waits while the GPU is still on the previous one (FramePacer).
    const pacer=!still&&!this.preview&&this.simulation.settings.framePacing?this.framePacer():null;
    if(this.renderer.preparationReady&&!pacer?.blocked()&&(still?this.renderer.drawRequested||!this.lastDraw||now-this.lastDraw>=STILL_REFRESH_MS:this.cadence.shouldDraw(now,
      this.renderer.effectiveFrameLimit??this.simulation.settings.frameLimit))){
      // Frame-time statistics describe running frames only; a still refresh is not a frame rate.
      if(!still&&this.wasStill){this.lastDraw=0;this.wasStill=false;}
      const drawElapsed=this.lastDraw?(now-this.lastDraw)/1000:elapsed;this.lastDraw=now;
      if(still)this.wasStill=true;else{this.frameTimes[this.sampleIndex++%this.frameTimes.length]=drawElapsed*1000;this.sampleCount=Math.min(this.sampleCount+1,this.frameTimes.length);}
      const tools=this.simulation.settings.movementTools;
      if(this.movementReview&&tools){const start=this.movementVisual?.current?.startTime??this.ghostStartTime;
        this.movementReview.update(tools,this.movementVisual,this.movementGhost,this.movementGhost?sampleMovementGhost(this.movementGhost,this.simulation.time-start):null);}
      this.holdMarks?.update(this.simulation);this.listenMarks?.update(this.simulation);this.siteMarks?.update(this.simulation);this.smokeMarks?.update(this.simulation);
      this.renderer.render(alpha,drawElapsed,this.preview,this.simulation.ads);pacer?.submitted();
      if(profiler.enabled){if(still)profiler.discardFrame();else profiler.endFrame(this.renderer.frameStats(this.pacer?.skipped??0));}
      if(!this.graphicsReady){this.graphicsReady=true;
        this.publishTelemetry();}
      this.aimCapture?.frame(performance.now());
      this.latency.submitted(performance.now());
    }
    const root=this.renderer.canvas.parentElement;
    if(root){const w=this.simulation.weapon,m=this.simulation.movement;
      const error=(m.accurate?0:Math.min(22,m.speed*3))+(this.simulation.settings.dynamicCrosshair?w.bloom*10:0);
      const gap=this.simulation.settings.dynamicCrosshair?Math.round(error*4)/4:0;
      if(gap!==this.movementGap){this.movementGap=gap;
      root.style.setProperty('--movement-gap',`${gap}px`);}}
    if(!this.preview&&now-this.hudAt>=(this.simulation.running?90:STILL_HUD_MS)){this.hudAt=now;this.publishTelemetry(false);}
    this.schedule();
  };
  /** Running: every animation frame. Still: poll at STILL_POLL_MS; wake() on resume. */
  private idleTimer:ReturnType<typeof setTimeout>|null=null;private wasStill=false;
  private schedule(){
    if(this.disposed)return;
    if(this.simulation.running)this.frame=requestAnimationFrame(this.animate);
    else this.idleTimer=setTimeout(()=>{this.idleTimer=null;if(!this.disposed)this.frame=requestAnimationFrame(this.animate);},STILL_POLL_MS);
  }
  private wake(){if(this.idleTimer&&!this.disposed){clearTimeout(this.idleTimer);this.idleTimer=null;this.frame=requestAnimationFrame(this.animate);}}
  /** A shot or a reload ended the aim. Applied once the tick is over: the simulation puts its input's aim back after the gun has stepped. */
  private aimEnds=false;
  private step=(dt:number)=>{const s=this.simulation,shots=s.listen?.aims().length,landing=s.movement.landingSerial,jump=s.movement.jumpSerial;
    s.step(dt,this.input.consumeMovementTick(dt,s.time));
    if(this.aimEnds){this.aimEnds=false;this.input.releaseAim();}
    // A shot in the hearing drill fires nothing, so it gets a short tick.
    if(shots!==undefined&&s.listen!.aims().length>shots)this.audio.answerCue();
    this.versusBridge?.recorder.sample();
    if(s.movement.jumpSerial!==jump)this.ghostStartTime=s.time;
    const cue=s.exercise?.currentCue;
    if(cue&&cue.id!==this.lastExerciseCue){this.lastExerciseCue=cue.id;
    this.audio.trainingCue(cue.source,cue.cueTime);}
    if(s.settings.movementTools?.enabled&&s.movement.landingSerial!==landing){const attempt=s.movementPractice.snapshot().last;
      if(attempt&&attempt.id!==this.ghostCandidateId&&attempt.endTick>attempt.startTick){this.ghostCandidateId=attempt.id;
      this.ghostCandidate=null;
      const count=this.replayRecorder?.status.commands??Infinity;
      if(count<=120000){const recording=this.replaySnapshot();
      if(recording)this.ghostCandidate={recording,startTick:attempt.startTick,endTick:attempt.endTick};}else{this.ghostError='고스트 복원용 입력 한도에 도달했습니다. 새 훈련에서 시도하세요.';
      if(!this.movementGhost)this.ghostState='failed';}}}
  };
  private publishTelemetry(changed=true){
    if(changed){this.renderer.invalidate();
      this.wake();}
    this.pollRecording();
    const s=this.simulation,w=s.weapon,b=s.braking;
    const times=Array.from(this.frameTimes.subarray(0,this.sampleCount)).filter(t=>t>0).sort((a,b)=>a-b);
    const average=times.length?times.reduce((a,b)=>a+b,0)/times.length:0;
    const movementReady=s.movement.estimateReadyTime(this.input.state,this.input.state.movementYaw??s.yaw,1/120,s.accuracyThreshold);
    const ready=s.weaponId==='operator'?(!s.ads||movementReady===null?null:Math.max(movementReady,w.scopeReadyAt-s.time,.225-(s.time-s.movement.landedAt),0)):movementReady;
    const last=s.shots[s.shots.length-1];
    this.movementVisual=s.settings.movementTools?.enabled?s.movementPractice.snapshot():null;
    this.onTelemetry({engine:this.profiler.snapshot()??undefined,ghostStatus:this.ghostState,ghostError:this.ghostError,exercise:s.exercise?.snapshot(),rangeConsole:s.rangeConsole?.snapshot(s.settings,s.time),weaponTask:s.weaponTask?.live(s),movementPractice:this.movementVisual??undefined,replayStatus:this.replayState,
      replayIssue:this.replayIssue,graphicsPreparation:this.renderer.preparationStatus,graphicsReady:this.graphicsReady,scopeZoom:s.scopeZoom,scopeLevel:s.scopeLevel,
        scopeAmount:s.weaponId==='operator'?w.scopeAmount:w.profile.alt?.scope||hasCombatOptic(s.weaponId)?s.adsAmount:0,
          operatorState:s.weaponId==='operator'?w.operatorState:undefined,peeking:s.defenders?.snapshot(),
          duel:s.duel?.live(s.time),hold:s.hold?.live(s.time),listen:s.listen?.live(s.time),squad:s.squadLive(),site:s.site?.siteLive(),smoke:s.smoke?.smokeLive(),
          adaptive:s.adaptive?.live(),versus:s.versus?.live(),health:s.defenders?.health??s.versus?.health,lastDamage:this.damage.recent.at(-1)?.id,weapon:s.weaponId,reserve:w.reserve,ads:s.ads,summary:s.hudSummary(),time:s.time,ammo:w.ammo,
            reloading:w.reloadingUntil===null?null:Math.max(0,w.reloadingUntil-s.time),score:s.stats.eliminations,shots:s.stats.shots,speed:s.movement.speed,
              accurate:s.weaponId==='operator'?s.ads&&w.scopeAmount>.98&&s.time>=w.scopeReadyAt&&s.movement.grounded&&s.movement.speed<=5.13*.72*.15&&s.time-s.movement.landedAt>=.225:s.movement.accurate,
                release:b.releaseTime===null?null:s.time-b.releaseTime,ready,thresholdDelta:last?.thresholdDelta??null,early:s.time-s.lastEarlyAt<0.3,hit:s.lastHit,hitAge:s.time-s.lastHitAt,
                  fps:average?1000/average:0,p95:times[Math.floor(times.length*0.95)]??0,calls:this.renderer.calls,debt:this.clock.deferredTicks,spread:w.spread.total,recoil:w.recoil.pitch,
                    grounded:s.movement.grounded});
  }
  /** Weapon swaps keep held movement keys; only trigger/aim intent is released. */
  switchWeapon(id:WeaponId){if(!this.simulation.allowsWeapon(id))return;if(isPrimary(id))this.primary=id;if(isSidearm(id))this.sidearm=id;if(id!=='knife'&&!this.preview)this.audio.prefetchGun(id);
    if(id===this.simulation.weaponId){this.publishTelemetry();return;}this.input.releaseCombat();this.audio.selectWeapon(id);this.simulation.switchWeapon(id);this.renderer.refreshKnifeSkin();
      this.publishTelemetry();}
  setPrimary(id:GunId){if(isPrimary(id)){this.primary=id;if(!this.preview){this.audio.prefetchGun(id);this.renderer.prebuildWeapons([id]);}}}
  setSidearm(id:GunId){if(isSidearm(id)){this.sidearm=id;if(!this.preview){this.audio.prefetchGun(id);this.renderer.prebuildWeapons([id]);}}}
  get sidearmWeapon(){return this.sidearm;}
  get primaryWeapon(){return this.primary;}
  configure(settings:Settings){
    // The settings screen stays open to the player's own settings; the rest belongs to the challenge.
    if(this.challenge)settings={...settings,...this.challenge.settings};
    const before=this.simulation.settings;
    const movementChanged=before.movementPhysics!==settings.movementPhysics||before.csMovementPreset!==settings.csMovementPreset||before.jumpBufferMs!==settings.jumpBufferMs||before.wheelJump!==settings.wheelJump;
    if(movementChanged){this.clearMovementReview();this.input.reset();this.clock=new FixedClock();this.previousTime=0;this.latency.clearPending();}
    // The running session keeps the seed it started with; a new seed applies to the next training.
    this.nextSeed={randomSeed:settings.randomSeed,seed:settings.seed};
    this.simulation.configure({...settings,seed:this.simulation.settings.seed});
    this.renderer.applySettings(settings);this.prepareGraphics();this.audio.levels(settings);this.publishTelemetry();
  }
  retryTactical(){this.input.reset();
    this.audio.stop();
    this.simulation.retryTactical();
    this.clock=new FixedClock();
    this.previousTime=0;
    this.renderer.clearImpacts();
    this.latency.clearPending();
    this.publishTelemetry();}
  shiftDifficulty(direction:'harder'|'easier'){this.simulation.shiftDifficulty(direction);this.publishTelemetry();}
  resetTargets(){this.simulation.resetTargets();this.publishTelemetry();}
  resetStatistics(){this.simulation.resetStatistics();this.renderer.clearImpacts();this.publishTelemetry();}
  dispose(){this.disposed=true;this.pacer?.dispose();this.pacer=null;
    if(this.idleTimer)clearTimeout(this.idleTimer);
    this.idleTimer=null;
    this.clearMovementReview();
    this.holdMarks?.dispose();this.holdMarks=null;
    this.listenMarks?.dispose();this.listenMarks=null;
    this.siteMarks?.dispose();this.siteMarks=null;
    this.smokeMarks?.dispose();this.smokeMarks=null;this.renderer.veiled=null;
    this.movementReview?.dispose();
    this.movementReview=null;
    cancelAnimationFrame(this.frame);
    this.renderer.canvas.removeEventListener('webglcontextlost',this.contextLost);
    this.renderer.canvas.removeEventListener('mousemove',this.probeMouse);
    this.renderer.canvas.removeEventListener('mousedown',this.probeClick);
    this.unbindSimulation();
    this.audio.dispose();
    this.renderer.dispose();}
}

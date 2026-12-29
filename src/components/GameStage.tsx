import {AdaptivePause} from '../ui/AdaptiveBot';
import {LanguageSelect} from '../i18n/LanguageSelect';
import {ExerciseHUD,ExerciseResults} from '../ui/ExerciseTraining';
import {MovementPracticePanel} from '../ui/MovementPracticePanel';
import {navigate} from '../app/navigation';
import type {ReplayRecording} from '../engine/replay/types';
import {EnvironmentCheck} from '../ui/EnvironmentCheck';
import {GraphicsNotice} from '../ui/GraphicsNotice';
import {ScopeOverlay} from './ScopeOverlay';
import {OpticOverlay} from './OpticOverlay';
import {hasCombatOptic} from '../config/gunplay';
import {DeathReplay} from '../ui/PeekingFeedback';
import {LegalNotice} from '../ui/LegalNotice';
import {GameHUD} from '../ui/GameHUD';
import {DamageOverlay} from './DamageOverlay';
import {FlashOverlay} from './FlashOverlay';
import {aspectValue} from '../config/aspect';
import {PatchNotes} from '../ui/PatchNotes';
import {useEffectiveHudScale} from '../ui/hudScale';
import {lazy,memo,Suspense,useEffect,useRef,useState,type CSSProperties} from 'react';
import { Pause, Play, RotateCcw, Crosshair as CrosshairIcon, LogOut, AlertCircle } from 'lucide-react';
import { useApp } from '../app/store';
import { Runtime, INITIAL_TELEMETRY, type Telemetry } from '../engine/Runtime';
import {trainingTitle,trainingDescription,trainingMapTitle,trainingTimed,trainingSeconds,trainingRounds,trainingKeyLabel,scenarioTitleIsLiteral} from '../ui/trainingPresentation';
import {LISTEN_QUESTIONS} from '../training/listen/listenTypes';
import { PracticeControls } from '../ui/PracticeControls';
import { ALL_WEAPONS } from '../config/weapons';
import { SettingsPanel } from '../ui/SettingsPanel';
import { Crosshair } from './Crosshair';
import {BuyMenu} from '../ui/BuyMenu';
import {DailyBrief} from '../ui/DailyTraining';
import {WeaponTaskBrief,WeaponTaskHint} from '../ui/WeaponTaskOutcome';
import {ChallengeBrief} from '../ui/ChallengeOutcome';
import {CHALLENGE_DRILL,useRanking} from '../ranking/useRanking';
import {challengeSettings,challengeTask} from '../ranking/challenge';
import {SkillTestBrief} from '../ui/SkillTestOutcome';
import {DrillConditionsText} from '../ui/DrillOutcome';
import {PauseMenu} from '../ui/PauseMenu';
import {QuickMatchBadge,QuickMatchPanel} from '../ui/QuickMatchStatus';
import '../ui/trainingBrief.css';
import {MapPicture} from '../ui/MapPicture';
import {freshSeed} from '../engine/freshSeed';
import {clearActiveTraining,setActiveTraining} from '../app/activeTraining';
// 13.67: the HUD changes about 11 times a second while training. These parts take only plain values (or none),
// so they draw again only when those change.
const StillPatchNotes=memo(PatchNotes),StillCrosshair=memo(Crosshair),StillOptic=memo(OpticOverlay),StillMatchBadge=memo(QuickMatchBadge);
const ReplayViewer=lazy(()=>import('../ui/ReplayViewer').then(m=>({default:m.ReplayViewer})));
export function GameStage({preview=false}:{preview?:boolean}){
  const host=useRef<HTMLDivElement>(null),runtime=useRef<Runtime|null>(null),launch=useRef<HTMLButtonElement>(null),interrupting=useRef(false);
  const [telemetry,setTelemetry]=useState<Telemetry>(INITIAL_TELEMETRY),[error,setError]=useState(''),[review,setReview]=useState<ReplayRecording|null>(null),
    [inspectHud,setInspectHud]=useState(false),[shop,setShop]=useState(false);
  const mode=useApp(s=>s.mode),weapon=useApp(s=>s.weapon),primaryWeapon=useApp(s=>s.primaryWeapon),secondaryWeapon=useApp(s=>s.secondaryWeapon),settings=useApp(s=>s.settings),
    locked=useApp(s=>s.locked);
  const menu=useApp(s=>s.menu),finish=useApp(s=>s.finish),options=useApp(s=>s.sessionOptions),result=useApp(s=>s.result),update=useApp(s=>s.updateSettings);
  // 13.48: today's challenge, the same for everyone: nothing on this screen may change it.
  const challenge=useApp(s=>!preview&&s.drill?.id===CHALLENGE_DRILL);
  useEffect(()=>{
    if(!host.current)return;
    let r:Runtime,saver:(()=>boolean)|null=null;
    // 13.13: a fixed seed made every training repeat the same bot timings and
    // paths. Free sessions draw a new seed (recorded in the replay header);
    // exercises, scenarios, challenges and the seed setting keep their own.
    const reseed=!preview&&!options.exercise&&!options.scenario&&!useApp.getState().seedPinned?freshSeed:undefined;
    const run=challenge?useRanking.getState().run:null,task=run&&challengeTask(run.task);
    try{r=new Runtime(host.current,mode,weapon,reseed&&settings.randomSeed?{...settings,seed:reseed()}:settings,preview,setTelemetry,locked=>{
      useApp.setState({locked,paused:!locked});
      if(locked&&!preview)window.dispatchEvent(new Event('valoprac:training-started'));
    },setError,data=>{void finish(data,interrupting.current||!preview&&!!options.exercise&&!challenge,interrupting.current);},
      id=>useApp.getState().setWeapon(id),undefined,preview?{}:options,
      run&&task?{rules:run.rules,settings:challengeSettings(task,run.seed)}:null);runtime.current=r;r.reseed=reseed;
      r.setPrimary(useApp.getState().primaryWeapon);r.setSidearm(useApp.getState().secondaryWeapon);
      r.onShop=()=>{if(!challenge&&!options.skillTest&&!options.listen&&!options.weaponTask)setShop(true);};
      r.onRangeConsole=patch=>useApp.getState().updateSettings(patch);useApp.getState().reportGraphics(r.renderer.capabilities);
      // 13.55: a quick match found while training ends this training first, and its record is kept as far as it went.
      // A ranked challenge or a skill test part keeps its own rules (no partial attempt), and a 1:1 match is not training.
      if(!preview&&!challenge&&!options.skillTest){saver=()=>{const sim=r.simulation;
        if(sim.completed||sim.versus||sim.time<=0)return false;
        interrupting.current=true;try{r.finish();}finally{interrupting.current=false;}return true;};setActiveTraining(saver);}}
    catch(error){console.error(error);setError('입체 그래픽을 시작하지 못했습니다. 하드웨어 가속과 그래픽 지원을 확인하세요.');return;}
    return ()=>{runtime.current=null;if(saver)clearActiveTraining(saver);r.dispose();};
  },[mode,preview,finish,preview?settings.practiceMap:null,preview?null:options,challenge]);
  useEffect(()=>{runtime.current?.configure(settings);},[settings]);
  useEffect(()=>{runtime.current?.switchWeapon(weapon);},[weapon]);
  useEffect(()=>{if(locked){setInspectHud(false);setShop(false);}},[locked]);
  // B opens the shop from the pause menu too (the runtime handles it while playing).
  useEffect(()=>{if(preview||locked||shop||challenge||options.skillTest||options.weaponTask)return;const open=(event:KeyboardEvent)=>{const t=event.target as HTMLElement|null;
    if(event.repeat||event.code!==settings.bindings.weapons||t&&/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))return;event.preventDefault();setShop(true);};document.addEventListener('keydown',open);
      return()=>document.removeEventListener('keydown',open);},[preview,locked,shop,settings.bindings.weapons,options.skillTest,options.weaponTask,challenge]);
  useEffect(()=>{if(!inspectHud)return;const leave=(event:KeyboardEvent)=>{if(event.code==='Escape'){event.preventDefault();setInspectHud(false);}};document.addEventListener('keydown',leave);
    return()=>document.removeEventListener('keydown',leave);},[inspectHud]);
  // 13.40: a skill test or a weapon task sets the gun, the targets and the rules, so nothing here offers to change them.
  const fixed=!preview&&!!(challenge||options.skillTest||options.weaponTask);
  const exerciseResult=!preview&&options.exercise&&result?.exercise?result:null;
  const retryExercise=()=>{const r=runtime.current;if(r?.restartExercise()){setReview(null);useApp.setState({result:null,locked:false,paused:true});void r.resume();}};
  const death=runtime.current?.simulation.exposure.death;
  const started=telemetry.time>0;
  const duration=trainingSeconds(settings,options),rounds=trainingRounds(options);
  const keys=settings.bindings;
  const movementKeys=[keys.forward,keys.left,keys.backward,keys.right].map(trainingKeyLabel).join(' ');
  const saveDiagnostics=()=>{const r=runtime.current;if(!r)return;const blob=new Blob([JSON.stringify({recordedAt:new Date().toISOString(),mode:'browser',display:{width:window.innerWidth,
    height:window.innerHeight,dpr:window.devicePixelRatio},settings:r.simulation.settings,input:{rawRequest:r.input.rawConfirmation,keyboard:r.input.keyboardStatus,
      delivery:r.input.diagnostics.snapshot()},latency:r.latency.snapshot()},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;
        a.download='valoprac-browser-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const resume=(capture=false)=>{setInspectHud(false);if(!runtime.current){setError('입체 그래픽이 준비되지 않았습니다. 하드웨어 가속을 확인한 뒤 새로고침하세요.');return;}setError('');void runtime.current.resume(capture);};
  // 12.58: a fixed aspect with black bars shrinks the whole stage (picture and HUD) to that shape.
  const letterbox=!preview&&settings.aspectRatio!=='native'&&settings.aspectFit==='letterbox'?aspectValue(settings.aspectRatio):null;
  const hudScale=useEffectiveHudScale(host,settings.hudScale);
  // The briefing opened with focus on the page body: Enter did nothing and the start button sat
  // below the fold at 800×600 and 854×480. Focus it (unless the player already focused something)
  // and scroll just enough to show it; the keypress counts as the gesture pointer lock needs.
  const briefing=!preview&&!locked&&!inspectHud&&!shop&&!exerciseResult&&(!started||!!death),launchReady=telemetry.graphicsReady!==false;
  useEffect(()=>{if(!briefing||!launchReady)return;const button=launch.current,active=document.activeElement;
   if(!button||(active&&active!==document.body&&active!==document.documentElement))return;
   button.focus({preventScroll:true});button.scrollIntoView({block:'nearest'});},[briefing,launchReady]);
  return <main aria-label="훈련장" className={`game-stage ${preview?'range-preview':''} ${inspectHud?'hud-inspection':''}`}
    data-aspect={!preview&&settings.aspectRatio!=='native'?`${settings.aspectRatio} ${settings.aspectFit}`:undefined} style={{'--hud-scale':hudScale,
      ...(letterbox?{'--stage-aspect':letterbox}:{})} as CSSProperties}>
    <div ref={host} className="webgl-host"/>
    {preview?<><div className="range-shade"/><div className="range-caption"><span className="status-dot"/> 3D 훈련장 미리보기</div><div className="range-target-label"><CrosshairIcon size={14}/> 정밀 판정 · 고정 시간 간격</div>{error&&<p className="preview-error">{error}</p>}</>:<>

      <StillPatchNotes/><ExerciseHUD report={telemetry.exercise}/>
      <FlashOverlay runtime={runtime.current}/>
      <DamageOverlay runtime={runtime.current} health={telemetry.health}/>
      <GameHUD runtime={runtime.current} settings={settings} telemetry={telemetry} mode={mode} weapon={weapon}/>
      <StillMatchBadge/><WeaponTaskHint live={telemetry.weaponTask}/>
      {weapon==='operator'&&<ScopeOverlay amount={telemetry.scopeAmount??0} zoom={telemetry.scopeZoom??1} state={telemetry.operatorState} zoomBinding={settings.operatorZoomBinding}/>}
      {weapon!=='operator'&&weapon!=='knife'&&ALL_WEAPONS[weapon].alt?.scope&&<ScopeOverlay amount={telemetry.scopeAmount??0} zoom={telemetry.scopeZoom??1} fixed={{name:ALL_WEAPONS[weapon].name,
        zoom:ALL_WEAPONS[weapon].adsZoom}}/>}
      {weapon!=='knife'&&hasCombatOptic(weapon)&&<StillOptic amount={telemetry.scopeAmount??0} name={ALL_WEAPONS[weapon].name} zoom={ALL_WEAPONS[weapon].adsZoom}/>}
      {((weapon!=='operator'&&!ALL_WEAPONS[weapon].alt?.scope&&!hasCombatOptic(weapon))||(telemetry.scopeAmount??0)<.1)&&<StillCrosshair weapon={weapon} ads={telemetry.ads} settings={settings} hit={telemetry.hitAge<0.16}/>}

      {settings.showHeadshotConfirmation&&telemetry.hitAge<0.3&&<div className={`hit-confirm ${telemetry.hit==='head'?'head':''}`}>{telemetry.hit==='head'?'헤드샷':telemetry.hit==='torso'?'몸통 명중':'팔다리 명중'}</div>}
      {settings.hudView!=='focus'&&telemetry.early&&<div className="early-feedback">{telemetry.grounded?'제동 전 사격 · 이동 오차 발생':'공중 사격 · 오차 증가'}</div>}






      {inspectHud&&!locked&&<aside className="hud-inspection-controls" role="toolbar" aria-label="훈련 정보 검토"><span>훈련 일시정지 · 정보를 펼쳐 확인하세요</span><button className="secondary-button"
        onClick={()=>setInspectHud(false)}>설정으로 돌아가기</button><button className="primary-button" disabled={telemetry.graphicsReady===false} onClick={()=>resume()}>훈련 계속하기</button></aside>}
      {shop&&!locked&&<BuyMenu weapon={weapon} primary={primaryWeapon} secondary={secondaryWeapon} shopKey={settings.bindings.weapons} onBuy={id=>useApp.getState().setWeapon(id)} onClose={again=>{setShop(false);if(again)resume();}}/>}
      {!locked&&!inspectHud&&!shop&&started&&!death&&!exerciseResult&&<PauseMenu fixed={fixed}
        restart={!options.skillTest&&!challenge} title={trainingTitle(mode,settings,options)} subtitle={trainingMapTitle(settings)}
        hint={options.listen&&<><kbd>Esc</kbd> 메뉴 · <kbd>1 2 3</kbd> 거리와 층 고르기 · <kbd>{trainingKeyLabel(settings.bindings.reload)}</kbd> 다시 듣기</>} shopKey={settings.bindings.weapons}
        ready={telemetry.graphicsReady!==false}
        facts={[['장착 무기',ALL_WEAPONS[weapon].name],['1 주무기',ALL_WEAPONS[primaryWeapon].name],['2 보조 무기',ALL_WEAPONS[secondaryWeapon].name],['훈련 시간',trainingTimed(mode,settings,
          options)?`${duration}초`:options.listen?`${LISTEN_QUESTIONS}문제`:rounds?`${rounds}라운드`:'무제한'],['경과',`${telemetry.time.toFixed(0)}초`]]}
        notice={error?<div className="inline-notice"><AlertCircle size={16}/>{error}</div>:undefined}
        onResume={()=>resume()} onResumeLocked={()=>resume(true)} onShop={()=>setShop(true)} onRestart={()=>{setReview(null);if(runtime.current?.restartSession())useApp.setState({result:null,
          locked:false,paused:true});}}
        onFinish={()=>runtime.current?.finish()} onExit={menu} onInspect={()=>setInspectHud(true)} onDiagnostics={saveDiagnostics}
        overview={<div className="pause-view-panel">
          {telemetry.adaptive&&<AdaptivePause live={telemetry.adaptive} onShift={direction=>runtime.current?.shiftDifficulty(direction)}/>}
          <GraphicsNotice/><QuickMatchPanel/><EnvironmentCheck runtime={runtime.current} telemetry={telemetry}/>
          {!challenge&&!options.clutch&&!options.site&&!options.smoke&&!options.deathmatch&&<MovementPracticePanel settings={settings} snapshot={telemetry.movementPractice??null} onSettings={update}
            onAction={action=>{runtime.current?.performMovementAction(action);}}
            onBuildGhost={()=>{void runtime.current?.prepareMovementGhost();}} onReview={()=>setReview(runtime.current?.replaySnapshot()??null)} ghostStatus={telemetry.ghostStatus}
              ghostError={telemetry.ghostError} ghost={runtime.current?.getMovementGhost()??null}/>}
          {review&&<Suspense fallback={<p role="status">이동 시도 검토를 준비합니다…</p>}><ReplayViewer recording={review} initialTime={telemetry.movementPractice?.last?.startTime??0} initialCamera="third-person"
            onClose={()=>setReview(null)}/></Suspense>}
          {!fixed&&!options.listen&&!options.clutch&&!options.site&&!options.smoke&&!options.deathmatch&&<details className="pause-settings" open={mode==='free'}><summary>표적 설정 · 기록 초기화</summary>
            <PracticeControls free={mode==='free'} onResetTargets={()=>runtime.current?.resetTargets()}
            onResetStats={()=>runtime.current?.resetStatistics()}/></details>}</div>}/>}
      {!locked&&!inspectHud&&!shop&&!(started&&!death&&!exerciseResult)&&<div className="pause-overlay">{exerciseResult?<div className="pause-card"><ExerciseResults session={exerciseResult}
        onRetry={retryExercise} onDetails={()=>{navigate('/results.html');useApp.setState({screen:'results'});}} onExit={menu}/></div>:<div className="pause-card"><div className="pause-intro">
        <header className="training-brief map-hero"><MapPicture map={settings.practiceMap} large/>
          <div className="training-brief-language"><LanguageSelect/></div>
          {!started&&<><DailyBrief/><SkillTestBrief/><ChallengeBrief/><WeaponTaskBrief/></>}
          <p className="training-brief-state">
            {started?<Pause size={15} aria-hidden="true"/>:<CrosshairIcon size={17} aria-hidden="true"/>}
            {death?'훈련 실패':started?'훈련 일시정지':'훈련 준비 완료'}
          </p>
          <h2 className="training-brief-title" data-locale={scenarioTitleIsLiteral(options)?'literal':undefined}>{trainingTitle(mode,settings,options)}</h2>
          <p className="training-brief-description">{trainingDescription(mode,settings,options)}</p>
          <dl className="training-brief-facts">
            <div><dt>훈련장</dt><dd>{trainingMapTitle(settings)}</dd></div>
            <div><dt>장착 무기</dt><dd>{ALL_WEAPONS[weapon].name}</dd></div>
            <div><dt>훈련 시간</dt><dd>{trainingTimed(mode,settings,options)?`${duration}초`:options.listen?`${LISTEN_QUESTIONS}문제`:rounds?`${rounds}라운드`:'무제한'}</dd></div>
            {options.coach&&mode!=='free'&&mode!=='spray'&&<div><dt>훈련 조건</dt><dd><DrillConditionsText drill={options.coach.drill} targets/></dd></div>}
          </dl>
        </header>
        {death&&<div className="exposure-feedback">
          <p>{runtime.current?.simulation.defenders?.death?.cause==='shot'?'수비수의 사격에 맞았습니다.':'적 시야에 너무 오래 노출됐습니다.'}</p>
          <b>{death.angle} · 적 {death.bot+1}번</b>
          {telemetry.peeking&&<DeathReplay report={telemetry.peeking}/>}
          <p>노출 {death.duration.toFixed(2)}초 · 엄폐물을 이용해 한 번에 한 각만 확인하세요.</p>
          <small>내 위치 {death.player.x.toFixed(1)}, {death.player.y.toFixed(1)}, {death.player.z.toFixed(1)} · 수비 위치 {death.defender.x.toFixed(1)}, {death.defender.y.toFixed(1)}, {death.defender.z.toFixed(1)}</small>
        </div>}
        <GraphicsNotice/><EnvironmentCheck runtime={runtime.current}
          telemetry={telemetry}/><div className="pause-keys">{options.listen?<><span><kbd>마우스</kbd> 조준 · 사격</span><span><kbd>1 2 3</kbd> 거리와 층 고르기</span>
              <span><kbd>{trainingKeyLabel(keys.reload)}</kbd> 다시 듣기</span></>
            :challenge?<span><kbd>마우스</kbd> 조준 · 사격</span>
            :<><span><kbd>{movementKeys}</kbd> 이동</span><span><kbd>마우스</kbd> 조준 · 사격</span><span><kbd>{trainingKeyLabel(keys.jump)}</kbd> 점프</span></>}</div>{error&&<div className="inline-notice"><AlertCircle size={16}/>{error}</div>}{telemetry.graphicsReady===false&&telemetry.graphicsPreparation&&<p className="field-note"
            role="status">그래픽 준비 · {({idle:'대기',compiling:'셰이더 컴파일',warming:'렌더링 경로 예열',gpu:'그래픽 처리 완료 대기',ready:'시작 화면 준비',failed:'다시 준비 필요',
              disposed:'종료'})[telemetry.graphicsPreparation.stage]} · {(telemetry.graphicsPreparation.elapsedMs/1000).toFixed(1)}초{telemetry.graphicsPreparation.completedPrograms!==null&&telemetry.graphicsPreparation.totalPrograms>0?` · ${telemetry.graphicsPreparation.completedPrograms}/${telemetry.graphicsPreparation.totalPrograms} 프로그램`:''}</p>}<button ref={launch} className="primary-button training-launch"
                disabled={telemetry.graphicsReady===false} onClick={()=>{if(runtime.current?.simulation.exposure.death)runtime.current.retryTactical();resume();}}><Play size={17}
                  fill="currentColor"/>{telemetry.graphicsReady===false?'훈련 그래픽 준비 중…':death?'같은 맵에서 즉시 재시도':started?'훈련 계속하기':'클릭하여 훈련 시작'}</button>{error&&telemetry.graphicsReady===false&&<button className="secondary-button"
                    onClick={()=>{setError('');
                      runtime.current?.prepareGraphics();}}>그래픽 다시 준비</button>}<small>마우스가 잠깁니다. <kbd>Esc</kbd>로 해제할 수 있습니다.</small></div>{!challenge&&!options.clutch&&!options.site&&!options.smoke&&!options.deathmatch&&<MovementPracticePanel settings={settings}
                        snapshot={telemetry.movementPractice??null} onSettings={update} onAction={action=>{runtime.current?.performMovementAction(action);}}
                          onBuildGhost={()=>{void runtime.current?.prepareMovementGhost();}} onReview={()=>setReview(runtime.current?.replaySnapshot()??null)} ghostStatus={telemetry.ghostStatus}
                            ghostError={telemetry.ghostError}
                              ghost={runtime.current?.getMovementGhost()??null}/>}{review&&<Suspense fallback={<p role="status">이동 시도 검토를 준비합니다…</p>}><ReplayViewer recording={review}
                                initialTime={telemetry.movementPractice?.last?.startTime??0} initialCamera="third-person" onClose={()=>setReview(null)}/></Suspense>}
                                {!fixed&&!options.listen&&!options.clutch&&!options.site&&!options.smoke&&!options.deathmatch&&<details className="pause-settings"
                                  open={mode==='free'}><summary>무기 선택 · 표적 설정</summary><PracticeControls free={mode==='free'} onResetTargets={()=>runtime.current?.resetTargets()}
                                    onResetStats={()=>runtime.current?.resetStatistics()}/></details>}<details className="pause-settings"><summary>환경 설정 · 조작·감도·화면·사운드</summary><SettingsPanel/></details><button className="secondary-button"
                                      onClick={()=>{if(runtime.current?.simulation.exposure.death)runtime.current.retryTactical();
                                        resume(true);}}>전체화면 · 키 잠금으로 시작</button><p className="field-note">Ctrl+W 차단은 브라우저·운영체제에 따라 제한됩니다.</p><div className="pause-actions"><button className="hud-inspect-toggle"
                                          onClick={()=>setInspectHud(true)}>훈련 정보 살펴보기</button><button onClick={saveDiagnostics}>입력 처리 진단 저장</button><button onClick={()=>runtime.current?.finish()}><RotateCcw size={14}/> 훈련 종료 · 기록 저장</button><button onClick={menu}><LogOut size={14}/> 저장 없이 나가기</button></div><LegalNotice/></div>}</div>}
    </>}
  </main>;
}

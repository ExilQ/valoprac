import {NumberInput} from '../components/utility/NumberInput';
import {GraphicsBenchmark,GraphicsDiagnostics,GraphicsQuality} from './GraphicsQuality';
import {SettingsFile} from './SettingsFile';
import {useHasMouse} from '../app/inputDevice';
import {useWelcome} from '../app/welcome';
import {useEffect,useId,useRef,useState,useSyncExternalStore} from 'react';
import {Monitor,Search,RotateCcw,Maximize,Volume2,SlidersHorizontal,Gauge,Music} from 'lucide-react';
import {MusicOptions} from './music/MusicControl';
import {rotationCounts} from '../engine/input/zoomSensitivity';
import {sensitivityUnits} from '../engine/input/sensitivity';
import {useApp} from '../app/store';
import {DEFAULT_SETTINGS,upgradeEliminationRule} from '../config/settings';
import {formatPhysicsReadout,resolveMovementPhysics} from '../config/movement';
import type {HudView,Settings} from '../engine/types';
import {HUD_VIEWS} from './hudView';
import {FootstepSettings} from './FootstepSettings';
import {ArenaPatternSettings} from './ArenaPatternSettings';
import {SensitivityConversion} from './SensitivityConversion';
import {ValorantSettingsImport} from './ValorantSettingsImport';
import {CrosshairDesigner} from './CrosshairDesigner';
import {MovementPhysicsSettings,movementPhysicsLabel} from './MovementPhysicsSettings';
import {AdvancedSettings} from './AdvancedSettings';
import {Tabs} from '../components/utility/Controls';
import {ThemeSelector} from './theme/ThemeSelector';
import {LanguageSelect} from '../i18n/LanguageSelect';
import {FLASH_VIEWS,loadFlashView,storeFlashView,type FlashView} from '../config/flashView';
import {loadEnemyHighlight,storeEnemyHighlight,type EnemyHighlight} from '../config/enemyHighlight';
import {translateText} from '../i18n/locale';
import {navigate,shouldNavigateLocally,TAB_PATHS} from '../app/navigation';
import {onSettingRequest,searchSettings,takeRequestedSetting,SETTINGS_TAB_LABELS as TABS,type SettingsEntry,type SettingsTab} from './settingsIndex';
import {useStored} from './useStored';
import './settingsUtility.css';

export type {SettingsTab} from './settingsIndex';
const SETTINGS_TABS=Object.entries(TABS).map(([id,label])=>({id:id as SettingsTab,label}));
const compactSettingsQuery='(max-width: 680px)';
function subscribeToCompactSettings(onChange:()=>void) {
 const media=window.matchMedia(compactSettingsQuery);
 media.addEventListener('change',onChange);
 return ()=>media.removeEventListener('change',onChange);
}
function isCompactSettings() {
 return window.matchMedia(compactSettingsQuery).matches;
}
function desktopSettings() {
 return false;
}
const DESCRIPTIONS:Record<SettingsTab,string>={
 sensitivity:'마우스 감도와 정조준 배율을 맞추고, 다른 게임의 감도를 옮겨 옵니다.',
 crosshair:'표적을 가리지 않는 조준선을 만들고 프로필로 보관합니다.',
 controls:'키를 지정하고 정조준·앉기·스코프를 누르는 방식을 정합니다.',
 graphics:'화면 비율, 프레임, 품질과 적·배경이 보이는 방식을 정합니다.',
 hud:'훈련 중 화면에 띄울 정보를 고릅니다. 조준선과 표적 판정에는 영향이 없습니다.',
 audio:'발사·발소리·확인음·음악의 균형을 맞춥니다.',
 rules:'이동 물리와 발소리 누적, 훈련의 무작위성을 정합니다.',
 general:'화면 테마와 데이터 보관, 문제를 살필 때 쓰는 진단입니다.'
};
type NumericKeys={ [K in keyof Settings]:Settings[K] extends number?K:never }[keyof Settings];
type BooleanKeys={ [K in keyof Settings]:Settings[K] extends boolean?K:never }[keyof Settings];

function tabFromLocation():SettingsTab|null{
 const id=typeof window==='undefined'?'':window.location.hash.slice(1);
 return Object.hasOwn(TABS,id)?id as SettingsTab:null;
}
/** Opens what hides the control a search result names, scrolls to it and focuses it. */
function revealSetting(panel:HTMLElement,label:string){
 const wanted=[label,translateText(label)],names='label,h3,h4,legend,summary,button,.toggle-field>span,.practice-toggle>span,.range-field>span';
 const found=[...panel.querySelectorAll<HTMLElement>(names)].find(element=>wanted.some(text=>element.textContent?.trim().startsWith(text)));
 if(!found)return;
 for(let box=found.closest('details');box;box=box.parentElement?.closest('details')??null)box.open=true;
 const field=found.closest<HTMLElement>('label,.settings-number-field')??found;
 const input=found.matches('button,summary')?found:field.querySelector<HTMLElement>('input,select')??(field instanceof HTMLLabelElement?field.control:null);
 field.scrollIntoView({block:'center'});
 input?.focus({preventScroll:true});
 field.classList.add('settings-found');
 setTimeout(()=>field.classList.remove('settings-found'),1800);
}

/** Interface structure only; all controls retain the existing settings store. `routed` (the settings
 * page, not the pause menu) keeps the open tab in the address. */
export function SettingsPanel({initialTab='sensitivity',routed=false}:{initialTab?:SettingsTab;routed?:boolean}){
 const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings),setAppTab=useApp(x=>x.setTab),mouse=useHasMouse();
 const [tab,setTab]=useState<SettingsTab>(()=>routed?tabFromLocation()??initialTab:initialTab),[reset,setReset]=useState(false),[message,setMessage]=useState('');
 const [query,setQuery]=useState(''),[target,setTarget]=useState<SettingsEntry|null>(null),panel=useRef<HTMLDivElement>(null);
 const results=searchSettings(query,translateText);
 const [flashView,setFlashView]=useStored<FlashView>(loadFlashView);
 const [enemyHighlight,setEnemyHighlight]=useStored<EnemyHighlight>(loadEnemyHighlight);
 const id=useId(),physics=resolveMovementPhysics(s),units=sensitivityUnits(s.sensitivity,s.dpi,s.degreesPerCount);
 const select=(next:SettingsTab)=>{setTab(next);if(routed)navigate(TAB_PATHS.settings+'#'+next,true);};
 const openResult=(entry:SettingsEntry)=>{setQuery('');select(entry.tab);setTarget(entry);};
 useEffect(()=>{if(!target)return;if(panel.current)revealSetting(panel.current,target.label);setTarget(null);},[target]);
 useEffect(()=>{if(!routed)return;const sync=()=>setTab(tabFromLocation()??'sensitivity');window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);},[routed]);
 useEffect(()=>{if(!routed)return;const show=()=>{const entry=takeRequestedSetting();if(entry)openResult(entry);};show();return onSettingRequest(show);},[routed]);
 const changeNumber=(key:NumericKeys,value:number)=>{if(Number.isFinite(value))update({[key]:value,...(key==='renderScale'?{autoGraphics:false}:{})});};
 const number=(key:NumericKeys,label:string,min:number,max:number,step:number,suffix='')=><div className="range-field settings-number-field">
  {/* 13.67: the value shows once, in the number box; the unit sits beside it. */}
  <div className="settings-field-heading"><label htmlFor={`${id}-${key}`}>{label}</label></div>
  <div className={`settings-control-pair${suffix?' has-unit':''}`}><input id={`${id}-${key}`} aria-label={label} type="range" min={min} max={max} step={step} value={s[key]} onChange={e=>changeNumber(key,+e.target.value)}/>
   <NumberInput className="settings-value-input" label={`${label} 값`} min={min} max={max} step={step} value={s[key]} onValue={n=>changeNumber(key,n)}/>
   {suffix&&<span className="settings-value-unit">{suffix}</span>}</div>
 </div>;
 const toggle=(key:BooleanKeys,label:string)=><label className="toggle-field"><span>{label}</span><input type="checkbox" checked={s[key]} onChange={e=>update({[key]:e.target.checked})}/><i aria-hidden="true"/></label>;
 const compact=useSyncExternalStore(subscribeToCompactSettings,isCompactSettings,desktopSettings);
 return <div className="settings-view precision-settings">
  <header className="view-title settings-page-heading"><div><h1>설정</h1><p>변경한 설정은 자동 저장되며 훈련에 바로 적용됩니다.</p></div><span className="settings-save-status"><span aria-hidden="true"/>자동 저장</span></header>
  <div className="settings-search" role="search">
   <label htmlFor={`${id}-search`}><Search size={16} aria-hidden="true"/><span>설정 찾기</span></label>
   <input id={`${id}-search`} type="search" value={query} autoComplete="off" placeholder="예: 정조준, 프레임, 앉기" onChange={e=>setQuery(e.target.value)}
    onKeyDown={e=>{if(e.key==='Enter'&&results[0])openResult(results[0]);}}/>
   {query.trim()&&<div className="settings-search-results" role="status">{results.length?<ul>{results.map(entry=><li key={entry.tab+entry.label}>
    <button type="button" onClick={()=>openResult(entry)}><span>{entry.label}</span><small>{TABS[entry.tab]}</small></button></li>)}</ul>
    :<p>맞는 설정이 없습니다. 표적·봇·탄약은 훈련 화면의 훈련 조건에서 바꿉니다.</p>}</div>}
  </div>
  <div className="settings-layout">
   <Tabs items={SETTINGS_TABS} value={tab} onChange={select} label="설정 분류"
    prefix="settings-tab" className="settings-tabs" orientation={compact?'horizontal':'vertical'}/>
   <div role="tabpanel" ref={panel} id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`} className="settings-tab-content" tabIndex={0}>
    <header className="settings-section-heading"><h2>{TABS[tab]}</h2><p>{DESCRIPTIONS[tab]}</p></header>
    {tab==='sensitivity'&&<><div className="settings-grid"><section className="settings-card"><h3><Gauge size={18}/> 기본 감도</h3>
     {number('sensitivity','마우스 감도',.01,5,.01)}{number('dpi','마우스 해상도',100,32000,100)}
     <p className="field-note">발로란트 게임 감도를 그대로 입력하세요. 기본 계수는 0.07입니다. 실제 이동감은 브라우저와 마우스 환경에 따라 달라질 수 있습니다.</p>
     <details className="settings-disclosure"><summary>고급 입력 보정</summary>{number('degreesPerCount','감도 계수',.005,.3,.005,'도/카운트')}<p className="field-note">다른 입력 보정이 필요한 경우에만 변경하세요.</p></details>
     {routed&&<p className="field-note">어떤 감도가 맞는지 모르겠다면 <a href={TAB_PATHS.aim+'#explore'} onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();setAppTab('aim','explore');}}}>감도 연구실에서 비교해 보세요</a></p>}
    </section><section className="settings-card settings-rotation-summary"><h3>회전 기준</h3><div className="settings-calibration-values"><div><span>현재 감도 × 입력 DPI · eDPI</span><strong>{units.edpi?.toFixed(1)??'—'}</strong></div><div><span>입력한 DPI로 계산한 회전 거리 추정</span><strong>{units.cm360?.toFixed(1)??'—'}<small>센티미터</small></strong></div></div><div className="rotation-counts" aria-label="360도 회전 입력 카운트">{[[1,'비조준'],[1.25,'소총 1.25배'],[2.5,'스코프 2.5배'],[5,'스코프 5배']].map(([zoom,label])=><div className="setting-readout" key={zoom}><span>{label} · 360°</span><strong>{Math.round(rotationCounts(s,+zoom)??0).toLocaleString('ko-KR')}<small>카운트</small></strong></div>)}<p className="field-note">전달된 마우스 델타와 현재 감도·배율로 계산합니다. 실제 센서 카운트나 원시 입력 경로를 측정한 값은 아닙니다.</p></div></section></div><AdvancedSettings section="sensitivity"/>
     <SensitivityConversion settings={s} update={update}/><ValorantSettingsImport settings={s} update={update}/></>}
    {tab==='crosshair'&&<CrosshairDesigner settings={s} update={update}/>}
    {tab==='controls'&&<AdvancedSettings section="bindings"/>}
    {tab==='graphics'&&<><div className="settings-grid"><section className="settings-card"><h3><Monitor size={18}/> 화면</h3><button className="secondary-button" onClick={()=>{const action=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
      if(!action){setMessage('전체 화면을 지원하지 않는 브라우저입니다.');
      return;}
      void action.catch(()=>setMessage('전체 화면 전환을 허용하지 않았습니다.'));}}><Maximize size={15}/> 전체 화면 전환</button>
     <label className="practice-select">화면 비율<select aria-label="화면 비율" value={s.aspectRatio} onChange={e=>update({aspectRatio:e.target.value as Settings['aspectRatio']})}><option value="native">창 크기 그대로</option><option value="16:9">16:9</option><option value="4:3">4:3</option></select></label>{s.aspectRatio!=='native'&&<label className="practice-select">비율 맞춤<select aria-label="비율 맞춤" value={s.aspectFit} onChange={e=>update({aspectFit:e.target.value as Settings['aspectFit']})}><option value="letterbox">검은 여백 (발로란트식)</option><option value="stretch">가로로 늘이기</option></select></label>}{s.aspectRatio!=='native'&&<p className="field-note">16:9 기준 시야 높이를 유지합니다. 4:3은 좌우가 조금 덜 보이고, 늘이기를 고르면 표적이 가로로 넓어 보입니다. 감도와 판정은 바뀌지 않습니다.</p>}
     {number('fov','수평 시야각',60,120,1,'도')}{number('renderScale','렌더링 배율',.5,1.5,.05)}{toggle('antialias','윤곽선 부드럽게')}
     <p className="field-note">해상도는 브라우저 창 크기를 따릅니다. 렌더링 배율은 입체 화면의 선명함과 그래픽 부하를 조절합니다.</p></section>
     <section className="settings-card"><h3>프레임</h3><label className="practice-select">최대 렌더링 프레임<select aria-label="최대 렌더링 프레임" value={s.frameLimit} onChange={e=>update({frameLimit:+e.target.value})}>{[0,60,120,144,165,240].map(n=><option value={n} key={n}>{n?`초당 ${n}프레임`:'제한 없음'}</option>)}</select></label>
     {toggle('framePacing','GPU 대기 프레임 줄이기')}{toggle('dynamicResolution','GPU 시간에 맞춘 동적 해상도')}{toggle('autoGraphics','소프트웨어·내장 그래픽 감지 시 낮음 자동 적용')}
     <p className="field-note">프레임 제한과 관계없이 시뮬레이션은 초당 120회 연산합니다. 프레임 설정은 실측 성능을 보장하지 않습니다.</p>
     <details className="settings-disclosure"><summary>프레임 옵션 설명</summary>
      <p className="field-note">GPU 대기 프레임 줄이기는 GPU가 앞 프레임을 끝내지 못했을 때 한 프레임을 건너뛰어 다음 화면이 더 최신 입력으로 그려지게 합니다. 동적 해상도는 낮음부터 최고 품질까지 GPU 시간이 모니터 주사율을 따라가지 못할 때만 해상도를 낮춥니다.</p>
      <p className="field-note">브라우저가 제공하는 그래픽 이름으로 추정합니다. 실제 성능 측정과 다를 수 있으며, 품질을 직접 선택하면 자동 적용을 끕니다.</p></details></section></div>
     <div className="advanced-settings"><GraphicsQuality/></div>
     <div className="settings-subsection-label"><h3>적과 배경</h3></div><section className="settings-card"><h3>적 강조 색</h3><label className="practice-select">적 윤곽 강조<select aria-label="적 윤곽 강조 색" value={enemyHighlight} onChange={e=>{const next=e.target.value as EnemyHighlight;
      setEnemyHighlight(next);
      storeEnemyHighlight(next);}}><option value="red">빨강</option><option value="yellow">노랑 (색각 보조)</option><option value="purple">보라 (색각 보조)</option><option value="off">끄기</option></select></label><p className="field-note">표적 가장자리에 옅은 윤곽 빛을 더해 밝은 벽 앞에서도 잘 보이게 합니다. 판정과 표적 크기는 바뀌지 않습니다.</p></section><ArenaPatternSettings/>
     <section className="settings-card"><h3>눈 보호</h3><label className="practice-select">섬광 표시<select aria-label="섬광 표시" value={flashView} onChange={e=>{const next=e.target.value as FlashView;
      setFlashView(next);
      storeFlashView(next);}}>{(Object.keys(FLASH_VIEWS) as FlashView[]).map(view=><option key={view} value={view}>{FLASH_VIEWS[view]}</option>)}</select></label>
      <p className="field-note">연막과 섬광 훈련에서 눈이 부실 때 화면이 밝아질지 어두워질지 고릅니다. 가려지는 정도와 시간은 같습니다. 섬광은 한 라운드에 한 번만 터집니다.</p></section>
     <div className="settings-subsection-label"><h3>성능 확인</h3></div><div className="settings-grid"><GraphicsDiagnostics/><GraphicsBenchmark/></div></>}
    {tab==='hud'&&<div className="settings-grid"><section className="settings-card"><h3><SlidersHorizontal size={18}/> 화면 구성</h3>
     <div className="hud-view-options" role="radiogroup" aria-label="화면 구성">{(Object.keys(HUD_VIEWS) as HudView[]).map(view=><label key={view}>
      <input type="radio" name={`${id}-hud-view`} checked={s.hudView===view} onChange={()=>update({hudView:view})}/>
      <span><b>{HUD_VIEWS[view].label}</b><small>{HUD_VIEWS[view].note}</small></span></label>)}</div>
     {number('hudScale','훈련 정보 크기',.75,1.25,.05,'배')}{toggle('showHeadshotConfirmation','명중·헤드샷 확인 표시')}</section>
     <section className="settings-card"><h3>직접 선택할 정보</h3>{s.hudView!=='custom'&&<p className="field-note">화면 구성에서 직접 선택을 고르면 바꿀 수 있습니다.</p>}
     <fieldset className="hud-switches" disabled={s.hudView!=='custom'} aria-label="직접 선택할 정보">
     {toggle('practiceHud','자유 훈련 사격 통계 표시')}{toggle('brakingHud','속도와 제동 피드백 표시')}
     {toggle('footstepHud','발소리 누적 게이지 표시')}{toggle('soundMinimap','실제 소리 청취 반경 지도 표시')}
     {toggle('showControlHints','하단 조작 도움말 표시')}{toggle('showPerformance','프레임 성능 표시')}</fieldset>
     <p className="field-note">게이지와 지도는 봇의 청각 판정을 바꾸지 않습니다.</p></section></div>}
    {tab==='audio'&&<><div className="settings-grid"><section className="settings-card"><h3><Volume2 size={18}/> 사운드 균형</h3>
     {number('volume','전체 음량',0,1,.05)}{number('interfaceVolume','인터페이스 음량',0,1,.05)}{number('footstepVolume','발소리 음량',0,1,.05)}
     <p className="field-note">버튼을 누른 이후 소리가 활성화됩니다. 음량은 듣는 소리만 조절하며 봇의 청각 판정에는 영향을 주지 않습니다.</p></section>
     <section className="settings-card"><h3><Music size={18}/> 메뉴 음악</h3><MusicOptions/></section></div>
     <details className="settings-advanced"><summary>무기별 음량과 사용자 음원</summary><AdvancedSettings section="audio"/></details></>}
    {tab==='rules'&&<><div className="settings-grid"><MovementPhysicsSettings/>
     <section className="settings-card"><h3>재현 가능한 훈련</h3>{toggle('randomSeed','훈련마다 새 시드 사용')}<label className="number-field">훈련 난수 시드<NumberInput label="훈련 난수 시드" min={1} max={2147483647} disabled={s.randomSeed} value={s.seed} onValue={seed=>update({seed})}/></label><p className="field-note">켜 두면 훈련마다 봇 움직임과 산포가 달라집니다. 끄면 같은 시드와 동일한 입력이 같은 산포와 배치를 만듭니다. 도전 링크와 연습 과제는 정해진 시드를 씁니다.</p></section></div>
     <FootstepSettings/>
     <details className="settings-disclosure"><summary>현재 이동 모델의 보정 수치</summary><div className="setting-readout"><span>현재 이동 물리엔진</span><strong>{movementPhysicsLabel(s)}</strong></div><div className="mechanics-values"><span>기본 지상 속도 <b>{formatPhysicsReadout(physics.maxSpeed)} 미터/초</b></span><span>{s.movementPhysics==='counterStrike'?'지상 가속 계수':'지상 가속도'} <b>{formatPhysicsReadout(physics.groundAcceleration)}{s.movementPhysics==='counterStrike'?'':' 미터/초²'}</b></span><span>마찰 계수 <b>{formatPhysicsReadout(physics.friction)} /초</b></span><span>공중 가속 {s.movementPhysics==='counterStrike'?'계수':''} <b>{formatPhysicsReadout(physics.airAcceleration)}{s.movementPhysics==='counterStrike'?'':' 미터/초²'}</b></span><span>중력 <b>{formatPhysicsReadout(physics.gravity)} 미터/초²</b></span><span>점프 충격 속도 <b>{formatPhysicsReadout(physics.jumpImpulse)} 미터/초</b></span><span>실제 점프 입력 창 <b>{Math.round((physics.jumpBufferSeconds??0)*1000)}밀리초</b></span><span>정확도 속도 기준 <b>{formatPhysicsReadout(physics.accuracyVelocityThreshold)} 미터/초</b></span></div><p className="field-note">독립 보정 모델이며 실제 게임의 비공개 상수와 동일함을 뜻하지 않습니다. 무기·걷기·앉기 조건은 최종 속도에, 연사·착지 오차는 사격에 별도로 적용됩니다.</p></details></>}
    {tab==='general'&&<div className="settings-grid"><section className="settings-card settings-theme-card"><h3>화면 테마</h3><ThemeSelector/></section>
     {/* 13.70: on a phone the language picker lives here, not in the top bar. */}
     <section className="settings-card settings-language-card"><h3>언어 · Language</h3><LanguageSelect/><p className="field-note">화면과 안내 글의 언어입니다. 훈련 기록과 설정은 그대로입니다.</p></section>
     <section className="settings-card"><h3>데이터 보관</h3><p className="field-note">설정과 훈련 기록은 이 브라우저에 저장됩니다. <a href="/statistics.html">훈련 기록</a>에서 구글 계정을 연동하면 다른 컴퓨터와 같게 유지됩니다.</p>
      <SettingsFile/>
      <div className="setting-readout"><span>현재 훈련 엔진</span><strong>브라우저 입체 렌더링</strong></div></section>
     <section className="settings-card"><h3>첫 방문 안내</h3><p className="field-note">감도를 맞추고 1분 체험을 한 뒤 다음 훈련을 추천받는 세 단계 안내입니다.</p>
      {routed&&mouse?<button type="button" className="secondary-button" onClick={()=>{useWelcome.getState().reopen();setAppTab('training');}}>안내 다시 보기</button>
       :<p className="field-note">{mouse?'훈련을 마친 뒤 설정 메뉴에서 다시 볼 수 있습니다.':'마우스가 있는 컴퓨터에서 다시 볼 수 있습니다.'}</p>}</section>
     <section className="settings-card"><h3>선택형 진단</h3>{toggle('inputDiagnostics','입력 진단 표시')}{toggle('physicsDiagnostics','이동 물리 진단 표시')}{toggle('botDiagnostics','개발자용 봇 조준 진단')}{toggle('engineProfiler','엔진 단계별 시간 표시')}
      <p className="field-note">진단에는 실제 속도와 처리 시간이 표시됩니다. 운영체제 가속, 센서 주파수나 입력부터 화면까지의 지연을 직접 측정한 값은 아닙니다.</p>
      <p className="field-note">엔진 단계별 시간은 물리, 렌더 준비, 그리기 제출, GPU 시간을 나눠 보여 줍니다. GPU 시간은 브라우저가 지원할 때만 표시됩니다.</p></section></div>}
   </div>
  </div>
  {message&&<p className="inline-notice" role="status">{message}</p>}
  <div className="settings-reset">{reset?<><span>테마를 제외한 훈련 설정을 기본값으로 되돌릴까요?</span><button className="settings-reset-confirm" onClick={()=>{update(upgradeEliminationRule(DEFAULT_SETTINGS));
    setReset(false);}}>초기화</button><button onClick={()=>setReset(false)}>취소</button></>:<button onClick={()=>setReset(true)}><RotateCcw size={14}/> 기본 설정으로 되돌리기</button>}</div>
 </div>;
}

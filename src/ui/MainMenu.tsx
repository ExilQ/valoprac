import {NumberInput} from '../components/utility/NumberInput';
import {ChallengeInvite} from './ChallengeCard';
import {DailyCard} from './DailyTraining';
import {useRanking} from '../ranking/useRanking';
import {ReportNotice} from './ReportNotice';
import {lazy,Suspense,useEffect,useState} from 'react';
import {TAB_PATHS,shouldNavigateLocally} from '../app/navigation';
import {localeTag} from '../i18n/locale';
import {SearchIntroduction} from './SearchIntroduction';
import {TacticalControls} from './TacticalControls';
import {HoldChoices} from './HoldSetup';
import {TacticalMapSelection} from './TacticalMapSelection';
import {isFundamental,picksTacticalMap,selectedTraining,trainingChoice} from '../app/trainingNavigation';
import {Play,ArrowUpRight,ChevronDown,Infinity,Timer,MoveHorizontal,Activity,ScanLine,Layers3,Crosshair,Eye,EyeOff,Flame,Repeat,Swords,
 Target,Ear,SlidersHorizontal,ZoomIn,Gauge,Users,Cloud,Flag,Trophy} from 'lucide-react';
import {useApp} from '../app/store';
import {GameStage} from '../components/LazyGameStage';
import {MapPicture} from './MapPicture';
import {TrainingMapPlan} from './TrainingMapPlan';
import {PracticeControls} from './PracticeControls';
import {ALL_WEAPONS} from '../config/weapons';
import {DRILL_LABELS} from '../training/modes/TapDrill';
import {TrainingViews} from './TrainingViews';
import {trainingTitle,trainingDescription,trainingTimed,trainingMapTitle} from './trainingPresentation';
import {PEEK_ZONE_SUMMARY,activeAngleCount} from '../engine/tactical/peekZoneSummary';
import type {Drill,PeekScenario} from '../engine/types';
import type {ExerciseKind} from '../training/exercises/types';
import './homeUtility.css';
import './trainingBrief.css';
export const trainingStartLabel=trainingTitle;
const NAVIGATION_KEY='valoprac-training-navigation-open';
const ExerciseSetup=lazy(()=>import('./ExerciseTraining').then(m=>({default:m.ExerciseSetup})));
const SkillTestSetup=lazy(()=>import('./SkillTestPanel').then(m=>({default:m.SkillTestSetup})));
const TodayChallenge=lazy(()=>import('./TodayChallenge').then(m=>({default:m.TodayChallenge})));
const WeaponTaskSetup=lazy(()=>import('./WeaponTaskPanel').then(m=>({default:m.WeaponTaskSetup})));
const ListenSetup=lazy(()=>import('./ListenSetup').then(m=>({default:m.ListenSetup})));
const ClutchSetup=lazy(()=>import('./ClutchTraining').then(m=>({default:m.ClutchSetup})));
const SmokeSetup=lazy(()=>import('./SmokeTraining').then(m=>({default:m.SmokeSetup})));
const SiteSetup=lazy(()=>import('./SiteTraining').then(m=>({default:m.SiteSetup})));
const MovementToolSetup=lazy(()=>import('./MovementToolSetup').then(m=>({default:m.MovementToolSetup})));
/** Entries with their own setup instead of the shared task panel. */
type PanelId=ExerciseKind|'challenge'|'movement'|'listen'|'skill-test'|'weapon-task'|'clutch'|'site'|'smoke';
/** 13.28: every training, grouped by what it trains. An entry is listed once. */
const TRAINING_ROWS=[
 {id:'free',name:'자유 훈련장',desc:'시간 제한 없는 기본기 연습',category:'조준과 사격',Icon:Infinity},
 {id:'challenge',name:'오늘의 도전',desc:'모두 같은 1분 과제로 순위 겨루기',category:'조준과 사격',Icon:Trophy},
 {id:'skill-test',name:'실력 측정',desc:'같은 조건으로 여섯 가지 기술 재기',category:'조준과 사격',Icon:Gauge},
 {id:'weapon-task',name:'무기별 과제',desc:'저격총, 소총, 권총, 근거리 무기의 핵심 기술',category:'조준과 사격',Icon:Crosshair},
 {id:'warmup',name:'1분 워밍업',desc:'지나가는 표적 빠르게 제거',category:'조준과 사격',Icon:Flame},
 {id:'timed',name:'시간제 훈련',desc:'첫 발 정밀도와 표적 추적',category:'조준과 사격',Icon:Timer},
 {id:'spray',name:'반동 연습',desc:'연사 탄착군과 보정 궤적',category:'조준과 사격',Icon:Activity},
 {id:'fd-flick',name:'플릭 광장',desc:'사방의 적을 큰 각도로 끊어 치기',category:'조준과 사격',Icon:Crosshair},
 {id:'fd-micro',name:'미세조정 레인',desc:'먼 거리의 작은 머리 맞히기',category:'조준과 사격',Icon:ZoomIn},
 {id:'tactical',name:'각체크·피킹',desc:'엄폐와 노출을 이용한 각 분리',category:'각과 교전',Icon:ScanLine},
 {id:'fd-angles',name:'각 체크 정원',desc:'일곱 각을 하나씩 확인하기',category:'각과 교전',Icon:ScanLine},
 {id:'fd-preaim',name:'프리에임 회랑',desc:'모서리 전에 조준점 맞춰 두기',category:'각과 교전',Icon:Crosshair},
 {id:'vertical',name:'수직 각체크 훈련',desc:'계단과 고저차의 머리 높이',category:'각과 교전',Icon:Layers3},
 {id:'mixed',name:'복합 전술 훈련',desc:'고저차와 여러 진입로를 한 번에',category:'각과 교전',Icon:Layers3},
 {id:'hold',name:'대기샷 훈련',desc:'각을 잡고 나오는 봇 먼저 쏘기',category:'각과 교전',Icon:Target},
 {id:'clutch',name:'클러치 훈련',desc:'혼자서 봇 2~4명을 한 명씩 잡기',category:'각과 교전',Icon:Users},
 {id:'site',name:'거점 훈련',desc:'들어오는 봇 막기 · 빼앗긴 거점 되찾기',category:'각과 교전',Icon:Flag},
 {id:'smoke',name:'연막과 섬광 훈련',desc:'연막 가장자리와 섬광 뒤의 교전',category:'각과 교전',Icon:Cloud},
 {id:'listen',name:'소리로 위치 맞히기',desc:'벽 너머 소리의 방향·거리·층',category:'각과 교전',Icon:Ear},
 {id:'exposure',name:'노출 반응',desc:'잠깐 나타나는 표적 맞히기',category:'각과 교전',Icon:Eye},
 {id:'flash',name:'플래시 회피',desc:'신호를 보고 시야 돌리기',category:'각과 교전',Icon:EyeOff},
 {id:'wallbang',name:'월샷 훈련',desc:'재질과 두께에 따른 관통',category:'각과 교전',Icon:Crosshair},
 {id:'braking',name:'톡브레이킹 훈련',desc:'이동 · 제동 · 발사 타이밍',category:'이동',Icon:MoveHorizontal},
 {id:'bunny',name:'버니합 훈련',desc:'착지 입력과 공중 관성',category:'이동',Icon:MoveHorizontal},
 {id:'movement',name:'이동 반복 연습',desc:'위치 저장 · 복원 · 고스트 비교',category:'이동',Icon:Repeat}
] as const;
type RowId=(typeof TRAINING_ROWS)[number]['id'];
const CATEGORIES=['조준과 사격','각과 교전','이동'] as const;
const PANELS:ReadonlySet<RowId>=new Set<PanelId>(['warmup','exposure','flash','movement','listen','skill-test','challenge','weapon-task','clutch','site','smoke']);
const isPanel=(id:RowId):id is PanelId=>PANELS.has(id);
const BRAKING_DRILLS:readonly Drill[]=['tapAD','tapDA','release','wide','repeat','stopMoving','moving'];

export function MainMenu(){
 const mode=useApp(s=>s.mode),weapon=useApp(s=>s.weapon),setMode=useApp(s=>s.setMode),start=useApp(s=>s.start),s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings),setTab=useApp(x=>x.setTab),history=useApp(s=>s.history);
 const [navigationOpen,setNavigationOpen]=useState(()=>{try{return localStorage.getItem(NAVIGATION_KEY)!=='false';}catch{return true;}});
 const [previewOpen,setPreviewOpen]=useState(false);
 const selection=selectedTraining(mode,s),tactical=picksTacticalMap(selection),timed=trainingTimed(mode,s),recent=history.find(h=>h.mode===mode&&!h.listen),title=trainingTitle(mode,s);
 const [panel,setPanel]=useState<PanelId|null>(()=>useRanking.getState().shown?'challenge':null),startSession=useApp(x=>x.startSession);
 // 13.49: the chat can ask for the challenge while this page is open.
 const challengeShown=useRanking(x=>x.shown);
 useEffect(()=>{if(challengeShown)setPanel('challenge');},[challengeShown]);
 const current:RowId|'duel'=panel??selection,currentName=TRAINING_ROWS.find(row=>row.id===current)?.name??title;
 const chooseTraining=(id:RowId)=>{
  useRanking.setState({shown:id==='challenge'});
  if(isPanel(id)){setPanel(id);return;}
  setPanel(null);
  const choice=trainingChoice(id);setMode(choice.mode);update(choice.settings);
 };
 // Range tasks and the four fundamentals courses have no armed defenders to configure.
 const hasDefenders=mode==='free'&&selection!=='free'&&!isFundamental(selection);

 const chooseSector=(scenario:PeekScenario)=>update({peekScenario:scenario,targetCount:Math.min(12,activeAngleCount(scenario)),eliminationRule:'damage',analysisWall:false});
 return <section className="training-home precision-home">
  <header className="utility-page-heading"><h1>훈련</h1></header>
  <DailyCard/>
  <ReportNotice/>
  <TrainingViews current="training"/>
  <ChallengeInvite/>
  <div className="home-workspace utility-training-workspace">
   <section className="mode-section utility-mode-section">
    <label className="utility-mobile-mode">
     <span id="mobile-training-mode-label">훈련 종류</span>
     <select aria-labelledby="mobile-training-mode-label" name="training-mode" value={current} onChange={event=>chooseTraining(event.target.value as RowId)}>
      {current==='duel'&&<option value="duel">1:1 봇 결투</option>}
      {CATEGORIES.map(category=><optgroup key={category} label={category}>
       {TRAINING_ROWS.filter(row=>row.category===category).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
      </optgroup>)}
     </select>
    </label>
    <details className="training-navigation utility-mode-disclosure" open={navigationOpen} onToggle={event=>{const open=event.currentTarget.open;
      if(open===navigationOpen)return;
      setNavigationOpen(open);
      try{localStorage.setItem(NAVIGATION_KEY,String(open));}catch{/* Local persistence is optional. */}}}>
     <summary className="training-navigation-toggle"><span>훈련 종류</span><span className="training-navigation-current">{currentName}</span><ChevronDown size={15} aria-hidden="true"/></summary>
     <div className="mode-grid utility-mode-list" role="group" aria-label="훈련 종류 선택">{CATEGORIES.map(category=><div className="utility-mode-group" key={category}><p className="utility-group-label">{category}</p>{TRAINING_ROWS.filter(row=>row.category===category).map(row=><button key={row.id} aria-pressed={current===row.id} className={`mode-card ${current===row.id?'selected':''}`} onClick={()=>chooseTraining(row.id)}><row.Icon size={17} strokeWidth={1.5} className="mode-icon"/><span className="mode-copy"><strong>{row.name}</strong><span>{row.desc}</span></span></button>)}
       {category==='각과 교전'&&<a className={`mode-card ${current==='duel'?'selected':''}`} href={TAB_PATHS.versus} onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();setTab('versus');}}}>
        <Swords size={17} strokeWidth={1.5} className="mode-icon"/><span className="mode-copy"><strong>1:1 봇 결투</strong><span>1:1 대결 화면에서 시작</span></span><ArrowUpRight size={13} aria-hidden="true"/></a>}</div>)}
     </div>
    </details>
   </section>
   <div className="utility-session-container"><div className="utility-session-column">
    {panel?<div className="training-panel-slot"><Suspense fallback={<p className="utility-loading" role="status">훈련을 준비합니다…</p>}>
     {panel==='movement'?<MovementToolSetup/>:panel==='listen'?<ListenSetup onStart={listen=>startSession({listen})}/>:panel==='skill-test'?<SkillTestSetup/>:panel==='challenge'?<TodayChallenge/>
      :panel==='weapon-task'?<WeaponTaskSetup/>:panel==='clutch'?<ClutchSetup/>:panel==='site'?<SiteSetup/>:panel==='smoke'?<SmokeSetup/>
      :<ExerciseSetup key={panel} kind={panel} onStart={(exercise,gun)=>startSession({exercise},gun)}/>}</Suspense></div>:<>
    <header className="training-brief map-hero">
     <MapPicture map={s.practiceMap} large/>
     <p className="map-hero-place">{trainingMapTitle(s)}</p>
     <h2 className="training-brief-title" id="selected-training-title">{title}</h2>
     <p className="training-brief-description">{trainingDescription(mode,s)}</p>
    </header>
    <section className="utility-task-panel" aria-labelledby="selected-training-title">
     {['precision','tracking'].includes(mode)&&<div className="timed-submodes" aria-label="시간제 세부 훈련"><button aria-pressed={mode==='precision'} onClick={()=>setMode('precision')}>헤드샷 정밀도</button><button aria-pressed={mode==='tracking'} onClick={()=>setMode('tracking')}>이동 표적 추적</button></div>}
     <div className="session-config"><div><span className="control-label">훈련 시간</span><div className="duration-options">{!timed?<span className="unlimited-label">{selection==='hold'&&s.holdRounds?`${s.holdRounds}라운드`:<><Infinity size={15}/>직접 종료할 때까지</>}</span>:[30,60,120].map(n=><button key={n} aria-pressed={s.duration===n} className={s.duration===n?'active':''} onClick={()=>update({duration:n})}>{n}초</button>)}</div></div><button className="weapon-quick-select" onClick={()=>setTab('weapons')}><span className="control-label">장착 무기</span><strong>{ALL_WEAPONS[weapon].name}<ArrowUpRight size={14}/></strong></button></div>
     {mode==='free'&&s.practiceMap==='range'&&<div className="utility-quick-targets"><label htmlFor="home-target-count">표적 수</label><NumberInput id="home-target-count" label="빠른 표적 수" min={1} max={12} step={1} value={s.targetCount} onValue={n=>update({targetCount:Math.round(n)})}/><span>개</span><span className="utility-target-rule">{s.eliminationRule==='head'?'헤드샷만':s.eliminationRule==='any'?'모든 부위 한 발':'체력 150 · 피해량 누적'}</span></div>}
     {selection==='braking'&&<label className="practice-select">세부 과제<select aria-label="세부 과제" value={s.drill} onChange={e=>{
      const drill=e.target.value as Drill;
      update({drill,analysisWall:drill==='moving',...(drill==='stopMoving'?{behavior:'reactive'}:{})});}}>
      {!BRAKING_DRILLS.includes(s.drill)&&<option value={s.drill}>{DRILL_LABELS[s.drill]}</option>}
      {BRAKING_DRILLS.map(id=><option key={id} value={id}>{DRILL_LABELS[id]}</option>)}</select></label>}
     {selection==='hold'&&<HoldChoices arena={s.practiceMap} onArena={practiceMap=>update({practiceMap})}/>}
     {s.practiceMap==='complex'&&mode==='free'&&<label className="practice-select utility-sector-select">훈련 구역<select aria-label="빠른 피킹 구역" value={s.peekScenario} onChange={e=>chooseSector(e.target.value as PeekScenario)}><option value="free">전체 전술 맵 · 자유 탐색</option>{PEEK_ZONE_SUMMARY.map(zone=><option key={zone.id} value={zone.scenario}>{zone.name}</option>)}<option value="operator">오퍼레이터 대응</option></select></label>}
     <button className="start-button" onClick={start}><span><strong>훈련 시작</strong><small>{trainingStartLabel(mode,s)} · {selection==='hold'&&s.holdRounds?`${s.holdRounds}라운드`:!timed?'시간 무제한':`${s.duration}초`}</small></span><Play size={18} fill="currentColor" aria-hidden="true"/></button><p className="start-note">훈련 중 <kbd>Esc</kbd>를 누르면 일시정지합니다.</p>
    </section>
    <div className="home-aside utility-preview-panel"><div className="range-card"><div className="range-card-header"><h3>{trainingMapTitle(s)}</h3><a href={TAB_PATHS.maps} onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();
      setTab('maps');}}}>맵 변경</a></div><div className="utility-space-preview" id="training-space-preview">{previewOpen?<GameStage preview key={`${mode}-${s.practiceMap}-${s.peekScenario}`}/>:<TrainingMapPlan map={s.practiceMap}/>}</div><button className="utility-preview-toggle" aria-expanded={previewOpen} aria-controls="training-space-preview" onClick={()=>setPreviewOpen(open=>!open)}>{previewOpen?'3D 미리보기 끄기':'3D 미리보기 켜기'}</button></div></div>
    {tactical&&<div className="utility-map-context"><TacticalMapSelection/></div>}
    <details className="training-configuration"><summary><span><SlidersHorizontal size={16}/>훈련 조건</span><span>{hasDefenders?'봇 · 표적 · 탄약':'표적 · 탄약'}</span></summary>
     <div className="utility-advanced-layout">{hasDefenders&&<TacticalControls menu/>}
      <section className="practice-menu-settings"><PracticeControls free={mode==='free'} includeTactical={false} includeWeapons={false}/></section></div></details>
    </>}
    <section className="utility-recent-strip"><div>{recent?<><h3>최근 기록</h3><p>{new Date(recent.createdAt).toLocaleDateString(localeTag())} · 헤드샷 {recent.summary.headshotAccuracy.toFixed(1)}% · {recent.summary.eliminations}개 제거</p></>:<><h3>아직 훈련 기록이 없습니다</h3><p>훈련을 마치면 이 브라우저에 저장됩니다.</p></>}</div><a href={TAB_PATHS.history} onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();
      setTab('history');}}}>기록 보기</a></section>
   </div></div>
  </div>
  <details className="utility-search-guide"><summary>훈련 소개와 사용 방법</summary><SearchIntroduction/></details>
  <footer className="home-footer"><span>이동·반동·판정은 공개한 보정 모델을 사용합니다.</span><button onClick={()=>setTab('settings','sensitivity')}>감도와 조준선 설정<ArrowUpRight size={14}/></button></footer>
 </section>;
}

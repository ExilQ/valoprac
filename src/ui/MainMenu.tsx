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
import {Play,ArrowUpRight,ChevronDown,Infinity,Swords,SlidersHorizontal} from 'lucide-react';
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
import {CATEGORIES,TRAINING_ENTRIES,entryOf,isPanel,variantOf,type PanelId,type TrainingEntry,type VariantId} from './trainingList';
import './homeUtility.css';
import './trainingBrief.css';
import './trainingVariants.css';
export const trainingStartLabel=trainingTitle;
const NAVIGATION_KEY='valoprac-training-navigation-open';
const ExerciseSetup=lazy(()=>import('./ExerciseTraining').then(m=>({default:m.ExerciseSetup})));
const SkillTestSetup=lazy(()=>import('./SkillTestPanel').then(m=>({default:m.SkillTestSetup})));
const TodayChallenge=lazy(()=>import('./TodayChallenge').then(m=>({default:m.TodayChallenge})));
const WeaponTaskSetup=lazy(()=>import('./WeaponTaskPanel').then(m=>({default:m.WeaponTaskSetup})));
const ListenSetup=lazy(()=>import('./ListenSetup').then(m=>({default:m.ListenSetup})));
const ClutchSetup=lazy(()=>import('./ClutchTraining').then(m=>({default:m.ClutchSetup})));
const SmokeSetup=lazy(()=>import('./SmokeTraining').then(m=>({default:m.SmokeSetup})));
const DeathmatchSetup=lazy(()=>import('./DeathmatchTraining').then(m=>({default:m.DeathmatchSetup})));
const SiteSetup=lazy(()=>import('./SiteTraining').then(m=>({default:m.SiteSetup})));
const MovementToolSetup=lazy(()=>import('./MovementToolSetup').then(m=>({default:m.MovementToolSetup})));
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
 const current=panel??variantOf(selection,mode),entry=current&&entryOf(current),currentName=entry?.name??title;
 // An entry opens with the training last chosen in it.
 const [chosen,setChosen]=useState<Readonly<Record<string,VariantId>>>({});
 const chooseEntry=(next:TrainingEntry)=>{if(next!==entry)chooseTraining(chosen[next.id]??next.variants[0].id);};
 const chooseTraining=(id:VariantId)=>{
  setChosen(before=>({...before,[entryOf(id).id]:id}));
  useRanking.setState({shown:id==='challenge'});
  if(isPanel(id)){setPanel(id);return;}
  setPanel(null);
  const choice=trainingChoice(id==='precision'||id==='tracking'?'timed':id);setMode(id==='tracking'?id:choice.mode);update(choice.settings);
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
     <select aria-labelledby="mobile-training-mode-label" name="training-mode" value={entry?.id??'duel'} onChange={event=>{const next=TRAINING_ENTRIES.find(e=>e.id===event.target.value);if(next)chooseEntry(next);}}>
      {!entry&&<option value="duel">1:1 봇 결투</option>}
      {CATEGORIES.map(category=><optgroup key={category} label={category}>
       {TRAINING_ENTRIES.filter(row=>row.category===category).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
      </optgroup>)}
     </select>
    </label>
    <details className="training-navigation utility-mode-disclosure" open={navigationOpen} onToggle={event=>{const open=event.currentTarget.open;
      if(open===navigationOpen)return;
      setNavigationOpen(open);
      try{localStorage.setItem(NAVIGATION_KEY,String(open));}catch{/* Local persistence is optional. */}}}>
     <summary className="training-navigation-toggle"><span>훈련 종류</span><span className="training-navigation-current">{currentName}</span><ChevronDown size={15} aria-hidden="true"/></summary>
     <div className="mode-grid utility-mode-list" role="group" aria-label="훈련 종류 선택">{CATEGORIES.map(category=><div className="utility-mode-group" key={category}><p className="utility-group-label">{category}</p>{TRAINING_ENTRIES.filter(row=>row.category===category).map(row=><button key={row.id} aria-pressed={entry===row}
        className={`mode-card ${entry===row?'selected':''}`} onClick={()=>chooseEntry(row)}><row.Icon size={17} strokeWidth={1.5} className="mode-icon"/><span className="mode-copy"><strong>{row.name}</strong><span>{row.desc}</span></span></button>)}
       {category==='각과 교전'&&<a className={`mode-card ${entry?'':'selected'}`} href={TAB_PATHS.versus} onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();setTab('versus');}}}>
        <Swords size={17} strokeWidth={1.5} className="mode-icon"/><span className="mode-copy"><strong>1:1 봇 결투</strong><span>1:1 대결 화면에서 시작</span></span><ArrowUpRight size={13} aria-hidden="true"/></a>}</div>)}
     </div>
    </details>
   </section>
   <div className="utility-session-container"><div className="utility-session-column">
    {entry&&entry.variants.length>1&&<div className="training-variants" role="group" aria-label={`${entry.name} 종류`}>
     {entry.variants.map(v=><button type="button" key={v.id} aria-pressed={current===v.id} onClick={()=>chooseTraining(v.id)}><strong>{v.name}</strong><span>{v.desc}</span></button>)}</div>}
    {panel?<div className="training-panel-slot"><Suspense fallback={<p className="utility-loading" role="status">훈련을 준비합니다…</p>}>
     {panel==='movement'?<MovementToolSetup/>:panel==='listen'?<ListenSetup onStart={listen=>startSession({listen})}/>:panel==='skill-test'?<SkillTestSetup/>:panel==='challenge'?<TodayChallenge/>
      :panel==='weapon-task'?<WeaponTaskSetup/>:panel==='clutch'?<ClutchSetup/>:panel==='deathmatch'?<DeathmatchSetup/>:panel==='site'?<SiteSetup/>:panel==='smoke'?<SmokeSetup/>
      :<ExerciseSetup key={panel} kind={panel} onStart={(exercise,gun)=>startSession({exercise},gun)}/>}</Suspense></div>:<>
    <header className="training-brief map-hero">
     <MapPicture map={s.practiceMap} large/>
     <p className="map-hero-place">{trainingMapTitle(s)}</p>
     <h2 className="training-brief-title" id="selected-training-title">{title}</h2>
     <p className="training-brief-description">{trainingDescription(mode,s)}</p>
    </header>
    <section className="utility-task-panel" aria-labelledby="selected-training-title">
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

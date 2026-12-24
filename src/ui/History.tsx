import { ReviewLabLink } from './ReviewLabLink';
import { reviewLabPayload } from './reviewLabTransfer';
import {localeTag} from '../i18n/locale';
import {Tabs} from '../components/utility/Controls';
import './trainingPlatform.css';
import {lazy,Suspense,useState,useRef} from 'react';
import { History as HistoryIcon, ArrowUpRight, Trash2, ArrowLeft } from 'lucide-react';
import { useApp } from '../app/store';
import { MODES } from '../training/modes/modes';
import {trainingTitle,scenarioTitleIsLiteral} from './trainingPresentation';
import { clearHistory, MAX_DETAILED_SESSIONS, MAX_SESSIONS } from '../storage/history';
import {AccountPanel} from './AccountPanel';
import {useReplayAccount,accountMessage,AccountError} from '../app/replayAccount';
import {clearAccountHistory} from '../app/accountSync';
import { ResultDetails, Trend, ExerciseTrend } from './ResultDetails';
import {WeaponTaskOutcome} from './WeaponTaskOutcome';
import {exerciseTrend,modeTrendSessions} from '../training/exercises/trend';
import {EXERCISE_KINDS,EXERCISE_TITLES,SCORE_LABEL} from './exerciseLabels';
import type {ExerciseKind} from '../training/exercises/types';
import type { SessionData, Mode } from '../engine/types';
function exportLocalHistory(history:SessionData[]){const rows=history.map(({replay,...session})=>({...session,replayAvailable:!!replay})),url=URL.createObjectURL(new Blob([JSON.stringify({schema:1,exportedAt:new Date().toISOString(),sessions:rows},null,2)],{type:'application/json'})),link=document.createElement('a');
  link.href=url;
  link.download='valoprac-training-history.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportForReviewLab(history: SessionData[]) {
  const url = URL.createObjectURL(new Blob([reviewLabPayload(history)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'valoprac-review-lab.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const SkillTestHistory=lazy(()=>import('./SkillTestHistory').then(m=>({default:m.SkillTestHistory})));
const WeeklyReport=lazy(()=>import('./WeeklyReport').then(m=>({default:m.WeeklyReport})));
const ReplayLibrary=lazy(()=>import('./ReplayLibrary').then(m=>({default:m.ReplayLibrary})));
/** 13.06: score trend of the one-minute tasks, one task at a time. */
function ExerciseTrendSection({sessions}:{sessions:SessionData[]}){const [task,setTask]=useState<ExerciseKind>('warmup');
  return <section className="data-card history-trend"><div className="history-chart-heading"><h3>1분 과제 점수 추이</h3><div><label>과제
   <select aria-label="1분 과제" value={task} onChange={e=>setTask(e.target.value as ExerciseKind)}>
    {EXERCISE_KINDS.map(k=><option key={k} value={k}>{EXERCISE_TITLES[k]}</option>)}</select></label></div></div>
   <ExerciseTrend points={exerciseTrend(sessions,task)} label={SCORE_LABEL[task]}/></section>;}
/** Rows shown at first and added by each press: thousands of rows at once would stall the page. */
const PAGE=50;
const VIEWS={records:'결과와 추이',weekly:'주간 리포트','skill-test':'실력 측정',replays:'리플레이',data:'내보내기·삭제'} as const;
type HistoryView=keyof typeof VIEWS;
const HISTORY_VIEWS=Object.entries(VIEWS).map(([id,label])=>({id:id as HistoryView,label}));
const viewFromLocation=():HistoryView=>typeof location!=='undefined'&&HISTORY_VIEWS.find(v=>v.id!=='data'&&location.hash==='#'+v.id)?.id||'records';
/** 13.28: results, replays and file handling each have a tab; replays were also listed under tools. */
export function History(){const history=useApp(s=>s.history),refresh=useApp(s=>s.refreshHistory);
  const [view,setView]=useState<HistoryView>(viewFromLocation),[selected,setSelected]=useState<SessionData|null>(null),[deleting,setDeleting]=useState(false),[deleteError,setDeleteError]=useState(''),[mode,setMode]=useState<Mode>('precision'),[runtime,setRuntime]=useState<'all'|'browser'|'unreal'>('all');
  const linked=useReplayAccount(s=>s.status==='linked'),[shown,setShown]=useState(PAGE);
  const deleteDialog=useRef<HTMLDialogElement>(null);
  const filtered=history.filter(s=>runtime==='all'||(s.runtime??'browser')===runtime);
  const totals=filtered.reduce((a,s)=>({seconds:a.seconds+s.duration,shots:a.shots+s.summary.shots,heads:a.heads+s.summary.heads,eliminations:a.eliminations+s.summary.eliminations}),{seconds:0,shots:0,heads:0,eliminations:0});
  if(selected)return <div className="history-view"><button className="back-button" onClick={()=>setSelected(null)}><ArrowLeft size={16}/> 기록 목록</button><div className="view-title"><h1><span data-locale={scenarioTitleIsLiteral(selected.sessionOptions)?'literal':undefined}>{trainingTitle(selected.mode,selected.settings,selected.sessionOptions)}</span></h1><p>{new Date(selected.createdAt).toLocaleString(localeTag())}</p></div><div className="review-lab-actions"><ReviewLabLink session={selected}/></div><WeaponTaskOutcome session={selected}/><ResultDetails session={selected}/>{!selected.shots.length&&selected.summary.shots>0&&<p className="field-note">오래된 훈련은 요약만 보관합니다. 상세 탄착 기록은 최근 {MAX_DETAILED_SESSIONS}회에 제공됩니다.</p>}</div>;
  return <div className="history-view"><div className="view-title"><p className="eyebrow">내 훈련의 측정 기록</p><h1>훈련 기록</h1>
   <p>최근 {MAX_SESSIONS.toLocaleString()}회의 결과와 최근 {MAX_DETAILED_SESSIONS}회의 상세 사격 데이터를 보관합니다.</p></div>
  <AccountPanel/>
  <Tabs items={HISTORY_VIEWS} value={view} onChange={setView} label="기록 분류" prefix="history-tab" className="platform-tabs"/>
  <section role="tabpanel" id="history-panel" tabIndex={0} aria-labelledby={`history-tab-${view}`}>
  {view==='weekly'&&<Suspense fallback={<p role="status">리포트를 준비합니다…</p>}><WeeklyReport/></Suspense>}
  {view==='skill-test'&&<Suspense fallback={<p role="status">측정 결과를 준비합니다…</p>}><SkillTestHistory/></Suspense>}
  {view==='replays'&&<section className="data-card"><Suspense fallback={<p role="status">리플레이 보관함을 준비합니다…</p>}><ReplayLibrary sessions={history}/></Suspense></section>}
  {view==='data'&&<section className="history-tools" aria-label="기록 내보내기와 삭제"><div><h2>기록 관리</h2><p>기록을 파일로 내보내거나 이 브라우저에서 지웁니다.</p></div>
   <div className="history-tool-actions"><ReviewLabLink/><button className="secondary-button" disabled={!filtered.length} onClick={()=>exportForReviewLab(filtered)}>복기 연구실용 파일 저장</button>
    <button className="secondary-button" onClick={()=>exportLocalHistory(history)}>훈련 기록 JSON 내보내기</button>
    {history.length>0&&<button className="secondary-button" onClick={()=>{setDeleteError('');deleteDialog.current?.showModal();}}><Trash2 size={14}/> 기록 지우기</button>}</div></section>}
  {view==='records'&&<><dl className="history-overview" aria-label="보관 중인 훈련 요약"><div><dt>보관된 세션</dt><dd>{filtered.length}<small>회</small></dd></div><div><dt>총 훈련 시간</dt><dd>{Math.floor(totals.seconds/60)}<small>분</small></dd></div><div><dt>발사 / 제거</dt><dd>{totals.shots.toLocaleString()}<small>/ {totals.eliminations.toLocaleString()}</small></dd></div><div><dt>전체 헤드샷 명중률</dt><dd>{totals.shots?(totals.heads/totals.shots*100).toFixed(1):'—'}<small>{totals.shots?'%':'측정 대기'}</small></dd></div></dl><section className="data-card history-trend"><div className="history-chart-heading"><h3>헤드샷 명중률 추이</h3><div><label>훈련<select aria-label="기록 모드" value={mode} onChange={e=>setMode(e.target.value as Mode)}>{Object.entries(MODES).map(([key,v])=><option key={key} value={key}>{v.title}</option>)}</select></label><label>실행 환경<select aria-label="기록 실행 환경" value={runtime} onChange={e=>setRuntime(e.target.value as typeof runtime)}><option value="all">전체</option><option value="browser">브라우저</option><option value="unreal">언리얼 스트림</option></select></label></div></div><Trend sessions={modeTrendSessions(filtered,mode)}/></section><ExerciseTrendSection sessions={filtered}/>{filtered.length?<section className="history-list" aria-label="세션 목록"><div className="history-list-heading"><span>훈련 / 일시</span><span>헤드샷</span><span>제거</span><span/></div>{filtered.slice(0,shown).map(s=><button key={s.id} className="history-row" onClick={()=>setSelected(s)}><span className="history-row-icon"><HistoryIcon size={16}/></span><div><strong><span data-locale={scenarioTitleIsLiteral(s.sessionOptions)?'literal':undefined}>{trainingTitle(s.mode,s.settings,s.sessionOptions)}</span><span className="session-runtime">{s.runtime==='unreal'?'언리얼 스트림':'브라우저'}</span></strong><small>{new Date(s.createdAt).toLocaleString(localeTag(),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})} · {Math.round(s.duration)}초</small></div><span><strong>{s.summary.headshotAccuracy.toFixed(1)}%</strong><small>헤드샷 명중률</small></span><span><strong>{s.summary.eliminations}개</strong><small>제거</small></span><ArrowUpRight size={16}/></button>)}
   {filtered.length>shown&&<button type="button" className="secondary-button history-more"
    onClick={()=>setShown(shown+PAGE)}>이전 기록 더 보기 ({filtered.length-shown})</button>}
   </section>:<div className="history-empty"><HistoryIcon size={28}/><h3>{history.length?'선택한 실행 환경의 기록이 없습니다.':'첫 번째 기록을 기다립니다.'}</h3><p>훈련을 완료하면 결과가 자동으로 저장됩니다.</p></div>}
  </>}
  </section>
  <dialog ref={deleteDialog} className="utility-confirm-dialog" aria-labelledby="delete-history-title" aria-describedby="delete-history-description">
   <p className="eyebrow">로컬 기록 관리</p><h2 id="delete-history-title">훈련 기록을 모두 지울까요?</h2>
   <p id="delete-history-description">이 브라우저의 훈련 결과와 연결된 리플레이를 삭제합니다. 감도와 조작 설정, 실력 측정의 점수와 단계, 무기별 과제의 최고 기록은 유지됩니다. 필요한 기록은 먼저 내보내세요.</p>
   {linked&&<p><strong>구글 계정에 동기화한 훈련 기록도 지웁니다. 연동한 다른 컴퓨터의 기록도 다음 동기화 때 지워집니다.</strong></p>}
   <p>구글 계정에 저장한 리플레이는 그대로 남습니다.</p>
   {deleteError&&<p className="utility-delete-error" role="alert">{deleteError}</p>}
   <form method="dialog" className="utility-dialog-actions"><button className="secondary-button" value="cancel" autoFocus>취소</button><button type="button" className="utility-danger-button" disabled={deleting} onClick={async()=>{if(deleting)return;
     setDeleting(true);
     setDeleteError('');
     try{await (linked?clearAccountHistory():clearHistory());
     await refresh();
     deleteDialog.current?.close();}
     catch(error){setDeleteError(error instanceof AccountError?accountMessage(error):'기록을 삭제하지 못했습니다. 다시 시도하세요.');}finally{setDeleting(false);}}}>{deleting?'삭제 중…':'모두 삭제'}</button></form>
  </dialog></div>;
}

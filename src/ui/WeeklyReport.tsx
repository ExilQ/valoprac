import {useEffect,useMemo} from 'react';
import {MessageCircle,Play,TrendingDown,TrendingUp} from 'lucide-react';
import {useApp} from '../app/store';
import {ALL_WEAPONS} from '../config/weapons';
import {localeTag,useLocale} from '../i18n/locale';
import type {SkillId} from '../../packages/valoprac-ai/src/coach/types';
import {useProblems} from '../training/coach/problems/useProblems';
import {drillOf} from '../training/coach/drillConditions';
import {testPart} from '../training/skillTest/conditions';
import {useSkillTest} from '../training/skillTest/useSkillTest';
import {weekReport,type FocusReason,type WeekChange} from '../training/weekly/report';
import {markReportSeen,weekStart} from '../training/weekly/week';
import {DrillConditionsText} from './DrillOutcome';
import {scenarioTitleIsLiteral,trainingTitle} from './trainingPresentation';
import './skillTest.css';

const REASON:Record<FocusReason,string>={test:'실력 측정에서 가장 낮은 항목입니다.',worse:'지난주에 가장 크게 줄어든 기술입니다.',records:'지난 5주 기록에서 목표와 가장 먼 기술입니다.'};
/** What to say to the coach about each skill, in words it knows. */
const ASK:Record<SkillId,string>={headshot:'헤드샷이 잘 안 나와요',firstShot:'첫 발이 자꾸 빗나가요',braking:'움직이면서 쏴서 안 맞아요',spray:'반동을 못 잡겠어요',
 tracking:'움직이는 적을 못 맞히겠어요',reaction:'반응이 느려요'};
const weekday=(from:number,index:number)=>new Date(from+(index+.5)*86_400_000).toLocaleDateString(localeTag(),{weekday:'short'});
const day=(at:number)=>new Date(at).toLocaleDateString(localeTag(),{month:'long',day:'numeric'});

function ChangeCard({change,better,comparable}:{change:WeekChange|null;better:boolean;comparable:boolean}){
 const Icon=better?TrendingUp:TrendingDown;
 return <section className="week-change"><h3><Icon size={16} aria-hidden="true"/> <span>{better?'좋아진 점':'나빠진 점'}</span></h3>
  {change?<><p className="week-skill">{testPart(change.skill)!.title}</p><p className="week-values"><span>{change.before}</span> → <b>{change.now}</b></p>
    <p className="skill-note"><span data-locale={scenarioTitleIsLiteral(change.session.sessionOptions)?'literal':undefined}>
     {trainingTitle(change.session.mode,change.session.settings,change.session.sessionOptions)}</span> · {ALL_WEAPONS[change.session.weapon].name}</p></>
   :<p>{comparable?'평소 흔들리는 폭을 넘는 변화가 없습니다.':'아직 판단하기 이릅니다.'}</p>}</section>;
}

/** 13.38, history page: the week that ended last, on one screen. */
export function WeeklyReport(){
 const history=useApp(s=>s.history),startDrill=useApp(s=>s.startDrill),startTest=useApp(s=>s.startSkillTest),setTab=useApp(s=>s.setTab),locale=useLocale();
 const records=useSkillTest(s=>s.records),from=weekStart(Date.now(),-1);
 const report=useMemo(()=>weekReport(history,from,records),[history,from,records]);
 useEffect(()=>markReportSeen(Date.now()),[]);
 const longest=Math.max(1,...report.perDay),{focus}=report,drill=drillOf(focus?.drill);
 const ask=(skill:SkillId)=>{useProblems.getState().say(ASK[skill],history);setTab('coach');};
 return <div className="week-report">
  <div className="skill-head"><div><h2>주간 리포트</h2><p>{day(report.from)} – {day(report.to-1)}</p></div></div>
  {report.sessions===0?<p className="week-empty">지난주에는 훈련 기록이 없습니다.</p>:<>
   <div className="week-totals"><dl>
     <div><dt>훈련 시간</dt><dd>{report.minutes}<small>분</small></dd></div><div><dt>훈련한 날</dt><dd>{report.days}<small>/ 7일</small></dd></div>
     <div><dt>그 전주</dt><dd>{report.previousMinutes}<small>분</small></dd></div></dl>
    <ol className="week-days" aria-label="요일별 훈련 시간">{report.perDay.map((minutes,i)=><li key={i} title={`${weekday(from,i)} · ${Math.round(minutes)}분`}>
     <span className="week-minutes">{minutes>0?Math.max(1,Math.round(minutes)):''}</span>
     <i style={{height:`${minutes>0?Math.max(4,minutes/longest*72):1}px`}} data-empty={minutes>0?undefined:true} aria-hidden="true"/>
     <span>{weekday(from,i)}</span></li>)}</ol></div>
   <div className="week-changes"><ChangeCard better change={report.better} comparable={report.comparable}/><ChangeCard better={false} change={report.worse} comparable={report.comparable}/></div>
   <p className="skill-note">그 전 4주 기록과 비교합니다. 무기나 훈련 조건이 다른 기록은 서로 비교하지 않습니다.</p></>}
  <section className="week-focus" aria-labelledby="week-focus-title"><div><h3 id="week-focus-title">이번 주에 집중할 것</h3>
   {focus&&drill?<><p className="week-skill">{testPart(focus.skill)!.title}</p><p>{REASON[focus.reason]}</p>
     <p className="skill-note"><span>{drill.title}</span> · <DrillConditionsText drill={drill.id}/></p></>
    :<p>아직 판단하기 이릅니다. 실력 측정을 한 번 하면 가장 낮은 기술을 알 수 있습니다.</p>}</div>
   <div className="week-actions">{focus&&drill?<button type="button" className="primary-button" onClick={()=>startDrill(drill.id)}>
      <Play size={16} fill="currentColor" aria-hidden="true"/> <span>이 조건으로 훈련</span></button>
     :<button type="button" className="primary-button" onClick={()=>startTest()}><Play size={16} fill="currentColor" aria-hidden="true"/> <span>실력 측정 시작</span></button>}
    {focus&&locale==='ko'&&<button type="button" className="secondary-button" onClick={()=>ask(focus.skill)}>
     <MessageCircle size={15} aria-hidden="true"/> <span>코치에게 묻기</span></button>}</div></section>
 </div>;
}

import { ChallengeShare,useChallenge } from './ChallengeCard';
import { MotionComparison } from './MotionComparison';
import { ReviewLabLink } from './ReviewLabLink';
import { CoachPanel } from './CoachPanel';
import { VersusRematch } from './VersusRematch';
import { DrillOutcome } from './DrillOutcome';
import { ProblemReturn } from './ProblemReturn';
import {ChallengeOutcome} from './ChallengeOutcome';
import {useRanking} from '../ranking/useRanking';
import { SkillTestOutcome } from './SkillTestOutcome';
import { WeaponTaskAdvice,WeaponTaskOutcome } from './WeaponTaskOutcome';
import { sameTask } from '../training/weaponTasks/records';
import { DailyDone } from './DailyTraining';
import { WelcomeResult } from './WelcomeResult';
import { useWelcome } from '../app/welcome';
import {scenarioComparisonKey, sessionScenario} from '../training/scenarios/library';
import {scenarioWithDifferentPlacement} from '../training/scenarios/compile';
import { ArrowLeft, RotateCcw, CheckCircle2 } from 'lucide-react';
import { useApp } from '../app/store';
import { ALL_WEAPONS } from '../config/weapons';
import { sessionTitle, scenarioTitleIsLiteral } from './trainingPresentation';
import type {PracticeMap} from '../engine/types';
import {useEffect,useRef} from 'react';
import {message} from '../i18n/locale';
import './analytics.css';
export {Trend,ResultDetails} from './ResultDetails';
import {Trend,ResultDetails} from './ResultDetails';
export const durationText=(seconds:number)=>{const whole=Math.round(seconds),minutes=Math.floor(whole/60),rest=whole%60;
  return minutes===0?message('time.seconds',{seconds:whole}):rest===0?message('time.minutes',{minutes}):message('time.minutesSeconds',{minutes,seconds:rest});};
export function Results(){const session=useApp(x=>x.result),start=useApp(x=>x.start),menu=useApp(x=>x.menu),history=useApp(x=>x.history),notice=useApp(x=>x.notice),startSession=useApp(x=>x.startSession),startDrill=useApp(x=>x.startDrill),
  startWeaponTask=useApp(x=>x.startWeaponTask),startClutch=useApp(x=>x.startClutch),startSite=useApp(x=>x.startSite),startSmoke=useApp(x=>x.startSmoke),
  startDeathmatch=useApp(x=>x.startDeathmatch),welcome=useWelcome(x=>x.session);
  const challenge=useRanking(x=>!!session&&x.outcome?.session===session.id);
  const invited=useChallenge(x=>!!x.challenge);
  // 13.54: R trains again, as in most trainers. Not for a key still held from the training (reload is R) or typed in a field.
  const retryKey=useRef<(()=>void)|null>(null);
  useEffect(()=>{const shown=performance.now();
    const key=(e:KeyboardEvent)=>{
      if(e.code!=='KeyR'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||performance.now()-shown<800)return;
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input,textarea,select')))return;
      const run=retryKey.current;if(run){e.preventDefault();run();}};
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[session?.id]);
  if(!session)return null;
  const scenario=sessionScenario(session),drill=session.sessionOptions?.coach?.drill,test=session.sessionOptions?.skillTest,task=session.weaponTask,match=session.deathmatch;
  const comparison=scenarioComparisonKey(session);
  const related=history.filter(record=>comparison!==null
    ? scenarioComparisonKey(record)===comparison
    : !sessionScenario(record)&&!record.listen&&record.mode===session.mode&&record.clutch?.bots===session.clutch?.bots
      &&record.site?.task===session.site?.task&&record.site?.bots===session.site?.bots
      &&record.smoke?.task===session.smoke?.task&&record.smoke?.bots===session.smoke?.bots
      &&record.deathmatch?.bots===match?.bots&&record.deathmatch?.minutes===match?.minutes&&record.sessionOptions?.coach?.drill===drill
      &&record.sessionOptions?.skillTest?.part===test?.part&&record.sessionOptions?.skillTest?.version===test?.version
      &&sameTask(record,session)&&(record.runtime??'browser')===(session.runtime??'browser'));
  const different=scenario&&session.runtime!=='unreal'?scenarioWithDifferentPlacement(scenario):null;
  // The last step of the first visit names one next training, so the coach's own suggestions stay out of it.
  const first=welcome===session.id;
  const best=related.reduce<number|null>((top, record)=>record.tactical?Math.max(top??0,record.tactical.clears):top,null);
  // A friend's challenge is what this training was for; otherwise sharing comes after what the result says.
  const share=!challenge&&<ChallengeShare session={session}/>;
  const canRetry=!test&&!challenge&&!session.versus;
  const retry=()=>task?startWeaponTask(task.task,{weapon:task.weapon,skill:task.skill??undefined})
    :drill?startDrill(drill)
    :session.clutch?startClutch(session.clutch.map as PracticeMap,session.clutch.bots)
    :session.site?startSite(session.site.map as PracticeMap,session.site.task,session.site.bots)
    :session.smoke?startSmoke(session.smoke.map as PracticeMap,session.smoke.task,session.smoke.bots)
    :match?startDeathmatch(match.map as PracticeMap,match.bots,match.minutes)
    :scenario?startSession({scenario},session.weapon)
    :session.sessionOptions?.exercise||session.sessionOptions?.listen?startSession(session.sessionOptions,session.weapon):start();
  retryKey.current=canRetry?retry:null;
  return <section className="results-page"><button className="back-button" onClick={menu}><ArrowLeft size={16}/> 훈련장으로</button><div className="results-heading"><div><p className="eyebrow"><CheckCircle2 size={14}/> 훈련 완료</p><h1>훈련 결과</h1><p><span data-locale={scenarioTitleIsLiteral(session.sessionOptions)?'literal':undefined}>{sessionTitle(session)}</span> <span>·</span> {durationText(session.duration)} <span>·</span> {ALL_WEAPONS[session.weapon].name}</p></div><div className="scenario-route-actions">{canRetry&&<button className="primary-button" onClick={retry} aria-keyshortcuts="R"><RotateCcw size={17}/> 다시 훈련하기<kbd className="results-key" aria-hidden="true">R</kbd></button>}{different&&<button className="secondary-button" onClick={()=>startSession({scenario:different})}>다른 배치로 훈련</button>}</div></div>{notice&&<div className="inline-notice">{notice}</div>}{session.versus&&<VersusRematch/>}
    {first&&<WelcomeResult session={session}/>}<DailyDone session={session}/>
    {challenge&&<ChallengeOutcome/>}<SkillTestOutcome session={session}/><WeaponTaskOutcome session={session}/>
    <ProblemReturn session={session}/>{drill&&!first&&<DrillOutcome session={session}/>}
    {invited&&share}{!session.listen&&!first&&<CoachPanel session={session} history={history}/>}{!first&&<WeaponTaskAdvice session={session}/>}
    {!invited&&share}{!session.listen&&<div className="review-lab-actions"><ReviewLabLink session={session}/></div>}<h2 className="results-section-label">상세 분석</h2>
    <MotionComparison session={session} history={history} onStart={scenario=>startSession({scenario})}/><ResultDetails session={session}/>
    {!session.listen&&<section className="data-card">
      <h3>최근 기록과 비교<span>{scenario||drill||test||task||match||session.clutch||session.site||session.smoke?'같은 조건':'같은 모드'} · 최근 14회</span></h3>
     {scenario&&best!==null&&<p>개인 최고 · {best}각 클리어</p>}<Trend sessions={related}/></section>}
    <p className="result-footnote">이동·반동 곡선과 회복 계수는 조정 가능한 추정 모델입니다. 결과는 이 훈련장 안에서의 성과를 나타냅니다.</p></section>;
}

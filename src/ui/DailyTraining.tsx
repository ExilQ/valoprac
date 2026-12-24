import {useState} from 'react';
import {CalendarCheck,Check,Play,RotateCcw} from 'lucide-react';
import {useApp} from '../app/store';
import type {SessionData} from '../engine/types';
import {drillOf} from '../training/coach/drillConditions';
import {LISTEN_DRILL,LISTEN_TITLE} from '../training/listen/listenTypes';
import {soundCheckPassed} from '../training/listen/soundCheck';
import {DAILY_MINUTES,dayOf,nextStep,runSeconds,stepSeconds,streak,type DailyKind,type DailyRun,withoutHearing} from '../training/daily/daily';
import {useDaily} from '../training/daily/useDaily';
import {taskOfStep,TASK_ROUNDS,weaponTask} from '../training/weaponTasks/conditions';
import {recommendTask} from '../training/weaponTasks/records';
import {useWeaponTasks} from '../training/weaponTasks/useWeaponTasks';
import {weakestSkill} from '../training/skillTest/skillTest';
import {useSkillTest} from '../training/skillTest/useSkillTest';
import {GoalLines,useDrillVerdict} from './DrillOutcome';
import './dailyTraining.css';

const PART:Record<DailyKind,string>={warmup:'손풀기',listen:'소리 듣기',measure:'기준 측정',focus:'약점 집중',weapon:'무기 과제',transfer:'실전 적용'};
/** The routine that is open or finished today; one left over from another day is gone. */
const todaysRun=(run:DailyRun|null)=>run&&run.day===dayOf(Date.now())?run:null;

/** Today's routine, made from the player's records when there is none to go on with. */
export async function prepareDaily(fresh=false):Promise<DailyRun>{
 const daily=useDaily.getState(),app=useApp.getState();
 let run=fresh?null:todaysRun(daily.run);
 // Without a passed sound check on this computer the hearing drill cannot be answered fairly.
 const hearing=soundCheckPassed();
 if(run&&!hearing&&run.steps.some(step=>step.kind==='listen'&&!step.done)){run=withoutHearing(run);daily.setRun(run);}
 if(!run||nextStep(run)<0){
  if(!app.history.length)await app.refreshHistory();
  const {planDaily}=await import('../training/coach/aiCoach');
  const {history}=useApp.getState(),task=recommendTask(history,useWeaponTasks.getState().records)?.task??null;
  run=planDaily(daily.minutes,history,undefined,hearing,weakestSkill(useSkillTest.getState().records,Date.now()),task);daily.setRun(run);
 }
 return run;
}
/** Opens the next step of today's routine. */
async function openDaily(fresh=false){
 const run=await prepareDaily(fresh),step=nextStep(run);
 useApp.getState().startDrill(run.steps[step].drill,step);
}
export function useOpenDaily(){
 const [state,setState]=useState<'idle'|'busy'|'failed'>('idle');
 return {state,open:(fresh=false)=>{setState('busy');openDaily(fresh).then(()=>setState('idle'),()=>setState('failed'));}};
}

const stepTitle=(id:string|undefined)=>{const task=taskOfStep(id);return task?weaponTask(task).title:id===LISTEN_DRILL?LISTEN_TITLE:drillOf(id)?.title;};
const stepAmount=(id:string,times:number)=>{const task=taskOfStep(id);
 return task&&weaponTask(task).kind==='duel'?`${TASK_ROUNDS}라운드`:`${stepSeconds(id)}초 × ${times}`;};
/** Repeats of a drill read as one line with a count. */
function parts(run:DailyRun){
 const list:{kind:DailyKind;drill:string;done:number;total:number}[]=[];
 for(const step of run.steps){const last=list.at(-1);
  if(last&&last.kind===step.kind&&last.drill===step.drill){last.total++;last.done+=Number(step.done);}
  else list.push({kind:step.kind,drill:step.drill,done:Number(step.done),total:1});}
 return list;
}
function DailyParts({run}:{run:DailyRun}){
 return <ol className="daily-parts">{parts(run).map((part,i)=><li key={i} data-done={part.done===part.total||undefined}>
  <span className="daily-part-kind">{part.done===part.total&&<Check size={14} aria-hidden="true"/>}<span>{PART[part.kind]}</span></span>
  <span className="daily-part-title">{stepTitle(part.drill)}</span>
  <span className="daily-part-count">{stepAmount(part.drill,part.total)}{part.done>0&&<> · <span>완료</span> {part.done}/{part.total}</>}</span></li>)}</ol>;
}
function Streak({days}:{days:readonly string[]}){
 const count=streak(days,dayOf(Date.now()));
 return count>0?<span className="daily-streak"><CalendarCheck size={15} aria-hidden="true"/><span>{`${count}일 연속`}</span></span>:null;
}

/** 13.35: one button at the top of the training page for the whole routine. */
export function DailyCard(){
 const {minutes,days,setMinutes,run:saved}=useDaily(),{state,open}=useOpenDaily();
 const run=todaysRun(saved),at=nextStep(run),finished=!!run&&at<0,going=!!run&&!finished&&at>0;
 const left=run?Math.ceil(runSeconds({steps:run.steps.filter(step=>!step.done)})/60):0;
 const choose=(value:typeof minutes)=>{setMinutes(value);if(run&&!going)useDaily.getState().setRun(null);};
 return <section className="daily-card" aria-labelledby="daily-title">
  <div className="daily-head"><h2 id="daily-title">오늘의 훈련</h2><Streak days={days}/></div>
  <div className="daily-body">
   <div className="daily-plan">
    <p className="daily-text">{finished?'오늘 훈련을 마쳤습니다. 내일 다시 하면 연속 기록이 이어집니다.'
     :'기록에서 가장 약한 기술을 골라 손풀기, 약점 집중, 실전 적용 순서로 이어서 훈련합니다.'}</p>
    {run&&<DailyParts run={run}/>}
   </div>
   <div className="daily-actions">
    {!going&&<div className="daily-minutes" role="group" aria-label="오늘의 훈련 시간">{DAILY_MINUTES.map(value=>
      <button type="button" key={value} aria-pressed={minutes===value} onClick={()=>choose(value)}>{value}분</button>)}</div>}
    <button type="button" className="primary-button daily-start" disabled={state==='busy'} onClick={()=>open()}><Play size={17} fill="currentColor" aria-hidden="true"/>
     <span>{going?'이어서 하기':finished?'한 번 더 하기':'오늘의 훈련 시작'}</span></button>
    {going&&<p className="daily-left"><span>{`약 ${left}분 남음`}</span>
      <button type="button" onClick={()=>useDaily.getState().setRun(null)}><RotateCcw size={13} aria-hidden="true"/> <span>새로 짜기</span></button></p>}
    {state==='failed'&&<p className="daily-left" role="alert">훈련을 준비하지 못했습니다. 다시 눌러 주세요.</p>}
   </div>
  </div>
 </section>;
}

/** On the briefing of each step: where the routine stands and how the step before it went. */
export function DailyBrief(){
 const step=useApp(s=>s.drill?.step??null),run=useDaily(s=>s.run),last=useDaily(s=>s.last);
 const before=step!==null&&last?.counted?last:null,verdict=useDrillVerdict(before?.session);
 if(step===null||!run?.steps[step])return null;
 return <div className="daily-brief">
  <p className="daily-brief-step"><b>오늘의 훈련</b> {step+1}/{run.steps.length} · <span>{PART[run.steps[step].kind]}</span></p>
  {before&&<div className="daily-brief-last" role="status"><p><span>방금 끝낸 훈련</span> · <span>{stepTitle(run.steps[before.step]?.drill)}</span></p>
   {verdict&&<GoalLines verdict={verdict}/>}</div>}
 </div>;
}

/** On the results screen after the last step, or after a step that was ended early. */
export function DailyDone({session}:{session:SessionData}){
 const {run,last,days}=useDaily(),{state,open}=useOpenDaily();
 if(!run||last?.session.id!==session.id)return null;
 const finished=nextStep(run)<0;
 return <section className="data-card daily-done" aria-labelledby="daily-done-title">
  <div className="daily-head"><h3 id="daily-done-title">{finished?'오늘의 훈련 완료':'오늘의 훈련이 남아 있습니다'}</h3><Streak days={days}/></div>
  <DailyParts run={run}/>
  {!finished&&<><p className="drill-goal-note">훈련 시간의 절반을 채워야 그 단계를 마친 것으로 봅니다.</p>
   <button type="button" className="primary-button" disabled={state==='busy'} onClick={()=>open()}><Play size={16} fill="currentColor" aria-hidden="true"/> <span>이어서 하기</span></button></>}
 </section>;
}

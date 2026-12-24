import {Check,Play} from 'lucide-react';
import type {SessionData} from '../engine/types';
import {buildRoutine,nextAction,rankCauses,readRecords,routineToday,testProgress,type Evidence,type ProblemCase,type StepProgress} from '../training/coach/problems/analysis';
import {problemById} from '../training/coach/problems/catalog';
import {startProblemRun} from '../training/coach/problems/problemRun';
import {TESTS,runSeconds,showMeasurement,type Verdict} from '../training/coach/problems/runs';
import {useProblems} from '../training/coach/problems/useProblems';

const MINUTES=[10,15,25] as const;
const EVIDENCE:Record<Evidence['state'],{text:string;tone:string}>={supports:{text:'기록과 일치',tone:'warn'},against:{text:'기록상 양호',tone:'good'},unknown:{text:'판단 보류',tone:'neutral'}};
const VERDICT:Record<Verdict,{text:string;tone:string;note:string}>={
 better:{text:'좋아졌어요',tone:'good',note:'우연으로 보기 어려운 차이입니다. 다른 고민으로 넘어가도 좋습니다.'},
 same:{text:'아직 비슷해요',tone:'neutral',note:'우연으로도 생길 수 있는 차이입니다. 며칠 더 훈련한 뒤 다시 재 보세요.'},
 worse:{text:'떨어졌어요',tone:'warn',note:'피곤한 날에는 낮게 나올 수 있습니다. 쉬고 나서 다시 재 보세요.'},
};

function StepRow({part,next}:{part:StepProgress;next:boolean}){
 const {step,sets,minutes,done,finished}=part,seconds=runSeconds(step.run);
 return <li data-done={finished||undefined}>
  <div className="problem-step-text"><strong>{finished&&<><Check size={15} aria-hidden="true"/><span className="visually-hidden">완료 </span></>}{step.title}</strong><p>{step.how}</p></div>
  <span className="problem-step-count">{sets===null?`${minutes}분`:`${seconds}초 × ${sets}회`}{done>0&&!finished&&` · ${done}/${sets??minutes} 완료`}</span>
  <button type="button" className={next?'primary-button':'secondary-button'} onClick={()=>startProblemRun(step.title,step.run)}>
    <Play size={14} aria-hidden="true"/><span>{finished?'다시':'시작'}</span></button>
 </li>;
}

/** One problem in full. Everything is worked out from the case and the records, so it is current after each training. */
export function ProblemCard({c,history,onCause}:{c:ProblemCase;history:readonly SessionData[];onCause:(label:string,cause:string)=>void}){
 const setMinutes=useProblems(s=>s.setMinutes),problem=problemById(c.problem)!,test=TESTS[problem.test];
 const causes=rankCauses(problem,readRecords(history),c.cause),steps=routineToday(c,buildRoutine(causes,c.minutes),history);
 const next=nextAction(c,steps),result=testProgress(c,problem.test),verdict=result.verdict&&VERDICT[result.verdict];
 return <article className="problem-card" aria-label={problem.title}>
  <section><h3>예상 원인</h3>
   <ul className="problem-causes">{causes.map(({cause,evidence,chosen})=><li key={cause.id} data-chosen={chosen||undefined}>
    <div><strong>{cause.label}</strong>{evidence.text&&<p>{evidence.text}</p>}</div>
    {(chosen||evidence.text)&&<span className={`problem-chip problem-chip-${chosen?'chosen':EVIDENCE[evidence.state].tone}`}>{chosen?'직접 고름':EVIDENCE[evidence.state].text}</span>}</li>)}</ul>
   <p className="problem-ask">{c.cause?'다른 느낌이라면 바꿔 주세요.':'어느 쪽이 가장 비슷한가요?'}</p>
   <div className="problem-choices">{problem.causes.map(cause=>
     <button type="button" key={cause.id} aria-pressed={c.cause===cause.id} onClick={()=>onCause(cause.sign,cause.id)}>{cause.sign}</button>)}</div>
  </section>
  <section><h3>이렇게 고쳐 보세요</h3>
   <ol className="problem-fixes">{causes.map(({cause})=><li key={cause.id}>{cause.fix}</li>)}</ol></section>
  <section><h3>테스트</h3>
   <div className="problem-test">
    <div className="problem-step-text"><strong>{test.title}</strong><p>{test.how}</p></div>
    <button type="button" className={next.kind==='test'?'primary-button':'secondary-button'} onClick={()=>startProblemRun(test.title,test.run)}><Play size={14} aria-hidden="true"/>
     <span>{result.first?'다시 재기':'지금 상태 재기'}</span></button>
   </div>
   <dl className="problem-results"><div><dt>처음</dt><dd>{result.first?showMeasurement(test,result.first.result):'—'}</dd></div>
    <div><dt>최근</dt><dd>{result.latest?showMeasurement(test,result.latest.result):'—'}</dd></div>
    <div><dt>목표</dt><dd>{test.good}{test.unit==='%'?'%':` ${test.unit}`} {test.higherIsBetter?'이상':'이하'}</dd></div></dl>
   {verdict?<p className="problem-verdict"><span className={`problem-chip problem-chip-${verdict.tone}`}>{verdict.text}</span> {verdict.note}</p>
    :<p className="problem-verdict">{result.first?'루틴을 마친 뒤 다시 재면 처음과 비교합니다.':`${test.metric}을 잽니다. 훈련 전에 한 번 재 두면 나아진 정도를 볼 수 있습니다.`}</p>}
  </section>
  <section><div className="problem-routine-head"><h3>오늘의 루틴</h3>
    <div className="problem-minutes" role="group" aria-label="루틴 시간">{[...new Set([...MINUTES,c.minutes])].sort((a,b)=>a-b).map(minutes=>
     <button type="button" key={minutes} aria-pressed={c.minutes===minutes} onClick={()=>setMinutes(c.id,minutes)}>{minutes}분</button>)}</div></div>
   <ol className="problem-steps">{steps.map((part,i)=><StepRow key={part.step.id} part={part} next={next.kind==='step'&&next.index===i}/>)}</ol>
   <p className="problem-verdict">{next.kind==='rest'?'오늘 할 일을 모두 마쳤습니다. 루틴은 내일 다시 시작합니다.'
    :next.kind==='test'&&next.again?'루틴을 마쳤습니다. 테스트로 다시 재 보세요.':'훈련할 때 바뀌는 무기와 설정은 끝나면 원래대로 돌아옵니다.'}</p>
  </section>
 </article>;
}

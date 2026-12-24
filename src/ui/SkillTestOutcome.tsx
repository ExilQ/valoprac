import {ArrowUpRight,Gauge,Play} from 'lucide-react';
import {useApp} from '../app/store';
import type {SessionData} from '../engine/types';
import {TEST_PARTS,testPart} from '../training/skillTest/conditions';
import {changeBetween,nextPart,openAttempt,shownScore,testBefore,type Change,type SkillResult} from '../training/skillTest/skillTest';
import {useSkillTest} from '../training/skillTest/useSkillTest';
import './skillTest.css';

const CHANGE:Record<Change,string>={up:'늘었습니다',down:'줄었습니다',same:'오차 안의 차이'};
/** How a result compares with the test before: only a difference beyond the error is called a change. */
export function ChangeText({before,now}:{before:SkillResult|undefined;now:SkillResult}){
 if(!before)return <span className="skill-change">비교할 시험 없음</span>;
 const {change,points}=changeBetween(before,now);
 return <span className="skill-change" data-change={change}>{`${points>0?'+':points<0?'−':''}${Math.abs(points)}점`} · <span>{CHANGE[change]}</span></span>;
}

/** On the briefing of each part. */
export function SkillTestBrief(){
 const part=testPart(useApp(s=>s.sessionOptions.skillTest?.part)),attempt=useSkillTest(s=>s.attempt);
 if(!part)return null;
 return <p className="skill-brief"><b>실력 측정</b> {TEST_PARTS.indexOf(part)+1}/{TEST_PARTS.length} · <span>{attempt?.official?'공식 시험':'연습 시험'}</span></p>;
}

/** On the results screen after the last part, or after a part that did not count. */
export function SkillTestOutcome({session}:{session:SessionData}){
 const state=useSkillTest(),start=useApp(s=>s.startSkillTest),setTab=useApp(s=>s.setTab),{last,records}=state;
 if(!session.sessionOptions?.skillTest||last?.session!==session.id)return null;
 const record=records.find(r=>r.id===last.finished),next=nextPart(openAttempt(state,Date.now()));
 if(!record)return next&&<section className="data-card skill-outcome" aria-labelledby="skill-outcome-title">
  <h3 id="skill-outcome-title"><Gauge size={17} aria-hidden="true"/> <span>실력 측정이 남아 있습니다</span></h3>
  <p>{last.counted==='changed'?'시험 도중 무기나 훈련 조건이 바뀌어 이 항목을 기록하지 않았습니다.':'끝까지 하지 않아 이 항목을 기록하지 않았습니다.'}</p>
  <p className="skill-note">공식 시험에서는 한 항목만 한 번 다시 할 수 있습니다. 더 다시 하면 연습 시험이 됩니다.</p>
  <button type="button" className="primary-button" onClick={()=>start()}><Play size={16} fill="currentColor" aria-hidden="true"/> <span>이어서 측정하기</span></button>
 </section>;
 const before=testBefore(records,record);
 return <section className="data-card skill-outcome" aria-labelledby="skill-outcome-title">
  <h3 id="skill-outcome-title"><Gauge size={17} aria-hidden="true"/> <span>{record.official?'실력 측정 완료':'연습 시험 완료'}</span></h3>
  <ul className="skill-lines">{TEST_PARTS.map(({skill,title})=>{const now=record.results[skill];
   return <li key={skill}><b>{title}</b>{now?<><span className="skill-points">{shownScore(now.score)}<small>점</small></span><ChangeText before={before?.results[skill]} now={now}/></>
    :<span className="skill-change">기록이 모자라 점수를 내지 못했습니다</span>}</li>;})}</ul>
  <p className="skill-note">{record.official?'점수는 이 훈련장의 자체 기준이며, 다른 사람과 비교한 순위가 아닙니다.':'오늘의 공식 시험은 이미 했으므로 이번 점수는 단계에 반영하지 않습니다.'}</p>
  <button type="button" className="primary-button" onClick={()=>setTab('history','skill-test')}><span>단계와 추이 보기</span> <ArrowUpRight size={15} aria-hidden="true"/></button>
 </section>;
}

import {ArrowUpRight,Play} from 'lucide-react';
import {TAB_PATHS,shouldNavigateLocally} from '../app/navigation';
import {useApp} from '../app/store';
import {TEST_PARTS} from '../training/skillTest/conditions';
import {nextPart,officialLeft,openAttempt} from '../training/skillTest/skillTest';
import {useSkillTest} from '../training/skillTest/useSkillTest';
import './skillTest.css';

/** 13.38, training page: what the skill test asks for, and its start button. The results are on the history page. */
export function SkillTestSetup(){
 const state=useSkillTest(),start=useApp(s=>s.startSkillTest),setTab=useApp(s=>s.setTab),now=Date.now();
 const open=openAttempt(state,now),next=nextPart(open),official=open?open.official:officialLeft(state,now);
 return <section className="utility-task-panel skill-setup" aria-labelledby="skill-setup-title">
  <header className="training-brief">
   <h2 className="training-brief-title" id="skill-setup-title">실력 측정</h2>
   <p className="training-brief-description">누구에게나 같은 조건으로 여섯 가지 기술을 차례로 잽니다. 감도와 조준선은 내 설정을 그대로 쓰고, 무기와 표적은 시험이 정합니다.</p>
  </header>
  <ol className="skill-parts">{TEST_PARTS.map(part=><li key={part.skill} data-done={open?.done.includes(part.skill)||undefined}>
   <b>{part.title}</b><span>{part.how}</span><small>{open?.done.includes(part.skill)?'완료':part.skill===next?'다음':`${part.seconds}초`}</small></li>)}</ol>
  <p className="skill-kind">{official?'오늘의 공식 시험':'연습 시험 · 단계에 반영하지 않음'}</p>
  <button type="button" className="start-button" onClick={()=>start()}><span><strong>{open?.done.length||open?.begun?'이어서 측정하기':'실력 측정 시작'}</strong></span>
   <Play size={18} fill="currentColor" aria-hidden="true"/></button>
  <p className="start-note">약 6분 걸립니다. 하루의 첫 시험만 단계에 반영하고, 그다음부터는 연습으로 남깁니다.</p>
  <p className="start-note"><a href={`${TAB_PATHS.history}#skill-test`} onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();setTab('history','skill-test');}}}>
   <span>측정 결과 보기</span><ArrowUpRight size={13} aria-hidden="true"/></a></p>
 </section>;
}

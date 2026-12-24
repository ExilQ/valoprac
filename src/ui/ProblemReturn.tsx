import {ArrowLeft,RotateCcw} from 'lucide-react';
import {useApp} from '../app/store';
import type {SessionData} from '../engine/types';
import {isRun} from '../training/coach/problems/runs';
import {startProblemRun,useProblemRun} from '../training/coach/problems/problemRun';
import './problemReturn.css';

/** After a training the AI coach started: back to the coach, or the same conditions again. */
export function ProblemReturn({session,retry=true}:{session:SessionData;retry?:boolean}){
 const last=useProblemRun(s=>s.last),setTab=useApp(s=>s.setTab);
 // createdAt is when the session ended, so an earlier record of the same training never matches.
 if(!last||session.createdAt<last.startedAt)return null;
 const counted=isRun(session,last.run);
 return <section className="data-card problem-return" aria-label="AI 코치 훈련">
  <div><p className="problem-return-title"><span>AI 코치 훈련</span> · <span>{last.title}</span></p>
   <p className="problem-return-note">{counted?'결과를 기록했습니다. 코치 화면에서 다음 단계를 확인하세요.':'끝까지 하지 않아 기록에 넣지 않았습니다.'}</p></div>
  <div className="problem-return-actions">
   {retry&&<button type="button" className="secondary-button" onClick={()=>startProblemRun(last.title,last.run)}><RotateCcw size={15} aria-hidden="true"/> <span>한 번 더 하기</span></button>}
   <button type="button" className="primary-button" onClick={()=>setTab('coach')}><ArrowLeft size={15} aria-hidden="true"/> <span>AI 코치로 돌아가기</span></button>
  </div>
 </section>;
}

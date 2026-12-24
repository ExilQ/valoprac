import {useEffect,useState} from 'react';
import {Play,RotateCcw} from 'lucide-react';
import {useApp} from '../app/store';
import {useWelcome} from '../app/welcome';
import type {SessionData} from '../engine/types';
import {coachAfterSave} from '../training/coach/coachHook';
import {drillOf} from '../training/coach/drillConditions';
import {runSeconds,type DailyRun} from '../training/daily/daily';
import {prepareDaily,useOpenDaily} from './DailyTraining';
import {strength,type Strength} from './welcomeStrength';
import {WelcomeSteps} from './WelcomeSteps';

const PRAISE:Record<Strength['kind'],{title:string;unit:string;note:string}>={
 firstShot:{title:'첫 발이 정확합니다',unit:'%',note:'새 표적에 쏜 첫 발이 머리에 맞은 비율입니다.'},
 headshot:{title:'머리를 잘 맞힙니다',unit:'%',note:'쏜 총알이 머리에 맞은 비율입니다.'},
 hit:{title:'표적을 놓치지 않습니다',unit:'%',note:'쏜 총알이 표적에 맞은 비율입니다.'},
 started:{title:'첫 기록을 남겼습니다',unit:'개 제거',note:'다음 훈련부터 이 기록과 비교해 드립니다.'},
};

/** The last step of the first visit: one thing that went well and one training to do next. */
export function WelcomeResult({session}:{session:SessionData}){
 const good=strength(session.summary),startTrial=useWelcome(s=>s.startTrial),{state,open}=useOpenDaily();
 const [run,setRun]=useState<DailyRun|null>(null);
 useEffect(()=>{if(!good)return;let live=true;
  // The coach has to know the trial before it can plan from it.
  void coachAfterSave(session,useApp.getState().history).then(()=>prepareDaily())
   .then(made=>{if(live)setRun(made);}).catch(()=>{/* The button makes the routine itself. */});
  return()=>{live=false;};},[session.id]);
 const focus=run?.steps.find(step=>step.kind==='focus'),next=drillOf(focus?.drill);
 return <section className="welcome-card welcome-result" aria-labelledby="welcome-result-title"><WelcomeSteps current={2}/>
  {good?<><h2 id="welcome-result-title">첫 훈련을 마쳤습니다</h2>
   <dl>
    <div><dt>잘한 점</dt><dd><strong>{PRAISE[good.kind].title}</strong><b className="welcome-value">{good.value}<span>{PRAISE[good.kind].unit}</span></b><p>{PRAISE[good.kind].note}</p></dd></div>
    <div><dt>다음 훈련</dt><dd><strong>{next?.title??'오늘의 훈련'}</strong>
     <p>오늘의 훈련에 넣어 두었습니다. 손풀기부터 실전 적용까지 차례로 이어집니다.</p></dd></div>
   </dl>
   <div className="welcome-actions"><button type="button" className="primary-button" disabled={state==='busy'} onClick={()=>open()}>
     <Play size={16} fill="currentColor" aria-hidden="true"/><span>오늘의 훈련 시작</span></button>
    {run&&<span className="welcome-time">약 {Math.ceil(runSeconds({steps:run.steps.filter(step=>!step.done)})/60)}분</span>}
    <button type="button" className="secondary-button" onClick={()=>useApp.getState().menu()}>다른 훈련 둘러보기</button></div>
   {state==='failed'&&<p role="alert">훈련을 준비하지 못했습니다. 다시 눌러 주세요.</p>}</>
  :<><h2 id="welcome-result-title">아직 맞힌 표적이 없습니다</h2><p>표적의 머리에 조준점을 올리고 왼쪽 버튼을 누르세요. 한 번 더 하면 결과를 보여 드립니다.</p>
   <div className="welcome-actions"><button type="button" className="primary-button" onClick={startTrial}><RotateCcw size={16} aria-hidden="true"/><span>1분 체험 다시 하기</span></button>
    <button type="button" className="secondary-button" onClick={()=>useApp.getState().menu()}>훈련장으로 가기</button></div></>}
 </section>;
}

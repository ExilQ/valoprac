import {useEffect,useState} from 'react';
import {MessageCircle,Sparkles} from 'lucide-react';
import {useAssistant} from './assistantStore';
import type {SessionData} from '../engine/types';
import {useApp} from '../app/store';
import {CoachCard} from './CoachCard';
import {useLocale} from '../i18n/locale';
import {coachAfterSave} from '../training/coach/coachHook';
import type {CoachOutlookState,CoachStanding,CoachView} from '../training/coach/aiCoach';

const STANDING:Record<CoachStanding,string>={best:'최근 최고',better:'평소보다 좋음',usual:'평소 수준',worse:'평소보다 아쉬움',worst:'최근 가장 낮음',first:'첫 기록'};

const OUTLOOK_MARK:Record<CoachOutlookState,string>={plateau:'⏸',declining:'↘',improving:'↗'};

/**
 * 13.13 results-screen card from the AI coach. The coach writes Korean only, so the card shows in Korean.
 * 13.18: the coach's OpenUI card is drawn when it was built; the plain layout below is the fallback.
 */
export function CoachPanel({session,history}:{session:SessionData;history:readonly SessionData[]}){
  const locale=useLocale();
  const startDrill=useApp(x=>x.startDrill),openCoach=useAssistant(x=>x.toggle);
  const [view,setView]=useState<CoachView|null>(null);
  useEffect(()=>{let live=true;setView(null);void coachAfterSave(session,history).then(v=>{if(live)setView(v);});return()=>{live=false;};
  // History only seeds the coach on first use; a refreshed list must not run it again.
  },[session.id]);
  if(locale!=='ko'||!view||view.sessionId!==session.id)return null;
  return <section className="data-card coach-panel" aria-label="AI 코치">
    <h3><span className="coach-panel-title"><Sparkles size={16} aria-hidden="true"/> AI 코치</span><span>내 최근 기록과 비교</span></h3>
    {view.card?<CoachCard card={view.card} onDrill={startDrill}/>:<>
    <p className="coach-headline">{view.headline}</p>
    {view.achievements.map(text=><p className="coach-achievement" key={text}>★ {text}</p>)}
    <div className="data-rows">{view.metrics.map(m=><span key={m.label} title={m.meaning}>
      {m.label}<b>{m.value} · {STANDING[m.standing]}{m.usual?` (평소 ${m.usual})`:''}</b></span>)}</div>
    {view.cause&&<p className="field-note">빗나간 이유 · {view.cause}</p>}
    {view.focus&&<p className="field-note">다음 연습 · {view.focus}</p>}
    {view.outlook.length>0&&<div className="coach-outlook" aria-label="성장 흐름">
      <p className="coach-outlook-title">성장 흐름</p>
      {view.outlook.map(o=><p className={`coach-outlook-line coach-outlook-${o.state}`} key={o.text}>{OUTLOOK_MARK[o.state]} {o.text}</p>)}
    </div>}
    {view.tip&&<p className="field-note">{view.tip}</p>}
    {view.metrics.some(m=>m.caution)&&<p className="field-note">기록이 적은 지표는 한 세션 값이 크게 흔들릴 수 있어요.</p>}
    </>}
    {/* 13.62: the same coach as the top bar's, so a question about this result continues there. */}
    <button type="button" className="secondary-button coach-panel-ask" onClick={()=>openCoach(true,'chat')}><MessageCircle size={15} aria-hidden="true"/> AI 코치에게 더 묻기</button>
  </section>;
}

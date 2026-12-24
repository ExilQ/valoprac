import {BAND_NAMES,FLOOR_NAMES,KIND_NAMES,STAGE_NAMES,asksDistance,asksFloor,sideName,type ListenLive,type ListenResult,type ListenSource} from '../training/listen/listenTypes';
import {trainingKeyLabel} from './trainingPresentation';
import './listen.css';

const KEYS=[1,2,3] as const;
function Choices({names}:{names:Readonly<Record<1|2|3,string>>}){
  return <span className="listen-keys">{KEYS.map(n=><span key={n}><kbd>{n}</kbd> <span>{names[n]}</span></span>)}</span>;
}
/** Where the sound was, and what the player said. */
function Answer({source:s,stage}:{source:ListenSource;stage:ListenResult['stage']}){
  const right=(ok:boolean)=>ok?'listen-right':'listen-wrong';
  return <p className="listen-answer"><b><span>{KIND_NAMES[s.kind]}</span> · <span>{sideName(s.bearing)}</span> · {Math.round(s.distance)}m
    {asksFloor(stage)&&<> · <span>{FLOOR_NAMES[s.floor]}</span></>}</b>
    {s.answer?<span>
      <span className={right(s.error!<=20)}><span>각도 오차</span> {Math.round(s.error!)}°{s.mirrored&&<> · <span>앞뒤를 바꿔 들음</span></>}</span>
      {asksDistance(stage)&&<> · <span className={right(s.answer.band===s.band)}>{s.answer.band===s.band?'거리 맞음':`거리는 ${BAND_NAMES[s.band]}`}</span></>}
      {asksFloor(stage)&&<> · <span className={right(s.answer.floor===s.floor)}>{s.answer.floor===s.floor?'층 맞음':'층 틀림'}</span></>}
    </span>:<span className="listen-wrong">시간 안에 답하지 못함</span>}</p>;
}
/** The whole training screen of the hearing drill. Until the answer is shown it says only what to do next. */
export function ListenHud({live,replayKey='KeyR'}:{live:ListenLive;replayKey?:string}){
  const {phase,result}=live,answering=phase==='direction'||phase==='distance'||phase==='floor';
  return <section className="duel-hud listen-hud" aria-label="소리로 위치 맞히기" data-phase={phase}>
    <span className="duel-round">{live.index+1} / {live.goal} · <span>{`${live.stage}단계`}</span> · <span>{STAGE_NAMES[live.stage]}</span></span>
    <div aria-live="polite">
      {(phase==='wait'||phase==='listen')&&<strong className="listen-ask">{phase==='wait'?'잠시 뒤 소리가 납니다':'소리를 듣는 중'}</strong>}
      {phase==='direction'&&<strong className="listen-ask">{live.stage===5?'총성 말고 발소리가 난 쪽을 쏘세요':live.people>1?`${live.person}번째 소리가 난 쪽을 쏘세요`:'소리가 난 쪽을 쏘세요'}</strong>}
      {phase==='distance'&&<><strong className="listen-ask">얼마나 멀었나요?</strong><Choices names={BAND_NAMES}/></>}
      {phase==='floor'&&<><strong className="listen-ask">어느 층이었나요?</strong><Choices names={FLOOR_NAMES}/></>}
      {result&&result.sources.map((source,i)=><Answer key={i} source={source} stage={result.stage}/>)}
    </div>
    {answering&&<span className="duel-round"><span>{`${Math.ceil(live.left)}초 남음`}</span>{' · '}
      {live.replaysLeft>0?<><kbd>{trainingKeyLabel(replayKey)}</kbd> <span>{`다시 듣기 ${live.replaysLeft}번`}</span></>:<span>다시 듣기를 모두 썼습니다</span>}</span>}
  </section>;
}

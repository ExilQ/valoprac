import {Gauge,Minus,Plus} from 'lucide-react';
import {useApp} from '../app/store';
import {ADAPTIVE_MEASURING,canShift,firstAdaptiveState,type AdaptiveDirection,type AdaptiveLive,type AdaptiveRecord,type AdaptiveTraining} from '../training/adaptive/adaptive';
import {useAdaptive} from '../training/adaptive/useAdaptive';
import './adaptiveBot.css';

/** 13.42 adaptive bot: its difficulty in the duel setup, the pause menu, the HUD and the results. */
export const AUTO_SKILL_LABEL='자동 (내 실력에 맞춤)';
const points=(difficulty:number)=>Math.round(difficulty*100);
const percent=(rate:number)=>`${Math.round(rate*100)}%`;

function Buttons({harder,easier,onShift}:{harder:boolean;easier:boolean;onShift:(direction:AdaptiveDirection)=>void}){
  return <div className="adaptive-buttons" role="group" aria-label="봇 난도 직접 조절">
    <button type="button" className="secondary-button" disabled={!easier} onClick={()=>onShift('easier')}><Minus size={14} aria-hidden="true"/> 더 쉽게</button>
    <button type="button" className="secondary-button" disabled={!harder} onClick={()=>onShift('harder')}><Plus size={14} aria-hidden="true"/> 더 어렵게</button>
  </div>;
}
/** The difficulty, or how far the first measurement has come. */
function Level({difficulty,fights}:{difficulty:number;fights:number}){
  return fights<ADAPTIVE_MEASURING?<>봇 난도 측정 중 <b>{fights} / {ADAPTIVE_MEASURING}</b></>:<>봇 난도 <b>{points(difficulty)} / 100</b></>;
}

/** Below a training's choices: where the next bot starts. `always`: the training sets the combat mode itself. */
export function AdaptiveSetup({training='duel',always=false}:{training?:AdaptiveTraining;always?:boolean}){
  const skill=useApp(x=>x.settings.defenderSkill),fighting=useApp(x=>always||x.settings.combatMode==='gunfight');
  const state=useAdaptive(x=>x.trainings[training])??firstAdaptiveState(skill),shift=useAdaptive(x=>x.shift);
  if(!fighting)return <p className="field-note">자동 난도는 전투 방식이 교전 훈련일 때만 움직입니다. 지금은 고른 실력으로 시작합니다.</p>;
  return <div className="adaptive-line">
    <p aria-live="polite"><Gauge size={16} aria-hidden="true"/> <span><Level difficulty={state.difficulty} fights={state.fights}/></span> <span>목표 승률 <b>{percent(state.targetWinRate)}</b></span></p>
    <Buttons harder={canShift(state,'harder')} easier={canShift(state,'easier')} onShift={direction=>shift(training,skill,direction)}/>
  </div>;
}
export function AdaptivePause({live,onShift}:{live:AdaptiveLive;onShift:(direction:AdaptiveDirection)=>void}){
  return <section className="adaptive-line" aria-label="봇 난도">
    <p aria-live="polite"><Gauge size={16} aria-hidden="true"/> {live.active
      ?<><span><Level difficulty={live.difficulty} fights={live.fights}/></span> <span>목표 승률 <b>{percent(live.target)}</b></span></>
      :<span>자동 난도를 꺼 두었습니다. 이 라운드는 난도 계산에 넣지 않습니다.</span>}</p>
    {live.active&&<Buttons harder={live.harder} easier={live.easier} onShift={onShift}/>}
  </section>;
}
export function AdaptiveHud({live}:{live:AdaptiveLive}){
  return live.active?<span className="duel-round"><Level difficulty={live.difficulty} fights={live.fights}/></span>:null;
}
/** Results: today's difficulty and how it moved. The buttons belong to the session just played, not to old records. */
export function AdaptiveResult({record,fresh=false}:{record:AdaptiveRecord;fresh?:boolean}){
  const skill=useApp(x=>x.settings.defenderSkill),saved=useAdaptive(x=>x.trainings[record.training]),shift=useAdaptive(x=>x.shift);
  const {state,rounds}=record,change=points(state.difficulty)-points(record.from),wins=rounds.filter(r=>r.result==='win').length,next=fresh&&saved?saved:state;
  return <section className="data-card adaptive-result" aria-label="봇 난도">
    <h3><Gauge size={18} aria-hidden="true"/> 오늘의 봇 난도<span>{state.fights<ADAPTIVE_MEASURING?<>측정 중 {state.fights} / {ADAPTIVE_MEASURING}</>:<>{points(state.difficulty)} / 100</>}</span></h3>
    <div className="data-rows">
      <span>지난번과의 차이<b>{record.before<ADAPTIVE_MEASURING?'첫 측정':change?`${change>0?'+':'−'}${Math.abs(change)}`:'그대로'}</b></span>
      <span>난도에 반영한 라운드<b>{rounds.length}</b></span>
      <span>이번 승률<b>{rounds.length?percent(wins/rounds.length):'—'}</b></span>
      <span>목표 승률<b>{percent(state.targetWinRate)}</b></span>
    </div>
    {state.difficulty<=0&&rounds.length>0&&<p className="field-note">가장 쉬운 봇입니다. 승률이 목표보다 낮아도 더 쉬워지지 않습니다.</p>}
    {state.difficulty>=1&&rounds.length>0&&<p className="field-note">가장 어려운 봇입니다. 승률이 목표보다 높아도 더 어려워지지 않습니다.</p>}
    {fresh&&<div className="adaptive-line"><p aria-live="polite"><span>다음 봇 난도 <b>{points(next.difficulty)} / 100</b></span> <span>목표 승률 <b>{percent(next.targetWinRate)}</b></span></p>
      <Buttons harder={canShift(next,'harder')} easier={canShift(next,'easier')} onShift={direction=>shift(record.training,skill,direction)}/></div>}
  </section>;
}

/** After a real-time 1:1: play again in the same room, while it is open. */
import {DoorOpen,LogOut,RotateCcw} from 'lucide-react';
import {message} from '../i18n/locale';
import {useApp} from '../app/store';
import {linkOpen,useVersus} from '../versus/store';
import {useNow} from './QuickMatchStatus';
import {Latency,RulesPicker,RulesSummary} from './VersusRules';
import './versus.css';

export function VersusRematch(){
 const s=useVersus(),setTab=useApp(x=>x.setTab),now=useNow(s.rematchUntil!==null),open=linkOpen(s)&&s.rematchUntil!==null;
 const lobby=()=>{s.leave();setTab('versus');};
 // A party room waits for a player who dropped out; a quick-match room is gone once they leave.
 const state=!open?s.status==='left'?'상대가 나갔습니다. 이 방에서는 더 할 수 없습니다.':s.status==='closed'?'대결 서버와 연결이 끊겨 방이 닫혔습니다.'
   :s.status==='outdated'?s.error:'방이 닫혔습니다.'
  :s.reconnecting?'연결이 끊겨 다시 연결하는 중…'
  :s.peerAway?'상대 연결이 끊겨 돌아오기를 기다리는 중…'
  :!s.peer?'상대가 방을 나갔습니다. 방 코드로 다시 들어올 수 있습니다.'
  :!s.compatible?'상대와 연결을 확인하는 중…'
  :s.ready?'상대가 누르기를 기다리는 중입니다.':s.peerReady?'상대가 다시 붙기를 눌렀습니다.':'둘 다 누르면 바로 시작합니다.';
 return <section className="data-card versus-card versus-rematch" aria-labelledby="versus-rematch-title">
  <h3 id="versus-rematch-title"><RotateCcw size={17} aria-hidden="true"/> 다시 붙기
   {open&&<span className="versus-clock">{message('time.seconds',{seconds:Math.max(0,Math.ceil((s.rematchUntil!-now)/1000))})}</span>}</h3>
  {open&&<p className="versus-room">이 방에서 <b className="versus-tally" data-locale="literal">{s.score.wins} : {s.score.losses}</b>
   {!s.quick&&<span>방 코드 <i data-locale="literal">{s.code}</i></span>}<Latency ms={s.latency}/></p>}
  <p role="status">{state}</p>
  {open&&(s.quick?<p className="field-note">같은 규칙으로 하고, 결투장은 무작위로 고릅니다.</p>:<RulesSummary setup={s.setup}/>)}
  {open&&!s.quick&&s.role==='host'&&<details className="versus-rule-change"><summary>규칙 바꾸기</summary><RulesPicker setup={s.setup} onChange={s.setSetup}/></details>}
  <div className="versus-actions">
   {open&&<button type="button" className="primary-button" disabled={!s.peer||!s.compatible} onClick={()=>s.setReady(!s.ready)}>
    <RotateCcw size={16}/> {s.ready?'취소':'다시 붙기'}</button>}
   <button type="button" className="secondary-button" onClick={lobby}>{open?<LogOut size={15}/>:<DoorOpen size={15}/>} {open?'방 나가기':'1:1 대결로 가기'}</button>
  </div>
 </section>;
}

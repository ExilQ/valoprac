/**
 * Quick match in the background: the search keeps going while the player trains,
 * so the pause menu can start or cancel it, and the training HUD and the other
 * screens show that it is running and when the match is about to start.
 */
import {useEffect,useState} from 'react';
import {LogOut,Search,Users} from 'lucide-react';
import {message} from '../i18n/locale';
import {onlineBusy,quickSearching,useVersus,type VersusState} from '../versus/store';
import './versus.css';

/** A clock for the search and the start countdown, ticking only while shown. */
export function useNow(active:boolean){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{if(!active)return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(timer);},[active]);
 return now;
}

/** Seconds searched so far, and seconds until the match starts once paired. */
export function quickClock(s:Pick<VersusState,'searchSince'|'startsAt'>,now:number){
 return {waited:s.searchSince===null?0:Math.max(0,Math.floor((now-s.searchSince)/1000)),
  startsIn:s.startsAt===null?null:Math.max(0,Math.ceil((s.startsAt-now)/1000))};
}

/** One line on the search, for the HUD and the screens around the lobby. */
function QuickLine({s,now}:{s:VersusState;now:number}){
 const {waited,startsIn}=quickClock(s,now);
 if(s.status==='paired')return <span>상대를 찾았습니다. {startsIn!==null&&<b className="versus-clock">{message('time.seconds',{seconds:startsIn})}</b>} 뒤 결투장으로 이동합니다.</span>;
 if(s.status==='connecting')return <span>자동찾기 서버에 연결하는 중…</span>;
 return <span>자동찾기 중 <b className="versus-clock">{message('time.seconds',{seconds:waited})}</b></span>;
}

/** Training HUD and app shell: shown only while a search runs. `cancel` adds a button (not while the pointer is locked). */
export function QuickMatchBadge({cancel=false}:{cancel?:boolean}){
 const s=useVersus(),active=quickSearching(s),now=useNow(active);
 if(!active)return null;
 return <div className={`quick-match-badge${s.status==='paired'?' found':''}`} role="status" aria-live="polite">
  <Search size={14} aria-hidden="true"/><QuickLine s={s} now={now}/>
  {cancel&&<button type="button" className="secondary-button" onClick={()=>s.leave()}>{s.status==='paired'?'이번 상대 거절':'찾기 취소'}</button>}
 </div>;
}

/** Pause menu: start, follow or cancel a quick match without leaving the training. */
export function QuickMatchPanel(){
 const s=useVersus(),searching=quickSearching(s),now=useNow(searching);
 return <section className="pause-quick-match" aria-labelledby="pause-quick-match-title">
  <h3 id="pause-quick-match-title"><Users size={16} aria-hidden="true"/> <span>1:1 자동찾기</span></h3>
  {onlineBusy(s)?<p className="field-note" role="status">{s.started?'1:1 대결 중에는 자동찾기를 할 수 없습니다.'
   :'1:1 방에 있는 동안에는 자동찾기를 할 수 없습니다. 방에서 나가면 찾을 수 있습니다.'}</p>
   :searching?<>
    <p role="status"><QuickLine s={s} now={now}/></p>
    {/* 13.55: an opponent found during the countdown can still be turned down. */}
    <button type="button" className="secondary-button" onClick={()=>s.leave()}><LogOut size={15}/> {s.status==='paired'?'이번 상대 거절':'찾기 취소'}</button>
   </>
   :<>
    <p className="field-note">훈련을 계속하면서 다른 사람을 찾습니다. 상대를 찾으면 바로 결투장으로 이동합니다.</p>
    <button type="button" className="secondary-button" onClick={()=>s.findMatch()}><Search size={15}/> 자동찾기</button>
    {s.notice&&<p className="field-note" role="status">{s.notice}</p>}
   </>}
  {s.error&&<p className="inline-notice" role="alert">{s.error}</p>}
 </section>;
}

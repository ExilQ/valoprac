/** 13.10 real-time 1:1: the lobby card on the home screen. */
import {useEffect,useState} from 'react';
import {Copy,DoorOpen,LogOut,Play,Users} from 'lucide-react';
import {translateText} from '../i18n/locale';
import {inviteURL,ROOM_CODE_LENGTH,VERSUS_FIRST_TO,type VersusMap} from '../versus/protocol';
import {readVersusInvite,useVersus} from '../versus/store';
import './challenge.css';
import './versus.css';

const MAPS:{id:VersusMap;label:string}[]=[{id:'duel',label:'1:1 결투장'},{id:'duel-close',label:'근접 결투실'}];

function shareText(){return `${translateText('VALOPRAC 실시간 1:1 초대')}`;}

export function VersusLobby(){
 const s=useVersus(),[code,setCode]=useState(''),[copied,setCopied]=useState('');
 useEffect(()=>{const invite=readVersusInvite();if(invite)setCode(invite);},[]);
 const url=s.code?inviteURL(s.code,typeof window==='undefined'?undefined:window.location.origin):'';
 const copy=async()=>{if(!url)return;
  try{if(typeof navigator.share==='function'){await navigator.share({title:'VALOPRAC',text:shareText(),url});setCopied('초대 링크를 보냈습니다.');return;}}
  catch(error){if(error instanceof DOMException&&error.name==='AbortError')return;}
  try{await navigator.clipboard.writeText(url);setCopied('초대 링크를 복사했습니다. 친구에게 보내세요.');}catch{setCopied('복사하지 못했습니다. 방 코드를 직접 알려 주세요.');}};
 const inRoom=!!s.link&&s.status!=='closed'&&s.status!=='error'&&s.status!=='full';
 return <section className="data-card challenge-card versus-card" aria-labelledby="versus-title">
  <h3 id="versus-title"><Users size={17} aria-hidden="true"/> <span>실시간 1:1 대결</span><em className="versus-beta">베타</em></h3>
  {!inRoom&&<>
   <p>친구와 같은 결투장에서 실시간으로 맞붙습니다. 먼저 {VERSUS_FIRST_TO}라운드를 이기면 승리합니다.</p>
   {s.invite&&<p className="field-note">초대받은 방 코드가 입력되어 있습니다. 참가를 누르세요.</p>}
   <div className="versus-actions">
    <button className="primary-button" onClick={()=>s.create()}><DoorOpen size={16}/> 방 만들기</button>
    <form className="versus-join" onSubmit={e=>{e.preventDefault();s.join(code);}}>
     <input aria-label="방 코드" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} maxLength={ROOM_CODE_LENGTH} placeholder="방 코드" autoComplete="off" spellCheck={false} inputMode="text"/>
     <button className="secondary-button" type="submit">참가</button>
    </form>
   </div>
  </>}
  {inRoom&&<>
   <p className="versus-room">방 코드 <b data-locale="literal">{s.code}</b>{s.role&&<span>{s.role==='host'?'방장':'참가자'}</span>}</p>
   {s.status==='connecting'&&<p role="status">대결 서버에 연결하는 중…</p>}
   {s.status==='waiting'&&<p role="status">상대를 기다리는 중입니다. 초대 링크나 방 코드를 친구에게 보내세요.</p>}
   {s.status==='paired'&&<p role="status">{s.role==='host'?'상대가 들어왔습니다. 결투장을 고르고 시작하세요.':'방장이 시작하면 바로 결투장으로 이동합니다.'}</p>}
   {s.role==='host'&&<div className="versus-maps" role="group" aria-label="결투장">
    {MAPS.map(m=><button key={m.id} aria-pressed={s.map===m.id} className={s.map===m.id?'primary-button':'secondary-button'} onClick={()=>s.setMap(m.id)}>{m.label}</button>)}</div>}
   <div className="versus-actions">
    {s.role==='host'&&<button className="primary-button" disabled={s.status!=='paired'} onClick={()=>s.go()}><Play size={16}/> 대결 시작</button>}
    <button className="secondary-button" onClick={()=>void copy()}><Copy size={15}/> 초대 링크</button>
    <button className="secondary-button" onClick={()=>s.leave()}><LogOut size={15}/> 나가기</button>
   </div>
   {copied&&<p className="field-note" role="status">{copied}</p>}
   <p className="field-note">각자 고른 무기와 감도로 싸웁니다. 맞았는지는 쏜 사람 화면을 기준으로 판정합니다.</p>
  </>}
  {s.error&&<p className="inline-notice" role="alert">{s.error}</p>}
 </section>;
}

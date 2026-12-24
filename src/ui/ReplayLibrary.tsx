import {useEffect,useRef,useState} from 'react';
import {localeTag} from '../i18n/locale';
import {accountMessage,deleteAccountReplay,LINK_PATH,LINK_RESULTS,loadAccount,loadReplays,openAccountReplay,
 replayKey,saveReplay,unlinkAccount,useReplayAccount,type AccountReplay} from '../app/replayAccount';
import type {ReplayRecording} from '../engine/replay/types';
import type {SessionData} from '../engine/types';
import {envelope,errorMessage,readReplayFile,ReplayViewer} from './ReplayViewer';
import {scenarioTitleIsLiteral,trainingTitle} from './trainingPresentation';
import {replayTime} from './replayTransport';
import './replayViewer.css';

interface Row {key:string;title:string;literal:boolean;at:number;seconds:number;kills:number;account?:string;local?:SessionData;}
type Held=Pick<AccountReplay,'id'|'session'|'title'|'literal'|'at'|'seconds'|'kills'>;
/** One list of what the account and this browser hold, newest first; a replay in both is one row. */
export function replayRows(local:readonly SessionData[],account:readonly Held[]):Row[]{
 const rows=new Map<string,Row>();
 for(const s of local)rows.set(s.id,{key:s.id,local:s,title:trainingTitle(s.mode,s.settings,s.sessionOptions),literal:scenarioTitleIsLiteral(s.sessionOptions),at:s.createdAt,seconds:s.duration,
  kills:s.summary.eliminations});
 for(const r of account){const held=r.session?rows.get(r.session):undefined;
  if(held)held.account=r.id;else rows.set(r.id,{key:r.id,title:r.title,literal:r.literal,at:r.at,seconds:r.seconds,kills:r.kills,account:r.id});}
 return [...rows.values()].sort((a,b)=>b.at-a.at);
}
/** Reads what the way back from Google says, and takes it off the address so a reload does not repeat it. */
function linkResult(){
 if(typeof location==='undefined')return'';
 const query=new URLSearchParams(location.search),result=query.get('account');if(result===null)return'';
 query.delete('account');const rest=query.toString();
 try{history.replaceState(history.state,'',location.pathname+(rest?'?'+rest:'')+location.hash);}catch{/* shown again after a reload */}
 return LINK_RESULTS[result]??'';
}
export function ReplayLibrary({sessions}:{sessions:SessionData[]}){
 const {status,email,replays,next,saves}=useReplayAccount();
 const [selected,setSelected]=useState<{key:string;recording:ReplayRecording;session?:SessionData;inAccount?:boolean}|null>(null);
 const [message,setMessage]=useState(''),[notice,setNotice]=useState(''),[importing,setImporting]=useState(false),[busy,setBusy]=useState(''),[asked,setAsked]=useState('');
 const viewer=useRef<HTMLDivElement>(null);
 const available=sessions.filter(s=>envelope(s.replay)).slice(0,40),linked=status==='linked';
 useEffect(()=>{const result=linkResult();if(result)setNotice(result);void loadAccount(!!result);},[]);
 const refresh=async(more=false)=>{setBusy('list');setMessage('');try{await loadReplays(more);}catch(error){setMessage(accountMessage(error));}finally{setBusy('');}};
 useEffect(()=>{if(linked)void refresh();},[linked]);
 useEffect(()=>{if(selected)viewer.current?.scrollIntoView({block:'start'});},[selected]);
 const load=async(file:File|undefined)=>{if(!file)return;
  setImporting(true);setMessage('');
  try{const recording=await readReplayFile(file);setSelected({key:'file-'+Date.now(),recording});}
  catch(error){setMessage(`파일을 열지 못했습니다. ${errorMessage(error)}`);}finally{setImporting(false);}};
 const watch=async(row:Row)=>{setMessage('');
  if(row.local?.replay){setSelected({key:row.key,recording:row.local.replay,session:row.local});return;}
  setBusy(row.key);
  try{const bytes=await openAccountReplay(row.account!);
   setSelected({key:row.key,inAccount:true,recording:await readReplayFile({size:bytes.length,arrayBuffer:async()=>bytes.buffer})});}
  catch(error){setMessage(error instanceof Error?error.message:accountMessage(error));}finally{setBusy('');}};
 const remove=async(row:Row)=>{setBusy(row.key);setMessage('');setAsked('');
  try{await deleteAccountReplay(row.account!);}catch(error){setMessage(accountMessage(error));}finally{setBusy('');}};
 const unlink=async()=>{setBusy('unlink');setMessage('');setNotice('');
  try{await unlinkAccount();setNotice('이 브라우저의 연동을 해제했습니다. 저장한 리플레이는 구글 계정에 남아 있으며, 다시 연동하면 보입니다.');}
  catch(error){setMessage(accountMessage(error));}finally{setBusy('');}};
 const rows=replayRows(available,linked?replays??[]:[]);
 const waiting=linked&&replays?rows.filter(r=>r.local?.replay&&!r.account&&saves[r.key]!=='saved'):[];
 // One at a time: a slow connection then fails one replay, not all of them.
 const saveAll=async()=>{setBusy('all');setMessage('');
  for(const row of waiting){const replay=row.local!.replay!,key=await replayKey(replay,row.local);await saveReplay(replay,key,row.at);
   const state=useReplayAccount.getState().saves[key];if(typeof state==='object'){setMessage(state.error);break;}}
  setBusy('');};
 const fileInput=<label className="replay-file-input">리플레이 파일 가져오기<input type="file" accept=".vpr,.gz,application/gzip,application/octet-stream" disabled={importing}
  onChange={e=>{void load(e.target.files?.[0]);e.currentTarget.value='';}}/></label>;
 return <>
  <section className="replay-library"><header className="replay-library-heading"><div><h3>리플레이 보관함</h3>
    {linked?<p>훈련이 끝나면 리플레이를 구글 계정에 자동으로 저장합니다. 다른 컴퓨터에서도 연동하면 바로 볼 수 있습니다.</p>
     :status==='unlinked'?<p>구글 계정을 연동하면 훈련이 끝날 때마다 리플레이를 자동으로 저장하고, 어디서든 바로 볼 수 있습니다.</p>
     :<p>호환되는 훈련 기록을 다시 실행하거나 파일을 가져오세요. 파일은 서버로 보내지 않습니다.</p>}</div></header>
   {status==='unlinked'&&<div className="replay-account"><a className="primary-button" href={LINK_PATH}>구글 계정 연동</a>
    <p className="replay-note">이 앱 전용 저장 공간만 사용하며 드라이브의 다른 파일은 볼 수 없습니다. <a href="/privacy.html">개인정보 안내</a></p></div>}
   {linked&&<div className="replay-account"><span>{email?<>연동한 계정 <strong data-locale="literal">{email}</strong></>:'구글 계정 연동됨'}</span>
    {waiting.length>0&&<button type="button" disabled={!!busy} onClick={()=>{void saveAll();}}>
     {busy==='all'?'구글 계정에 저장 중…':`이 브라우저의 리플레이도 저장 (${waiting.length})`}</button>}
    <button type="button" disabled={!!busy} onClick={()=>{void unlink();}}>연동 해제</button></div>}
   {status==='unavailable'&&<div className="replay-library-actions">{fileInput}{importing&&<span role="status">파일 검사 중…</span>}</div>}
   {notice&&<p className="inline-notice" role="status">{notice}</p>}
   {message&&<p className="replay-error" role="alert">{message}</p>}
   {rows.length?<ul className="replay-library-list">{rows.map(row=>{const save=saves[row.key],saving=save==='saving';return <li key={row.key}>
     <div><strong data-locale={row.literal?'literal':undefined}>{row.title}</strong>
      <small>{new Date(row.at).toLocaleDateString(localeTag())} · {replayTime(row.seconds)} · {row.kills}개 제거</small>
      {linked&&<small className="replay-place" data-saved={!!row.account||undefined}>{row.account?'구글 계정에 저장됨':saving?'구글 계정에 저장 중…':'이 브라우저에만 있음'}</small>}</div>
     <div className="replay-row-actions">
      {asked===row.key?<><span>계정에서 삭제할까요?</span>
       <button type="button" onClick={()=>{void remove(row);}}>삭제</button><button type="button" onClick={()=>setAsked('')}>취소</button></>
       :<><button type="button" disabled={!!busy} onClick={()=>{void watch(row);}}>{busy===row.key?'불러오는 중…':'다시 보기'}</button>
        {row.account&&<button type="button" disabled={!!busy} onClick={()=>setAsked(row.key)}>삭제</button>}</>}</div></li>;})}</ul>
    :busy==='list'?<p className="replay-note" role="status">구글 계정에서 목록을 불러옵니다…</p>
    :<p className="replay-note">저장된 리플레이가 없습니다. 리플레이 기록을 지원하는 다음 훈련부터 여기에 표시됩니다. 이전 훈련 통계는 그대로 확인할 수 있습니다.</p>}
   {linked&&next&&<button type="button" disabled={!!busy} onClick={()=>{void refresh(true);}}>이전 리플레이 더 보기</button>}
   {status==='unavailable'?<p className="replay-note">훈련 기록을 삭제하면 함께 보관된 리플레이도 삭제됩니다. 가져온 파일은 이 화면에서만 열리며 자동 저장되지 않습니다.</p>
    :status!=='unknown'&&<details className="replay-old-files"><summary>예전에 내려받은 파일 열기</summary>
     <div className="replay-library-actions">{fileInput}{importing&&<span role="status">파일 검사 중…</span>}</div></details>}
  </section>
  {selected&&<div ref={viewer} className="replay-library-viewer">
   <ReplayViewer key={selected.key} recording={selected.recording} session={selected.session} inAccount={selected.inAccount} autoPlay onClose={()=>setSelected(null)}/></div>}
 </>;
}

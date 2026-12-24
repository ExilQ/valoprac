import {useEffect,useState} from 'react';
import {localeTag} from '../i18n/locale';
import {forgetAccountSync,startAccountSync,syncAccount,useAccountSync} from '../app/accountSync';
import {accountMessage,LINK_PATH,LINK_RESULTS,loadAccount,unlinkAccount,useReplayAccount} from '../app/replayAccount';
import './replayViewer.css';

/** Reads what the way back from Google says, and takes it off the address so a reload does not repeat it. */
function linkResult(){
 if(typeof location==='undefined')return'';
 const query=new URLSearchParams(location.search),result=query.get('account');if(result===null)return'';
 query.delete('account');const rest=query.toString();
 try{history.replaceState(history.state,'',location.pathname+(rest?'?'+rest:'')+location.hash);}catch{/* shown again after a reload */}
 return LINK_RESULTS[result]??'';
}
/** 13.33: the one place that links the Google account. It covers results, preferences and replays, so it stands above
 * the tabs of the history page. A copy of the site without an account server shows nothing here. */
export function AccountPanel(){
 const status=useReplayAccount(s=>s.status),email=useReplayAccount(s=>s.email);
 const {phase,at,message,choice}=useAccountSync();
 const [notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const result=linkResult();if(result)setNotice(result);void loadAccount(!!result);},[]);
 useEffect(()=>{if(status==='linked')startAccountSync();},[status]);
 const unlink=async()=>{setBusy(true);setError('');setNotice('');
  try{await unlinkAccount();await forgetAccountSync();
   setNotice('이 브라우저의 연동을 해제했습니다. 기록과 설정은 이 브라우저와 구글 계정에 그대로 남아 있습니다.');}
  catch(problem){setError(accountMessage(problem));}finally{setBusy(false);}};
 if(status==='unknown'||status==='unavailable')return notice?<p className="inline-notice" role="status">{notice}</p>:null;
 return <section className="data-card account-panel" aria-label="구글 계정 동기화">
  {status==='unlinked'?<div className="replay-account"><a className="primary-button" href={LINK_PATH}>구글 계정 연동</a>
    <p className="replay-note">훈련 기록, 감도·조준점·키 설정, 리플레이를 내 구글 드라이브에 저장해 어느 컴퓨터에서든 이어서 씁니다. 이 앱 전용 저장 공간만 사용하며 드라이브의 다른 파일은 볼 수 없습니다. <a href="/privacy.html">개인정보 안내</a></p></div>
   :<div className="replay-account"><span>{email?<>연동한 계정 <strong data-locale="literal">{email}</strong></>:'구글 계정 연동됨'}</span>
    <span className="account-sync-state" role="status" data-phase={phase}>{phase==='syncing'?'동기화 중…':phase==='error'?'동기화하지 못했습니다'
     :at?<>마지막 동기화 <span data-locale="literal">{new Date(at).toLocaleTimeString(localeTag(),{hour:'2-digit',minute:'2-digit'})}</span></>:''}</span>
    <button type="button" disabled={busy||phase==='syncing'} onClick={()=>{void syncAccount();}}>지금 동기화</button>
    <button type="button" disabled={busy||phase==='syncing'} onClick={()=>{void unlink();}}>연동 해제</button></div>}
  {status==='linked'&&choice&&<div className="account-choice" role="group" aria-labelledby="account-choice-title">
    <p id="account-choice-title"><strong>계정에 저장된 설정이 이 브라우저의 설정과 다릅니다.</strong> 어느 쪽을 쓸까요? 훈련 기록은 이미 합쳤습니다.</p>
    <div><button type="button" className="primary-button" disabled={phase==='syncing'} onClick={()=>{void syncAccount('account');}}>계정 설정 가져오기</button>
     <button type="button" className="secondary-button" disabled={phase==='syncing'} onClick={()=>{void syncAccount('browser');}}>이 브라우저 설정 유지</button></div></div>}
  {notice&&<p className="inline-notice" role="status">{notice}</p>}
  {(error||phase==='error'&&message)&&<p className="replay-error" role="alert">{error||message}</p>}
 </section>;
}

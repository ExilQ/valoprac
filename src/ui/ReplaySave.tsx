import {useEffect,useState} from 'react';
import {LINK_PATH,loadAccount,replayKey,saveReplay,useReplayAccount} from '../app/replayAccount';
import type {ReplayRecording} from '../engine/replay/types';
import type {SessionData} from '../engine/types';

/** Saves one recording to the linked Google account. `fallback` shows where the site has no account link. */
export function ReplaySave({recording,session,saved=false,fallback=null}:{recording:ReplayRecording;session?:SessionData;saved?:boolean;fallback?:React.ReactNode}){
 const status=useReplayAccount(s=>s.status),saves=useReplayAccount(s=>s.saves),replays=useReplayAccount(s=>s.replays);
 const [key,setKey]=useState('');
 useEffect(()=>{void loadAccount();},[]);
 useEffect(()=>{let current=true;setKey('');void replayKey(recording,session).then(value=>{if(current)setKey(value);});return()=>{current=false;};},[recording,session]);
 if(saved)return <span className="replay-saved" role="status">구글 계정에 저장됨</span>;
 if(status==='unavailable')return <>{fallback}</>;
 if(status==='unlinked')return <a className="secondary-button" href={LINK_PATH}>구글 계정 연동하고 자동 저장</a>;
 if(status!=='linked'||!key)return null;
 const state=saves[key]??(replays?.some(r=>r.session===key)?'saved':undefined);
 if(state==='saved')return <span className="replay-saved" role="status">구글 계정에 저장됨</span>;
 return <><button type="button" className="secondary-button" disabled={state==='saving'} onClick={()=>{void saveReplay(recording,key,session?.createdAt??Date.now());}}>
  {state==='saving'?'구글 계정에 저장 중…':state?'구글 계정에 다시 저장':'구글 계정에 저장'}</button>
  {typeof state==='object'&&<span className="replay-save-error" role="alert">{state.error}</span>}</>;
}

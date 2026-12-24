import {lazy,Suspense,useEffect,useState} from 'react';
import type {SessionData} from '../engine/types';
import {ShotTimeline} from './ShotTimeline';
import {SessionHighlights} from './SessionHighlights';
import {ReplaySave} from './ReplaySave';
import {refreshMatches,useMatchReplays} from '../versus/replay/store';
import {MAX_MATCHES} from '../versus/replay/storage';
import './replayViewer.css';

const ReplayViewer=lazy(()=>import('./ReplayViewer').then(m=>({default:m.ReplayViewer})));
const MatchReplayFile=lazy(()=>import('./MatchReplayViewer').then(m=>({default:m.MatchReplayFile})));

/** Opening a recorded moment loads the viewer; ordinary results stay lightweight. */
export function SessionReplay({session}:{session:SessionData}){return session.versus?<MatchReplay session={session}/>:<InputReplay session={session}/>;}

/** A real-time 1:1 has a recording of both players instead, kept on this device for the last few matches. */
function MatchReplay({session}:{session:SessionData}){
 const {matches,saving,failed}=useMatchReplays(),match=matches?.find(m=>m.id===session.id);
 // `at` is a time in the result, or null for the start.
 const [open,setOpen]=useState<{at:number|null}|null>(null),seek=match?(at:number)=>setOpen({at}):undefined;
 useEffect(()=>{void refreshMatches();},[session.id]);
 return <>
  {match&&<section className="data-card session-replay-entry"><h3>1:1 대결 리플레이</h3>
   <p className="field-note">내 시점, 상대 시점, 위에서 보기로 다시 보고, 라운드마다 누가 먼저 보고 쏘았는지 확인합니다.
    최근 {MAX_MATCHES}경기를 이 기기에만 보관하고 서버에는 올리지 않습니다.</p>
   <div className="session-replay-actions"><button type="button" className="secondary-button" onClick={()=>setOpen({at:null})}>처음부터 다시 보기</button></div></section>}
  {!match&&saving===session.id&&<p className="inline-notice" role="status">리플레이를 저장하는 중입니다…</p>}
  {!match&&failed===session.id&&<p className="inline-notice" role="alert">이 경기의 리플레이를 저장하지 못했습니다. 결과는 그대로 남습니다.</p>}
  {match&&open&&<Suspense fallback={<p role="status">리플레이를 준비합니다…</p>}>
   <MatchReplayFile key={`${match.id}:${open.at}`} bytes={match.bytes} sessionTime={open.at??undefined} onClose={()=>setOpen(null)}/></Suspense>}
  <ShotTimeline key={session.id} session={session} onSeek={seek}/>
  <SessionHighlights session={session} onSeek={seek}/>
 </>;
}
function InputReplay({session}:{session:SessionData}){
 const [seek,setSeek]=useState<number|null>(null);
 return <>
  <ShotTimeline key={session.id} session={session} onSeek={session.replay ? setSeek : undefined}/>
  <SessionHighlights session={session} onSeek={session.replay?timestamp=>setSeek(timestamp):undefined}/>
  {session.replayIssue&&<p className="inline-notice" role="status">리플레이를 저장하지 못했습니다: {session.replayIssue}</p>}
  {session.replay&&<section className="data-card session-replay-entry"><h3>입력 리플레이</h3><p className="field-note">같은 버전의 시뮬레이션으로 입력·판정·점수를 다시 계산합니다. 영상 파일이 아니며 이 브라우저에 보관합니다.</p>
   <div className="session-replay-actions"><button className="secondary-button" onClick={()=>setSeek(0)}>처음부터 다시 보기</button><ReplaySave recording={session.replay} session={session}/></div></section>}
  {session.replay&&seek!==null&&<Suspense fallback={<p role="status">리플레이를 준비합니다…</p>}><ReplayViewer key={seek} recording={session.replay} initialTime={seek} savedFrom={session} autoPlay={seek===0} onClose={()=>setSeek(null)}/></Suspense>}
 </>;
}

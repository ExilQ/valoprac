/** 13.10: friend challenges — the invitation on the home screen and the
 * share button and comparison on the results screen. */
import {useEffect,useState} from 'react';
import {create} from 'zustand';
import {Swords,Share2,X} from 'lucide-react';
import {useApp} from '../app/store';
import {useHasMouse} from '../app/inputDevice';
import {SendToComputer} from './PhoneHome';
import {ALL_WEAPONS} from '../config/weapons';
import {translateText} from '../i18n/locale';
import type {SessionData,Settings} from '../engine/types';
import {trainingTitle} from './trainingPresentation';
import './challenge.css';
import {
 challengeCodeFromHash,challengeFromSession,challengeURL,compareWithChallenge,decodeChallenge,type Challenge,
} from '../training/challenge/challenge';

interface ChallengeState {challenge:Challenge|null;error:string;set:(patch:Partial<Pick<ChallengeState,'challenge'|'error'>>)=>void;}
export const useChallenge=create<ChallengeState>(set=>({challenge:null,error:'',set:patch=>set(patch)}));

const isWeapon=(id:string)=>Object.hasOwn(ALL_WEAPONS,id);
function challengeTitle(challenge:Challenge,settings:Settings){
 return trainingTitle(challenge.mode,{...settings,...challenge.settings} as Settings,challenge.options);
}

/** Reads "#challenge=…" once, then removes it from the address bar so a reload
 * or a copied address does not reopen the same invitation. */
async function readChallengeFromLocation(){
 if(typeof window==='undefined')return;
 const code=challengeCodeFromHash(window.location.hash);if(code===null)return;
 try{window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);}catch{/* The invitation still opens. */}
 try{
  const challenge=decodeChallenge(code,isWeapon,useApp.getState().settings);
  if(challenge.options){const {validateSessionOptions}=await import('../training/platform/SessionOptions');challenge.options=validateSessionOptions(challenge.options);}
  useChallenge.getState().set({challenge,error:''});
 }catch{useChallenge.getState().set({challenge:null,error:'도전 링크를 읽지 못했습니다. 링크 전체가 복사되었는지 확인하세요.'});}
}

function startChallenge(challenge:Challenge){
 const app=useApp.getState();
 app.borrowSettings(challenge.settings);useApp.setState({seedPinned:true});
 if(challenge.options){app.startSession(challenge.options,challenge.weapon);return;}
 app.setMode(challenge.mode);app.setWeapon(challenge.weapon);app.start();
}

function Score({label,accuracy,eliminations}:{label:string;accuracy:number;eliminations:number}){
 return <div className="data-rows"><span>{label}<b><span>헤드샷</span> {accuracy.toFixed(1)}% · {eliminations}<span>개 제거</span></b></span></div>;
}

export function ChallengeInvite(){
 const challenge=useChallenge(s=>s.challenge),error=useChallenge(s=>s.error),set=useChallenge(s=>s.set),settings=useApp(s=>s.settings),mouse=useHasMouse();
 useEffect(()=>{void readChallengeFromLocation();},[]);
 if(error)return <div className="inline-notice" role="status">{error} <button className="secondary-button" onClick={()=>set({error:''})}>닫기</button></div>;
 if(!challenge)return null;
 return <section className="data-card challenge-card" aria-labelledby="challenge-invite-title">
  <h3 id="challenge-invite-title"><Swords size={17} aria-hidden="true"/> <span>친구가 도전장을 보냈습니다</span></h3>
  <p><span data-locale="literal">{challengeTitle(challenge,settings)}</span> · {challenge.score.duration}<span>초</span> · {ALL_WEAPONS[challenge.weapon].name}</p>
  <Score label="친구의 기록" accuracy={challenge.score.headshotAccuracy} eliminations={challenge.score.eliminations}/>
  <p className="field-note">맵·표적·봇·시간 조건만 친구와 같게 맞춥니다. 감도·조준선·키 설정은 그대로입니다.</p>
  {!mouse&&<><p className="field-note">도전은 마우스가 있는 컴퓨터에서 할 수 있습니다. 이 도전장을 PC로 보내세요.</p><SendToComputer url={challengeURL(challenge)??window.location.origin+'/'}/></>}
  <div className="scenario-route-actions">{mouse&&<button className="primary-button" onClick={()=>startChallenge(challenge)}><Swords size={16}/> 같은 조건으로 도전</button>}
   <button className="secondary-button" onClick={()=>set({challenge:null})}><X size={15}/> 닫기</button></div>
 </section>;
}

export function ChallengeShare({session}:{session:SessionData}){
 const challenge=useChallenge(s=>s.challenge),[status,setStatus]=useState('');
 const own=challengeFromSession(session),url=own?challengeURL(own):null;
 const verdict=challenge?compareWithChallenge(session,challenge):null;
 const share=async()=>{
  if(!own||!url)return;
  const title=translateText(trainingTitle(session.mode,session.settings,session.sessionOptions));
  const score=`${translateText('헤드샷')} ${own.score.headshotAccuracy.toFixed(1)}% · ${own.score.eliminations} ${translateText('개 제거')}`;
  const text=`${translateText('VALOPRAC 도전장')} · ${title} · ${score}`;
  try{if(typeof navigator.share==='function'){await navigator.share({title:'VALOPRAC',text,url});setStatus('도전장을 보냈습니다.');return;}}
  catch(error){if(error instanceof DOMException&&error.name==='AbortError')return;}
  try{await navigator.clipboard.writeText(`${text}\n${url}`);setStatus('도전 링크를 복사했습니다. 친구에게 붙여 넣어 보내세요.');}
  catch{setStatus('복사하지 못했습니다. 브라우저의 클립보드 권한을 확인하세요.');}
 };
 if(!own)return null;
 return <section className="data-card challenge-card" aria-label="친구에게 도전">
  {challenge&&verdict&&verdict!=='different'&&<>
   <h3><Swords size={17} aria-hidden="true"/> {verdict==='win'?<span>도전 성공! 친구의 기록을 넘었습니다</span>
    :verdict==='tie'?<span>친구와 같은 기록입니다</span>:<span>아쉽게 친구의 기록에 못 미쳤습니다</span>}</h3>
   <Score label="친구의 기록" accuracy={challenge.score.headshotAccuracy} eliminations={challenge.score.eliminations}/>
   <Score label="내 기록" accuracy={own.score.headshotAccuracy} eliminations={own.score.eliminations}/>
  </>}
  {!(challenge&&verdict&&verdict!=='different')&&<h3><Share2 size={17} aria-hidden="true"/> <span>이 기록으로 친구에게 도전</span></h3>}
  {url?<div className="scenario-route-actions"><button className="secondary-button" onClick={()=>{void share();}}><Share2 size={15}/> 도전장 보내기</button></div>
   :<p className="field-note">이 훈련은 조건이 길어서 링크로 보낼 수 없습니다.</p>}
  <p className="field-note" role="status">{status}</p>
 </section>;
}

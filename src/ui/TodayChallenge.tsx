import {useEffect,useState,type FormEvent} from 'react';
import {Play} from 'lucide-react';
import {useApp} from '../app/store';
import {ALL_WEAPONS} from '../config/weapons';
import {canPlay,CHALLENGE_ATTEMPTS,CHALLENGE_SECONDS,challengeDay,challengeTask,dayEnd,planDay} from '../ranking/challenge';
import type {BoardAnswer,BoardEntry} from '../ranking/api';
import {NAME_LENGTH,nameProblem} from '../ranking/names';
import {useRanking} from '../ranking/useRanking';
import './todayChallenge.css';

const PROBLEM:Record<string,string>={
 'name-length':'닉네임은 2~12자로 정하세요.','name-letters':'한글, 영문, 숫자만 쓸 수 있습니다. 사이에는 빈칸, -, _를 하나씩 넣을 수 있습니다.','name-link':'주소나 연락처로 보이는 이름은 쓸 수 없습니다.',
 'name-reserved':'운영자나 다른 게임으로 오해할 수 있는 이름은 쓸 수 없습니다.','name-rude':'다른 사람이 불쾌할 수 있는 이름은 쓸 수 없습니다.','name-taken':'이미 있거나 거의 똑같아 보이는 이름이 있습니다.',
 'new-players':'이 인터넷 주소에서 오늘 만든 닉네임이 너무 많습니다. 내일 다시 하세요.','report-unproven':'오늘의 도전을 한 번 이상 기록한 뒤에 신고할 수 있습니다.',
 renames:'닉네임은 하루에 세 번까지 바꿀 수 있습니다.',attempts:'오늘의 도전을 모두 썼습니다. 연습은 계속할 수 있습니다.',address:'이 인터넷 주소에서 오늘 시작한 도전이 너무 많습니다.',
 busy:'지금 확인을 기다리는 점수가 많습니다. 잠시 뒤에 시작하세요.',rate:'요청이 너무 잦습니다. 1분 뒤에 다시 하세요.',closed:'오늘의 도전을 준비하고 있습니다.',refresh:'새 버전이 나왔습니다. 페이지를 새로 고친 뒤 도전하세요.',
 'no-name':'먼저 닉네임을 정하세요.',offline:'순위 서버에 연결하지 못했습니다. 연습은 그대로 할 수 있습니다.'};
const problemText=(code:string)=>PROBLEM[code]??'순위 서버가 요청을 처리하지 못했습니다. 잠시 뒤에 다시 하세요.';

/** Training page: today's task, its start button, and the leaderboard. */
export function TodayChallenge(){
 const ranking=useRanking(),{status,answer,name,load,begin,practise}=ranking,start=useApp(s=>s.startChallenge);
 const [now,setNow]=useState(Date.now),[busy,setBusy]=useState(false),[problem,setProblem]=useState('');
 useEffect(()=>{useRanking.setState({shown:true});void load();
  const tick=setInterval(()=>{setNow(Date.now());if(!document.hidden)void load();},60_000);return()=>clearInterval(tick);},[load]);
 const day=answer?.board??planDay(challengeDay(now)),task=challengeTask(day.task),current=canPlay(day),left=answer?.me?.left??CHALLENGE_ATTEMPTS;
 const minutes=Math.max(1,Math.ceil(((answer?.board.ends??dayEnd(day.day))-now)/60_000)),ready=status==='ready'&&!!answer;
 const go=async()=>{setBusy(true);setProblem('');const wrong=await begin();setBusy(false);if(wrong)setProblem(wrong);else start();};
 const practice=()=>{practise();start();};
 return <section className="utility-task-panel today-challenge" aria-labelledby="today-challenge-title">
  <header className="training-brief">
   <h2 className="training-brief-title" id="today-challenge-title">오늘의 도전</h2>
   <p className="training-brief-description">하루 동안 모두가 같은 1분 과제를 합니다. 보낸 플레이를 서버가 처음부터 다시 계산해서 맞는 점수만 순위에 올립니다.</p>
  </header>
  {task?<div className="challenge-task"><h3>{task.title}</h3><p>{task.how}</p>
   <p className="challenge-facts"><span>{ALL_WEAPONS[task.weapon].name}</span> · <span>{`${CHALLENGE_SECONDS}초`}</span> · <span>제자리 사격</span> ·
    {' '}<span>{minutes>=60?`${Math.floor(minutes/60)}시간 뒤 새 과제`:`${minutes}분 뒤 새 과제`}</span></p></div>
   :<p className="challenge-note">{PROBLEM.refresh}</p>}
  {status==='off'?<p className="challenge-note">순위표는 아직 열지 않았습니다. 지금은 같은 과제를 연습할 수 있습니다.</p>
   :status==='down'?<p className="challenge-note" role="status">{PROBLEM.offline} <button type="button" className="challenge-link" onClick={()=>void load()}>다시 연결</button></p>
   :!ready?<p className="challenge-note" role="status">순위표를 불러오는 중입니다…</p>
   :!current?<p className="challenge-note" role="status">{PROBLEM.refresh}</p>:!name?<NameForm/>:<>
    <button type="button" className="start-button" disabled={busy||left<1||!answer.open} onClick={()=>void go()}><span><strong>순위 도전 시작</strong></span>
     <Play size={18} fill="currentColor" aria-hidden="true"/></button>
    <p className="start-note"><b>{`오늘 ${left}번 남음`}</b> <span>시작을 누르면 한 번을 씁니다. 가장 좋은 점수 하나만 순위에 남습니다.</span></p></>}
  {(problem||ready&&current&&name&&(left<1||!answer.open))&&<p className="challenge-problem" role="alert">{problemText(problem||(left<1?'attempts':answer!.busy?'busy':'closed'))}</p>}
  {task&&<button type="button" className="secondary-button challenge-practice" onClick={practice}>연습하기 · 순위에 올리지 않음</button>}
  {answer&&<Leaderboard answer={answer}/>}
  {answer&&name&&<Mine name={name}/>}
  <About/>
 </section>;
}

function NameForm({onDone}:{onDone?:()=>void}){
 const {name,join}=useRanking(),[text,setText]=useState(name??''),[problem,setProblem]=useState(''),[busy,setBusy]=useState(false);
 const submit=async(event:FormEvent)=>{event.preventDefault();const own=nameProblem(text);if(own){setProblem('name-'+own);return;}
  setBusy(true);const wrong=await join(text);setBusy(false);setProblem(wrong??'');if(!wrong)onDone?.();};
 return <form className="challenge-name" onSubmit={event=>void submit(event)}>
  <label htmlFor="challenge-name">순위표에 쓸 닉네임</label>
  <div><input id="challenge-name" data-locale="literal" value={text} maxLength={NAME_LENGTH.max+8} autoComplete="off" spellCheck={false} aria-invalid={!!problem} aria-describedby="challenge-name-note"
    onChange={e=>setText(e.target.value)}/>
   <button type="submit" className="primary-button" disabled={busy}>{name?'바꾸기':'정하기'}</button></div>
  <p id="challenge-name-note" role={problem?'alert':undefined} data-problem={problem?true:undefined}>{problem?problemText(problem):'2~12자. 로그인은 필요 없고, 순위표에는 이 이름과 점수만 보입니다. 실명은 쓰지 마세요.'}</p>
 </form>;
}

function Leaderboard({answer}:{answer:BoardAnswer}){
 const {older,loadOlder}=useRanking(),[past,setPast]=useState(false),[open,setOpen]=useState<string|null>(null),[thanks,setThanks]=useState('');
 const board=past?older?.board:answer.board,listed=board?.entries.some(e=>e.mine);
 const yesterday=()=>{setPast(true);setOpen(null);if(!older)void loadOlder();};
 return <div className="challenge-board">
  <div className="challenge-board-head"><h3>순위표</h3><div className="challenge-days" role="group" aria-label="날짜 선택"><button type="button" aria-pressed={!past} onClick={()=>setPast(false)}>오늘</button>
   <button type="button" aria-pressed={past} onClick={yesterday}>어제</button></div></div>
  {!board||!board.entries.length?<p className="challenge-empty">{past&&!board?'어제의 순위가 없습니다.':'아직 순위에 오른 사람이 없습니다.'}</p>:<>
   <table><thead><tr><th scope="col">순위</th><th scope="col">닉네임</th><th scope="col">점수</th><th scope="col">명중률</th>
     <th scope="col"><span className="challenge-unseen">신고</span></th></tr></thead>
    <tbody>{board.entries.map(e=><Row key={e.tag} entry={e} open={open===e.tag}
     onOpen={()=>{setThanks('');setOpen(open===e.tag?null:e.tag);}} onDone={text=>{setOpen(null);setThanks(text);}}/>)}</tbody></table>
   {board.mine&&!listed&&<p className="challenge-mine"><span>내 순위</span> <b>{board.mine.rank}</b> <span>{`${board.mine.score}점`}</span></p>}
   <p className="challenge-count">{`${board.players}명 참여`}</p></>}
  <p className="challenge-thanks" role="status">{thanks}</p>
 </div>;
}
function Row({entry,open,onOpen,onDone}:{entry:BoardEntry;open:boolean;onOpen:()=>void;onDone:(text:string)=>void}){
 const {hidden,report}=useRanking(),shown=entry.name!==null&&!hidden.includes(entry.tag);
 const send=async(kind:'name'|'score'|'hide')=>{const wrong=await report(entry.tag,kind);
  onDone(kind==='hide'?'이 브라우저에서 이름을 숨겼습니다.':wrong==='no-name'?'신고하려면 먼저 닉네임을 정하세요.':wrong?'신고를 보내지 못했습니다.':'신고를 보냈습니다.');};
 return <><tr data-mine={entry.mine||undefined}><td>{entry.rank}</td><td>{shown?<span data-locale="literal">{entry.name}</span>:<span className="challenge-hidden">숨긴 이름</span>}
   {entry.mine&&<em>나</em>}</td>
  <td>{entry.score}</td><td>{`${Math.round(entry.accuracy*100)}%`}</td>
  <td>{!entry.mine&&<button type="button" className="challenge-link" aria-expanded={open} onClick={onOpen}>신고</button>}</td></tr>
  {open&&<tr className="challenge-report"><td colSpan={5}><button type="button" onClick={()=>void send('name')}>이름이 불쾌합니다</button>
   <button type="button" onClick={()=>void send('score')}>점수가 이상합니다</button>
   <button type="button" onClick={()=>void send('hide')}>나에게만 숨기기</button></td></tr>}</>;
}

function Mine({name}:{name:string}){
 const {answer,leave}=useRanking(),[edit,setEdit]=useState(false),[sure,setSure]=useState(false),[problem,setProblem]=useState('');
 const remove=async()=>{if(!sure){setSure(true);return;}const wrong=await leave();setSure(false);setProblem(wrong??'');};
 return <div className="challenge-me"><p><span>내 닉네임</span> <b data-locale="literal">{name}</b></p>
  {answer?.me?.masked&&<p className="challenge-problem">신고를 받아 다른 사람에게 이름이 보이지 않습니다. 닉네임을 바꾸면 다시 보입니다.</p>}
  {edit?<NameForm onDone={()=>setEdit(false)}/>:<div className="challenge-actions"><button type="button" className="secondary-button" onClick={()=>setEdit(true)}>닉네임 바꾸기</button>
   <button type="button" className="secondary-button" data-confirm={sure||undefined} onClick={()=>void remove()}>{sure?'한 번 더 눌러 모두 삭제':'내 점수와 닉네임 삭제'}</button></div>}
  {problem&&<p className="challenge-problem" role="alert">{problemText(problem)}</p>}</div>;
}
function About(){
 return <details className="challenge-about"><summary>점수 확인 방식과 한계</summary><ul>
  <li>점수, 입력, 과제를 바꾼 기록과 이미 낸 플레이는 서버가 다시 계산할 때 걸러집니다.</li>
  <li>조준을 대신해 주는 프로그램은 완전히 막을 수 없습니다. 사람이 하기 어려운 움직임은 순위에서 잠시 숨기고 운영자가 확인합니다.</li>
  <li>닉네임과 점수는 30일, 리플레이는 7일 뒤에 지웁니다. 인터넷 주소는 그대로 저장하지 않습니다.</li>
  <li>삭제는 닉네임을 만든 이 브라우저에서만 할 수 있습니다. 브라우저 데이터를 지우면 점수는 30일 뒤에 저절로 지워집니다.</li>
  <li><a href="/privacy.html">개인정보 안내</a></li></ul></details>;
}

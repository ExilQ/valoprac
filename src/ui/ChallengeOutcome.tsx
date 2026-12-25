import {Trophy} from 'lucide-react';
import {useApp} from '../app/store';
import {challengeTask} from '../ranking/challenge';
import {CHALLENGE_DRILL,useRanking,type Outcome} from '../ranking/useRanking';
import './todayChallenge.css';

/** On the briefing: which kind of run this is, and what is different from the training of the same name. */
export function ChallengeBrief(){
 const playing=useApp(s=>s.drill?.id===CHALLENGE_DRILL),run=useRanking(s=>s.run),task=playing&&run&&challengeTask(run.task);
 if(!task)return null;
 return <div className="challenge-brief"><p><b>오늘의 도전</b> · <span>{task.title}</span> · <span>{run.ticket?'순위에 올릴 도전':'연습'}</span></p>
  <p>제자리에서 조준과 사격만 합니다. 이동 키와 무기 바꾸기는 쓸 수 없습니다.{run.ticket&&<> <span>10분 안에 끝까지 해야 점수를 보냅니다.</span></>}</p></div>;
}

const REFUSED:Record<string,string>={
 file:'서버가 리플레이를 읽지 못했습니다.',version:'게임 버전이 오늘의 도전과 다릅니다. 페이지를 새로 고친 뒤 다시 하세요.',conditions:'오늘의 도전과 조건이 다르거나 자리에서 벗어났습니다.',
 unfinished:'1분을 끝까지 하지 않았습니다.',mismatch:'서버에서 다시 계산한 결과와 보낸 점수가 다릅니다.',copy:'이미 제출된 플레이와 같습니다.',slow:'서버가 제한 시간 안에 확인하지 못했습니다.',
 expired:'제출할 수 있는 10분이 지났습니다.',early:'시작한 뒤 1분이 지나기 전에 보냈습니다.',used:'이미 제출한 도전입니다.',size:'리플레이가 너무 큽니다.'};
const TITLE:Record<Outcome['state'],string>={practice:'연습 완료',stopped:'도전을 끝까지 하지 않았습니다',unrecorded:'리플레이가 없어 제출하지 못했습니다',sending:'점수 보내는 중',checking:'점수 확인 중',
 counted:'점수를 확인했습니다',review:'확인이 더 필요한 점수입니다',refused:'점수가 순위에 오르지 않았습니다',unsent:'아직 점수를 보내지 못했습니다'};
const NOTE:Partial<Record<Outcome['state'],string>>={practice:'연습 점수는 서버로 보내지 않습니다.',stopped:'1분을 다 채운 도전만 순위에 올립니다. 이번 도전은 오늘 횟수에 들어갑니다.',
 unrecorded:'이번 플레이는 다시 계산할 기록이 남지 않았습니다. 훈련 결과는 아래에서 볼 수 있습니다.',sending:'이 화면을 닫지 말고 잠시 기다려 주세요.',checking:'서버가 플레이를 처음부터 다시 계산하고 있습니다. 화면을 나가도 됩니다.',
 review:'사람이 하기 어려운 움직임이 있어 운영자가 볼 때까지 순위에서 잠시 숨깁니다. 잘못 고른 것일 수 있습니다.',unsent:'순위 서버가 응답하지 않습니다. 시작한 뒤 10분 안에는 다시 보낼 수 있습니다.'};

/** On the results page of a challenge. */
export function ChallengeOutcome(){
 const outcome=useRanking(s=>s.outcome),resend=useRanking(s=>s.resend),menu=useApp(s=>s.menu);
 if(!outcome)return null;
 const {state,best,score,reason}=outcome;
 return <section className="data-card challenge-outcome" aria-labelledby="challenge-outcome-title" data-state={state}>
  <h3 id="challenge-outcome-title"><Trophy size={17} aria-hidden="true"/> <span>오늘의 도전</span></h3>
  <div role="status"><p className="challenge-outcome-title">{TITLE[state]}</p>
   {state==='counted'&&best&&<p className="challenge-rank"><span>오늘 순위</span><b>{best.rank}</b> <span>{`이번 점수 ${score} · 오늘 최고 점수 ${best.score}`}</span></p>}
   <p>{state==='refused'?REFUSED[reason??'']??'서버가 이 도전을 받지 않았습니다.':reason==='slow-answer'?'확인이 오래 걸리고 있습니다. 끝나면 순위표에 나타납니다.':NOTE[state]}</p></div>
  <div className="challenge-actions">{state==='unsent'&&<button type="button" className="primary-button" onClick={resend}>다시 보내기</button>}
   <button type="button" className={state==='unsent'?'secondary-button':'primary-button'} onClick={menu}>순위표로 돌아가기</button></div>
 </section>;
}

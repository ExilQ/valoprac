import {Ear} from 'lucide-react';
import {useApp} from '../app/store';
import type {SessionData} from '../engine/types';
import {LISTEN_STAGES,STAGE_NAMES,asksDistance,asksFloor,listenSummary,sideName,type ListenRate,type ListenRecord,type ListenSummary} from '../training/listen/listenTypes';
import './listen.css';

const degrees=(v:number|null)=>v===null?'—':`${Math.round(v)}°`;
const seconds=(v:number|null)=>v===null?'—':`${v.toFixed(1)}초`;
const rate=({right,asked}:ListenRate)=>asked?`${Math.round(right/asked*100)}%`:'—';
const points=(v:number|null)=>v===null?'—':String(Math.round(v));
/** Off by this many people at least, before the report calls a side weak. */
const ENOUGH=3;

/** One sentence on what to practise next. */
function advice(s:ListenSummary,record:ListenRecord):string{
  if(s.mirrored>=3)return '앞뒤를 자주 바꿔 들었습니다. 소리가 나면 화면을 조금 돌리고 다시 들어 보세요. 소리가 돌린 쪽의 반대 귀로 옮겨 가면 앞이고, 돌린 쪽 귀로 옮겨 가면 뒤입니다.';
  if(s.error!==null&&s.error>30)return '방향 오차가 큽니다. 1단계만 골라 방향부터 익히세요.';
  if(s.band.asked>=ENOUGH&&s.band.right/s.band.asked<.6)return '방향은 괜찮지만 거리를 자주 틀립니다. 2단계에서 가까운 소리와 먼 소리의 크기를 비교해 보세요.';
  if(s.floor.asked>=ENOUGH&&s.floor.right/s.floor.asked<.6)return '층을 구분하기 어려워합니다. 3단계에서 위와 아래 소리를 번갈아 들어 보세요.';
  return record.stage===5||!record.stage?'방향, 거리, 층을 고르게 맞혔습니다. 각도 오차를 더 줄여 보세요.':'이 단계는 충분합니다. 다음 단계로 넘어가 보세요.';
}
function Compared({session,record}:{session:SessionData;record:ListenRecord}){
  const history=useApp(s=>s.history),before=history.find(h=>h.listen&&h.id!==session.id&&h.createdAt<session.createdAt&&h.listen.stage===record.stage&&h.listen.results.length>=record.goal/2);
  if(!before?.listen)return null;
  const now=listenSummary(record.results),last=listenSummary(before.listen.results);
  const rows:[string,string,string][]=[['총점',points(now.score),points(last.score)],['각도 오차',degrees(now.error),degrees(last.error)],['거리 정답률',rate(now.band),rate(last.band)],
    ['층 정답률',rate(now.floor),rate(last.floor)],['답한 시간',seconds(now.seconds),seconds(last.seconds)]];
  return <><h4>지난번과 비교</h4><div className="table-wrap"><table className="listen-table"><thead><tr><th>측정값</th><th>이번 결과</th><th>지난번</th></tr></thead>
    <tbody>{rows.map(([label,a,b])=><tr key={label}><td>{label}</td><td><b>{a}</b></td><td>{b}</td></tr>)}</tbody></table></div></>;
}
export function ListenReport({session,record}:{session:SessionData;record:ListenRecord}){
  const {results}=record;
  if(!results.length)return <section className="data-card duel-report"><h3><Ear size={18} aria-hidden="true"/> <span>소리 훈련 결과</span></h3><p>끝난 문제가 없어 결과를 계산할 수 없습니다.</p></section>;
  const s=listenSummary(results),stages=LISTEN_STAGES.map(stage=>({stage,results:results.filter(r=>r.stage===stage)})).filter(row=>row.results.length);
  return <section className="data-card duel-report listen-report" aria-label="소리 훈련 결과">
    <h3><Ear size={18} aria-hidden="true"/> <span className="listen-report-title">소리 훈련 결과</span><span>{results.length} / {record.goal} <span>문제</span></span></h3>
    <p className="listen-score"><strong>{points(s.score)}</strong> <span>100점 만점</span></p>
    <p>{advice(s,record)}</p>
    <div className="data-rows duel-metrics">
      <span>각도 오차<b>{degrees(s.error)}</b></span>
      <span>거리 정답률<b>{rate(s.band)}</b></span>
      <span>층 정답률<b>{rate(s.floor)}</b></span>
      <span>답한 시간<b>{seconds(s.seconds)}</b></span>
      <span>다시 들은 횟수<b>{s.replays}</b></span>
      {s.answered<s.people&&<span>시간 안에 답하지 못한 소리<b>{s.people-s.answered}</b></span>}
      <span>앞뒤를 바꿔 들은 횟수 (총점 제외)<b>{s.mirrored} / {s.answered}</b></span>
    </div>
    <p className="field-note">앞뒤를 바꿔 들은 답은 앞뒤를 맞게 들었다고 보고 각도 오차를 쟀습니다. 앞뒤 구분은 귀 모양과 헤드폰에 따라 달라지기 때문입니다.</p>
    {stages.length>1&&<><h4>단계별 결과</h4><div className="table-wrap"><table className="listen-table"><thead><tr><th>단계</th><th>점수</th><th>각도 오차</th><th>거리 정답률</th><th>층 정답률</th></tr></thead>
      <tbody>{stages.map(({stage,results:rows})=>{const part=listenSummary(rows);
        return <tr key={stage}><td>{stage}. <span>{STAGE_NAMES[stage]}</span></td><td><b>{points(part.score)}</b></td><td>{degrees(part.error)}</td>
          <td>{asksDistance(stage)?rate(part.band):'—'}</td><td>{asksFloor(stage)?rate(part.floor):'—'}</td></tr>;})}</tbody></table></div></>}
    <details className="listen-questions"><summary>문제별 답 보기</summary>
      <div className="table-wrap"><table className="listen-table"><thead><tr><th>문제</th><th>실제 위치</th><th>내가 쏜 쪽</th><th>각도 오차</th><th>답한 시간</th></tr></thead>
      <tbody>{results.flatMap(r=>r.sources.map((source,i)=><tr key={`${r.index}-${i}`}><td>{r.index+1}</td><td><span>{sideName(source.bearing)}</span> · {Math.round(source.distance)}m</td>
        <td>{source.answer?sideName(source.answer.bearing):'—'}</td><td>{degrees(source.error)}{source.mirrored&&<> · <span>앞뒤 바뀜</span></>}</td>
        <td>{seconds(r.seconds)}</td></tr>))}</tbody></table></div></details>
    <Compared session={session} record={record}/>
  </section>;
}

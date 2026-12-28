import {useState,type ReactNode} from 'react';
import {AlertTriangle,Map as MapIcon,Play,TrendingUp,Users} from 'lucide-react';
import {Panel} from '../components/utility/Controls';
import {useApp} from '../app/store';
import {TACTICAL_COURSES} from '../config/mapCourses';
import {isClutchMap} from '../training/clutch/clutchStarts';
import {CLUTCH_BOTS,CLUTCH_RULES,clutchTraining,type ClutchBots,type ClutchRecord} from '../training/clutch/clutchTypes';
import {CLUTCH_MIN_ROUNDS,reviewClutch,type ClutchAdvice,type ClutchReview,type FallPlace} from '../training/clutch/clutchReview';
import type {SquadLive,SquadRound} from '../training/squad/SquadRounds';
import type {AdaptiveLive} from '../training/adaptive/adaptive';
import type {PracticeMap,SessionData,Settings} from '../engine/types';
import {AdaptiveHud,AdaptiveSetup,AUTO_SKILL_LABEL} from './AdaptiveBot';
import {DEFENDER_SKILL_LABELS} from './CombatControls';
import {TrainingMapPlan} from './TrainingMapPlan';
import './clutch.css';

const MAPS=TACTICAL_COURSES.filter(course=>isClutchMap(course.id));
const pct=(v:number|null)=>v===null?'—':`${Math.round(v*100)}%`;

/** 13.45 clutch rounds: map, number of bots and their skill, then the first round. */
export function ClutchSetup(){
  const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings),startClutch=useApp(x=>x.startClutch);
  // The last session's choice stays; there is nothing else to save for it.
  const last=useApp(x=>x.history).find(h=>h.clutch)?.clutch;
  const [map,setMap]=useState<PracticeMap|null>(null),[bots,setBots]=useState<ClutchBots|null>(null);
  const where=map??(last&&isClutchMap(last.map)?last.map as PracticeMap:MAPS[0].id),count=bots??last?.bots??2,course=MAPS.find(c=>c.id===where)!;
  return <Panel className="exercise-setup clutch-setup"><h2>클러치 훈련</h2>
    <p>혼자 남은 상황에서 여러 봇을 한 명씩 끊어 싸웁니다. 봇은 서로 다른 곳에서 출발해 나를 찾아다니고, 보거나 들은 것을 0.6초 뒤 동료에게 알립니다.</p>
    <div className="clutch-choices">
      <div><span className="control-label" id="clutch-bots">봇 수</span>
        <div className="duration-options" role="group" aria-labelledby="clutch-bots">
          {CLUTCH_BOTS.map(n=><button type="button" key={n} aria-pressed={count===n} className={count===n?'active':''} onClick={()=>setBots(n)}>{`1대${n}`}</button>)}</div></div>
      <label className="practice-select">맵<select aria-label="클러치 맵" value={where} onChange={e=>setMap(e.target.value as PracticeMap)}>
        {MAPS.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="practice-select">봇 실력<select aria-label="봇 실력" value={s.defenderAuto?'auto':s.defenderSkill}
        onChange={e=>update(e.target.value==='auto'?{defenderAuto:true}:{defenderAuto:false,defenderSkill:e.target.value as Settings['defenderSkill']})}>
        <option value="auto">{AUTO_SKILL_LABEL}</option>
        {(Object.keys(DEFENDER_SKILL_LABELS) as Settings['defenderSkill'][]).map(k=><option key={k} value={k}>{DEFENDER_SKILL_LABELS[k]}</option>)}</select></label>
    </div>
    {s.defenderAuto&&<AdaptiveSetup training={clutchTraining(count)} always/>}
    <div className="clutch-map"><TrainingMapPlan map={where} bare/><p className="field-note">{course.description}</p></div>
    <button type="button" className="primary-button" onClick={()=>startClutch(where,count)}>
      <Play size={16} fill="currentColor" aria-hidden="true"/> <span>{`${CLUTCH_RULES.rounds}라운드 시작`}</span></button>
    <p className="field-note">{`한 라운드는 ${CLUTCH_RULES.limit}초입니다. 모두 잡으면 성공이고, 쓰러지거나 시간이 끝나면 실패입니다. 시작 위치는 라운드마다 바뀝니다.`}</p>
    <p className="field-note">쉬운 봇은 한 명씩, 어려운 봇은 두 명이 함께 나옵니다.</p>
  </Panel>;
}

const RESULT={win:'라운드 성공',loss:'라운드 실패',timeout:'시간 초과'} as const;
export const clock=(seconds:number)=>{const s=Math.ceil(seconds);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
export function ClutchHud({live,adaptive,label='클러치 점수',hurry=15}:{live:SquadLive;adaptive?:AdaptiveLive;label?:string;/** Seconds left from which the clock warns. */hurry?:number}){
  return <section className="duel-hud clutch-hud" aria-label={label}>
    <span className="duel-score"><b>{live.wins}</b><small>성공</small><i>:</i><small>실패</small><b>{live.losses}</b></span>
    <span className="clutch-bots" role="img" aria-label={`남은 봇 ${live.alive} / ${live.bots}`}>{Array.from({length:live.bots},(_,i)=><i key={i} className={i<live.alive?'up':''}/>)}</span>
    <span className="duel-round" aria-live="polite">{live.last?RESULT[live.last]:`${live.round} / ${live.rounds}라운드`}</span>
    {!live.last&&<span className={`clutch-clock ${live.left<=hurry?'late':''}`} aria-label="라운드 남은 시간">{clock(live.left)}</span>}
    {adaptive&&<AdaptiveHud live={adaptive}/>}
  </section>;
}

export const ADVICE:Readonly<Record<ClutchAdvice,{title:string;text:string}>>={
  several:{title:'두 명에게 동시에 보이는 싸움이 많았습니다',text:'모서리에 붙어 한 각만 열어 두세요. 두 번째 봇이 보이면 바로 엄폐로 돌아가 다시 한 명씩 싸우세요.'},
  stayed:{title:'한 명을 잡은 뒤 그 자리에 남아 있었습니다',text:'총소리로 위치가 알려집니다. 한 명을 잡으면 바로 다른 엄폐로 옮겨 다음 봇이 다른 각에서 나를 찾게 하세요.'},
  place:{title:'같은 자리에서 자주 쓰러졌습니다',text:'아래 평면도에 표시한 자리입니다. 그 자리로 들어오는 길이 여러 개인지 살피고, 등을 벽에 둘 수 있는 자리로 바꿔 보세요.'},
  time:{title:'시간이 모자란 라운드가 있었습니다',text:'기다리기만 하면 봇을 다 만나지 못할 수 있습니다. 30초가 남으면 발소리가 난 쪽으로 먼저 움직이세요.'},
  first:{title:'첫 봇을 잡기 전에 쓰러진 라운드가 많았습니다',text:'시작하면 먼저 엄폐를 찾고, 발소리가 들리는 쪽 모서리에 조준선을 미리 두세요.'},
};
/** Kills and falls on the plan of the map. */
export function SquadPlan({record,place,children}:{record:{map:string;rounds:readonly SquadRound[]};place:FallPlace|null;/** Under the marks, in metres. */children?:ReactNode}){
  const downs=record.rounds.flatMap(r=>r.downs),falls=record.rounds.flatMap(r=>r.fall?[r.fall]:[]);
  if(!downs.length&&!falls.length)return null;
  return <figure className="clutch-plan">
    <TrainingMapPlan map={record.map} label="봇을 잡은 자리와 쓰러진 자리" bare>
      {children}
      {place&&<circle className="clutch-place" cx={place.x} cy={place.z} r={6}><title>{`이 근처에서 ${place.count}번 쓰러졌습니다`}</title></circle>}
      {downs.map((d,i)=><circle key={`d${i}`} className="clutch-down" cx={d.x} cy={d.z} r={.7}/>)}
      {falls.map((f,i)=><path key={`f${i}`} className="clutch-fall" d={`M${f.x-.9} ${f.z-.9}l1.8 1.8m0-1.8l-1.8 1.8`}/>)}
    </TrainingMapPlan>
    <figcaption><span><i className="clutch-key"/>봇을 잡을 때 내 자리</span><span><i className="clutch-key fall"/>쓰러진 자리</span>
      {place&&<span><i className="clutch-key place"/>{`자주 쓰러진 자리 (${place.count}번)`}</span>}</figcaption>
  </figure>;
}
export function ClutchReport({record,createdAt=Infinity,sessions}:{record:ClutchRecord;createdAt?:number;/** Saved sessions; the store's by default. */sessions?:SessionData[]}){
  const history=useApp(x=>x.history),r=reviewClutch(record);
  const before=(sessions??history).filter(h=>h.clutch?.bots===record.bots&&h.clutch.rounds.length>=CLUTCH_MIN_ROUNDS&&h.createdAt<createdAt).sort((a,b)=>b.createdAt-a.createdAt)[0]?.clutch;
  const heading=<h3><Users size={18} aria-hidden="true"/> 클러치 분석<span>{`1대${record.bots} · ${r.wins}번 성공 ${r.rounds-r.wins}번 실패`}</span></h3>;
  if(!r.rounds)return <section className="data-card duel-report" aria-label="클러치 분석">{heading}<p>끝난 라운드가 없어 분석할 수 없습니다. 한 라운드를 끝까지 해 보세요.</p></section>;
  const past=before&&reviewClutch(before),seconds=(v:number)=>`${v.toFixed(1)}초`;
  const rows:[string,(v:ClutchReview)=>string][]=[['성공률',v=>pct(v.winRate)],['한 명씩 싸운 비율',v=>pct(v.alone)],['두 명 이상에게 동시에 보인 시간 (라운드 평균)',v=>seconds(v.many)],
    ['한 명을 잡은 뒤 자리를 옮긴 비율',v=>pct(v.moved)],['라운드마다 잡은 봇',v=>`${v.downs.toFixed(1)}명`],['시간 초과',v=>`${v.timeouts}번`]];
  return <section className="data-card duel-report" aria-label="클러치 분석">
    {heading}
    {r.rounds<CLUTCH_MIN_ROUNDS&&<p className="field-note">{`${r.rounds}라운드만 기록되었습니다. ${CLUTCH_MIN_ROUNDS}라운드부터 조언을 드립니다.`}</p>}
    {past?<><h4><TrendingUp size={16} aria-hidden="true"/> 지난번과 비교</h4><div className="table-wrap"><table className="hold-trend"><thead><tr><th>측정값</th><th>이번</th><th>지난번</th></tr></thead>
      <tbody>{rows.map(([label,show])=><tr key={label}><td>{label}</td><td><b>{show(r)}</b></td><td>{show(past)}</td></tr>)}</tbody></table></div></>
      :<div className="data-rows duel-metrics">{rows.map(([label,show])=><span key={label}>{label}<b>{show(r)}</b></span>)}</div>}
    {r.advice.length>0&&<><h4><AlertTriangle size={16} aria-hidden="true"/> 다음에 고칠 점</h4>
      <ol className="duel-insights duel-plan">{r.advice.map(id=><li key={id} className="duel-insight"><strong>{ADVICE[id].title}</strong><p>{ADVICE[id].text}</p></li>)}</ol></>}
    {r.rounds>=CLUTCH_MIN_ROUNDS&&!r.advice.length&&<p className="duel-clean">자리와 싸우는 순서에서 뚜렷한 문제가 보이지 않았습니다. 봇 수나 실력을 한 단계 올려 보세요.</p>}
    <h4><MapIcon size={16} aria-hidden="true"/> 싸운 자리</h4>
    <SquadPlan record={record} place={r.place}/>
  </section>;
}

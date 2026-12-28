import {useState} from 'react';
import {AlertTriangle,Map as MapIcon,Play,Swords,TrendingUp} from 'lucide-react';
import {Panel} from '../components/utility/Controls';
import {useApp} from '../app/store';
import {TACTICAL_COURSES} from '../config/mapCourses';
import {isClutchMap} from '../training/clutch/clutchStarts';
import {reviewClutch,type ClutchAdvice} from '../training/clutch/clutchReview';
import {DEATHMATCH_BOTS,DEATHMATCH_MINUTES,deathmatchTraining,type DeathmatchBots,type DeathmatchMinutes,type DeathmatchRecord} from '../training/deathmatch/deathmatchTypes';
import type {SquadLive} from '../training/squad/SquadRounds';
import type {AdaptiveLive} from '../training/adaptive/adaptive';
import type {PracticeMap,SessionData,Settings} from '../engine/types';
import {AdaptiveHud,AdaptiveSetup,AUTO_SKILL_LABEL} from './AdaptiveBot';
import {ADVICE,clock,SquadPlan} from './ClutchTraining';
import {DEFENDER_SKILL_LABELS} from './CombatControls';
import {TrainingMapPlan} from './TrainingMapPlan';
import './clutch.css';

const MAPS=TACTICAL_COURSES.filter(course=>isClutchMap(course.id));

/** Deathmatch: map, bots, minutes and skill, then the clock runs. */
export function DeathmatchSetup(){
  const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings),start=useApp(x=>x.startDeathmatch);
  // The last session's choice stays; there is nothing else to save for it.
  const last=useApp(x=>x.history).find(h=>h.deathmatch)?.deathmatch;
  const [map,setMap]=useState<PracticeMap|null>(null),[bots,setBots]=useState<DeathmatchBots|null>(null),[minutes,setMinutes]=useState<DeathmatchMinutes|null>(null);
  const where=map??(last&&isClutchMap(last.map)?last.map as PracticeMap:MAPS[0].id),count=bots??last?.bots??3;
  const time=minutes??last?.minutes??5;
  const course=MAPS.find(c=>c.id===where)!;
  return <Panel className="exercise-setup clutch-setup"><h2>데스매치</h2>
    <p>봇은 쓰러져도 3초 뒤 다른 곳에서 다시 나옵니다. 라운드 없이 계속 싸우며, 시간 안에 최대한 많이 잡으세요.</p>
    <div className="clutch-choices">
      <div><span className="control-label" id="deathmatch-bots">봇 수</span>
        <div className="duration-options" role="group" aria-labelledby="deathmatch-bots">
          {DEATHMATCH_BOTS.map(n=><button type="button" key={n} aria-pressed={count===n} className={count===n?'active':''} onClick={()=>setBots(n)}>{n}</button>)}</div></div>
      <div><span className="control-label" id="deathmatch-minutes">훈련 시간</span>
        <div className="duration-options" role="group" aria-labelledby="deathmatch-minutes">
          {DEATHMATCH_MINUTES.map(n=><button type="button" key={n} aria-pressed={time===n} className={time===n?'active':''} onClick={()=>setMinutes(n)}>{`${n}분`}</button>)}</div></div>
      <label className="practice-select">맵<select aria-label="데스매치 맵" value={where} onChange={e=>setMap(e.target.value as PracticeMap)}>
        {MAPS.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="practice-select">봇 실력<select aria-label="봇 실력" value={s.defenderAuto?'auto':s.defenderSkill}
        onChange={e=>update(e.target.value==='auto'?{defenderAuto:true}:{defenderAuto:false,defenderSkill:e.target.value as Settings['defenderSkill']})}>
        <option value="auto">{AUTO_SKILL_LABEL}</option>
        {(Object.keys(DEFENDER_SKILL_LABELS) as Settings['defenderSkill'][]).map(k=><option key={k} value={k}>{DEFENDER_SKILL_LABELS[k]}</option>)}</select></label>
    </div>
    {s.defenderAuto&&<AdaptiveSetup training={deathmatchTraining(count)} always/>}
    <div className="clutch-map"><TrainingMapPlan map={where} bare/><p className="field-note">{course.description}</p></div>
    <button type="button" className="primary-button" onClick={()=>start(where,count,time)}>
      <Play size={16} fill="currentColor" aria-hidden="true"/> <span>{`${time}분 데스매치 시작`}</span></button>
    <p className="field-note">한 명을 잡으면 체력이 모두 돌아옵니다. 쓰러지면 2초 뒤 다른 자리에서 이어지고, 시계는 멈추지 않습니다.</p>
    <p className="field-note">봇끼리는 싸우지 않고, 서로 내 위치를 알려 주지도 않습니다. 다시 나온 봇은 내가 있던 곳을 대략만 압니다.</p>
  </Panel>;
}

export function DeathmatchHud({live,adaptive}:{live:SquadLive;adaptive?:AdaptiveLive}){
  return <section className="duel-hud clutch-hud" aria-label="데스매치 점수">
    <span className="duel-score"><b>{live.wins}</b><small>잡음</small><i>:</i><small>쓰러짐</small><b>{live.losses}</b></span>
    <span className="clutch-bots" role="img" aria-label={`남은 봇 ${live.alive} / ${live.bots}`}>{Array.from({length:live.bots},(_,i)=><i key={i} className={i<live.alive?'up':''}/>)}</span>
    <span className={`clutch-clock ${live.left<=30?'late':''}`} aria-label="남은 시간">{clock(live.left)}</span>
    {live.last==='loss'&&<span className="duel-round" aria-live="polite">곧 다른 자리에서 이어집니다</span>}
    {adaptive&&<AdaptiveHud live={adaptive}/>}
  </section>;
}

const SHOWN:ReadonlySet<ClutchAdvice>=new Set(['several','stayed','place']);
const share=(v:number|null)=>v===null?'—':`${Math.round(v*100)}%`;
const ROWS:readonly [string,(r:DeathmatchRecord,seconds:number)=>string][]=[
  ['잡은 봇',r=>`${r.kills}`],['쓰러진 횟수',r=>`${r.deaths}`],['한 번 쓰러질 때마다 잡은 봇',r=>(r.kills/Math.max(1,r.deaths)).toFixed(1)],
  ['1분마다 잡은 봇',(r,seconds)=>seconds>0?(r.kills/seconds*60).toFixed(1):'—'],['쓰러지지 않고 가장 많이 잡은 수',r=>`${r.streak}`],
  ['한 명씩 싸운 비율',r=>share(reviewClutch(r).alone)],['한 명을 잡은 뒤 자리를 옮긴 비율',r=>share(reviewClutch(r).moved)]];
export function DeathmatchReport({record,seconds,createdAt=Infinity,sessions}:{record:DeathmatchRecord;/** Length played. */seconds:number;
  createdAt?:number;/** Saved sessions; the store's by default. */sessions?:SessionData[]}){
  const history=useApp(x=>x.history),r=reviewClutch(record),advice=r.advice.filter(id=>SHOWN.has(id));
  const before=(sessions??history).filter(h=>h.deathmatch?.bots===record.bots&&h.deathmatch.minutes===record.minutes&&h.createdAt<createdAt
    &&h.duration+1>=record.minutes*60)
    .sort((a,b)=>b.createdAt-a.createdAt)[0];
  return <section className="data-card duel-report" aria-label="데스매치 분석">
    <h3><Swords size={18} aria-hidden="true"/> 데스매치 분석<span>{`봇 수 ${record.bots} · ${record.minutes}분`}</span></h3>
    {before?.deathmatch?<><h4><TrendingUp size={16} aria-hidden="true"/> 지난번과 비교</h4><div className="table-wrap"><table className="hold-trend">
      <thead><tr><th>측정값</th><th>이번</th><th>지난번</th></tr></thead>
      <tbody>{ROWS.map(([label,show])=><tr key={label}><td>{label}</td><td><b>{show(record,seconds)}</b></td><td>{show(before.deathmatch!,before.duration)}</td></tr>)}</tbody></table></div></>
      :<div className="data-rows duel-metrics">{ROWS.map(([label,show])=><span key={label}>{label}<b>{show(record,seconds)}</b></span>)}</div>}
    {advice.length>0&&<><h4><AlertTriangle size={16} aria-hidden="true"/> 다음에 고칠 점</h4>
      <ol className="duel-insights duel-plan">{advice.map(id=><li key={id} className="duel-insight"><strong>{ADVICE[id].title}</strong><p>{ADVICE[id].text}</p></li>)}</ol></>}
    <h4><MapIcon size={16} aria-hidden="true"/> 싸운 자리</h4>
    {record.kills+record.deaths?<SquadPlan record={record} place={r.place}/>:<p>아직 잡거나 쓰러진 기록이 없습니다.</p>}
  </section>;
}

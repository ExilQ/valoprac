import {useState} from 'react';
import {AlertTriangle,Cloud,Map as MapIcon,Play,TrendingUp} from 'lucide-react';
import {Panel} from '../components/utility/Controls';
import {useApp} from '../app/store';
import {TACTICAL_COURSES} from '../config/mapCourses';
import {isSmokeMap,SMOKE_LANES,SMOKE_RADIUS} from '../training/smoke/smokeLanes';
import {reviewSmoke,SMOKE_MIN_ROUNDS,type SmokeAdvice,type SmokeReview} from '../training/smoke/smokeReview';
import {SMOKE_BOTS,SMOKE_RULES,SMOKE_TASKS,SMOKE_TITLES,smokeTraining,type SmokeBots,type SmokeLive,type SmokeRecord,type SmokeRound,type SmokeTask} from '../training/smoke/smokeTypes';
import type {SquadLive} from '../training/squad/SquadRounds';
import type {AdaptiveLive} from '../training/adaptive/adaptive';
import type {PracticeMap,SessionData,Settings} from '../engine/types';
import {AdaptiveSetup,AUTO_SKILL_LABEL} from './AdaptiveBot';
import {ClutchHud,SquadPlan} from './ClutchTraining';
import {DEFENDER_SKILL_LABELS} from './CombatControls';
import {TrainingMapPlan} from './TrainingMapPlan';
import './smoke.css';

const MAPS=TACTICAL_COURSES.filter(course=>isSmokeMap(course.id));
const pct=(v:number|null)=>v===null?'—':`${Math.round(v*100)}%`,seconds=(v:number|null)=>v===null?'—':`${v.toFixed(2)}초`;
const HOW:Readonly<Record<SmokeTask,{intro:string;note:string}>>={
  edge:{intro:'봇이 연막 옆으로 돌아 나옵니다. 연막 가장자리에 조준선을 두고 기다리세요.',note:'어느 쪽 가장자리로 나올지는 라운드마다 다릅니다.'},
  exit:{intro:'봇이 연막을 뚫고 나옵니다. 보이는 순간 바로 쏘세요.',note:'총알은 연막을 지나갑니다. 보지 않고 쏘면 헛되이 쏜 총알로 기록됩니다.'},
  flash:{intro:'모서리에서 섬광이 날아옵니다. 시선을 돌려 피하고, 바로 뒤따라 나오는 봇과 싸우세요.',note:'시선이 섬광에서 100도 넘게 벗어나거나 벽 뒤에 있으면 눈부시지 않습니다.'},
};
/** Where the rounds of a task start, and where its smokes stand, on the plan of the map. */
function SmokeOverlay({map,task}:{map:string;task:SmokeTask}){
  return <>{SMOKE_LANES[map][task].map(({player:[x,,z],yaw,smoke},i)=><g key={i}>
    {smoke&&<circle className="smoke-ball" cx={smoke[0]} cy={smoke[2]} r={SMOKE_RADIUS}/>}
    <path className="smoke-start" transform={`translate(${x} ${z}) rotate(${-yaw})`} d="M-1 1.1h2l-1-2.4z"/></g>)}</>;
}

/** 13.47 smoke and flash: which training, the map, the bots and their skill, then the first round. */
export function SmokeSetup(){
  const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings),startSmoke=useApp(x=>x.startSmoke),last=useApp(x=>x.history).find(h=>h.smoke)?.smoke;
  const [picked,setTask]=useState<SmokeTask|null>(null),[map,setMap]=useState<PracticeMap|null>(null),[bots,setBots]=useState<SmokeBots|null>(null);
  const task=picked??last?.task??'edge',where=map??(last&&isSmokeMap(last.map)?last.map as PracticeMap:MAPS[0].id),count=bots??last?.bots??1,course=MAPS.find(c=>c.id===where)!;
  return <Panel className="exercise-setup clutch-setup"><h2>연막과 섬광 훈련</h2>
    <p>{HOW[task].intro}</p>
    <div className="clutch-choices">
      <div><span className="control-label" id="smoke-task">훈련</span>
        <div className="duration-options" role="group" aria-labelledby="smoke-task">
          {SMOKE_TASKS.map(id=><button type="button" key={id} aria-pressed={task===id} className={task===id?'active':''} onClick={()=>setTask(id)}>{SMOKE_TITLES[id]}</button>)}</div></div>
      <div><span className="control-label" id="smoke-bots">봇 수</span>
        <div className="duration-options" role="group" aria-labelledby="smoke-bots">
          {SMOKE_BOTS.map(n=><button type="button" key={n} aria-pressed={count===n} className={count===n?'active':''} onClick={()=>setBots(n)}>{`${n}명`}</button>)}</div></div>
      <label className="practice-select">맵<select aria-label="연막과 섬광 맵" value={where} onChange={e=>setMap(e.target.value as PracticeMap)}>
        {MAPS.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="practice-select">봇 실력<select aria-label="봇 실력" value={s.defenderAuto?'auto':s.defenderSkill}
        onChange={e=>update(e.target.value==='auto'?{defenderAuto:true}:{defenderAuto:false,defenderSkill:e.target.value as Settings['defenderSkill']})}>
        <option value="auto">{AUTO_SKILL_LABEL}</option>
        {(Object.keys(DEFENDER_SKILL_LABELS) as Settings['defenderSkill'][]).map(k=><option key={k} value={k}>{DEFENDER_SKILL_LABELS[k]}</option>)}</select></label>
    </div>
    {s.defenderAuto&&<AdaptiveSetup training={smokeTraining(task,count)} always/>}
    <div className="clutch-map"><TrainingMapPlan map={where} label={`${course.title}의 시작 자리와 연막`} bare><SmokeOverlay map={where} task={task}/></TrainingMapPlan>
      <p className="field-note">{task==='flash'?'삼각형이 시작 자리와 처음 보는 방향입니다.':'삼각형이 시작 자리, 동그라미가 연막입니다. 한 라운드에 하나만 나옵니다.'}</p></div>
    <button type="button" className="primary-button" onClick={()=>startSmoke(where,task,count)}>
      <Play size={16} fill="currentColor" aria-hidden="true"/> <span>{`${SMOKE_RULES.rounds}라운드 시작`}</span></button>
    <p className="field-note">{`한 라운드는 ${SMOKE_RULES.limit}초입니다. 모두 잡으면 성공이고, 쓰러지거나 시간이 끝나면 실패입니다.`} {HOW[task].note}</p>
    <p className="field-note">{task==='flash'?'눈이 부시면 화면이 어두워지는 방식으로 바꿀 수 있습니다. 설정의 그래픽 탭에서 섬광 표시를 고르세요.':'봇도 연막 너머를 보지 못합니다. 소리는 연막을 지나갑니다.'}</p>
  </Panel>;
}

/** One line about the round that just ended. */
function lastRound(task:SmokeTask,r:SmokeRound){
  const shot=r.react===undefined?null:r.react===null?'봇이 보였지만 쏘지 못함':`발견 뒤 ${r.react.toFixed(2)}초에 첫 발`;
  if(task==='flash'&&r.flash)return [`섬광 노출 ${pct(r.flash.exposure)}`,r.flash.answer===null?null:`섬광이 터지고 ${r.flash.answer.toFixed(2)}초 뒤 첫 발`];
  return [shot,r.shots?`헛되이 쏜 총알 ${r.wasted}발`:null];
}
export function SmokeHud({live,smoke,adaptive}:{live:SquadLive;smoke:SmokeLive;adaptive?:AdaptiveLive}){
  const parts=smoke.last?lastRound(smoke.task,smoke.last).filter(p=>p!==null):[];
  return <><ClutchHud live={live} adaptive={adaptive} label="연막과 섬광 점수" hurry={8}/>
    {parts.length>0&&<section className="smoke-last" aria-label="지난 라운드">{parts.map(p=><span key={p}>{p}</span>)}</section>}</>;
}

const ADVICE:Readonly<Record<SmokeAdvice,{title:string;text:string}>>={
  late:{title:'봇이 보인 뒤 늦게 쏜 라운드가 많았습니다',text:'봇이 나올 가장자리의 머리 높이에 조준선을 미리 두세요. 가장자리에서 조금 떨어뜨려 두면 나오는 순간에 맞춰 쏘기 쉽습니다.'},
  blind:{title:'보지 않고 쏜 총알이 많았습니다',text:'연막에 대고 쏘면 위치만 알려집니다. 발소리가 연막 바로 뒤에서 날 때만 짧게 쏘고, 나머지는 보일 때까지 아끼세요.'},
  spread:{title:'봇이 보일 때 빗나간 총알이 많았습니다',text:'멈춘 뒤에 짧게 끊어 쏘세요. 첫 발이 빗나가면 계속 누르지 말고 다시 겨누세요.'},
  eyes:{title:'섬광을 자주 그대로 보았습니다',text:'섬광이 날아오는 소리가 나면 바로 등을 돌리세요. 100도 넘게 돌리면 눈부시지 않습니다. 벽 뒤로 들어가도 됩니다.'},
  answer:{title:'섬광을 피한 뒤 첫 발이 늦었습니다',text:'터지는 소리가 나면 바로 원래 보던 곳으로 돌아오세요. 돌기 전에 어느 모서리를 보고 있었는지 기억해 두면 빨라집니다.'},
  place:{title:'같은 자리에서 자주 쓰러졌습니다',text:'아래 평면도에 표시한 자리입니다. 그 자리가 어느 쪽에서 보이는지 살피고, 한쪽만 열리는 자리로 바꿔 보세요.'},
  several:{title:'두 명에게 동시에 보이는 싸움이 많았습니다',text:'모서리에 붙어 한 각만 열어 두세요. 두 번째 봇이 보이면 바로 엄폐로 돌아가 다시 한 명씩 싸우세요.'},
};
export function SmokeReport({record,createdAt=Infinity,sessions}:{record:SmokeRecord;createdAt?:number;/** Saved sessions; the store's by default. */sessions?:SessionData[]}){
  const history=useApp(x=>x.history),r=reviewSmoke(record),flash=record.task==='flash';
  const before=(sessions??history).filter(h=>h.smoke?.task===record.task&&h.smoke.bots===record.bots&&h.smoke.rounds.length>=SMOKE_MIN_ROUNDS&&h.createdAt<createdAt)
    .sort((a,b)=>b.createdAt-a.createdAt)[0]?.smoke;
  const heading=<h3><Cloud size={18} aria-hidden="true"/> 연막과 섬광 분석<span>{`${SMOKE_TITLES[record.task]} · 봇 ${record.bots}명 · ${r.wins}번 성공 ${r.rounds-r.wins}번 실패`}</span></h3>;
  if(!r.rounds)return <section className="data-card duel-report" aria-label="연막과 섬광 분석">{heading}<p>끝난 라운드가 없어 분석할 수 없습니다. 한 라운드를 끝까지 해 보세요.</p></section>;
  const past=before&&reviewSmoke(before);
  const rows:[string,(v:SmokeReview)=>string][]=[['성공률',v=>pct(v.winRate)],
    ...(flash?[['피한 섬광',v=>`${v.dodged}번 / ${v.flashes}번`],['섬광에 노출된 정도 (평균)',v=>pct(v.exposure)],['섬광 뒤 첫 발까지 걸린 시간',v=>seconds(v.answer)]] as [string,(v:SmokeReview)=>string][]:[]),
    ['봇이 보인 뒤 쏘기까지 걸린 시간',v=>seconds(v.react)],['봇이 보였지만 쏘지 못한 라운드',v=>`${v.silent}번`],['헛되이 쏜 총알',v=>`${v.wasted}발 / ${v.shots}발`],['보지 않고 쏜 총알',v=>`${v.blind}발`],
    ['라운드마다 잡은 봇',v=>`${v.downs.toFixed(1)}명`]];
  return <section className="data-card duel-report" aria-label="연막과 섬광 분석">
    {heading}
    {r.rounds<SMOKE_MIN_ROUNDS&&<p className="field-note">{`${r.rounds}라운드만 기록되었습니다. ${SMOKE_MIN_ROUNDS}라운드부터 조언을 드립니다.`}</p>}
    {past?<><h4><TrendingUp size={16} aria-hidden="true"/> 지난번과 비교</h4><div className="table-wrap"><table className="hold-trend"><thead><tr><th>측정값</th><th>이번</th><th>지난번</th></tr></thead>
      <tbody>{rows.map(([label,show])=><tr key={label}><td>{label}</td><td><b>{show(r)}</b></td><td>{show(past)}</td></tr>)}</tbody></table></div></>
      :<div className="data-rows duel-metrics">{rows.map(([label,show])=><span key={label}>{label}<b>{show(r)}</b></span>)}</div>}
    {r.advice.length>0&&<><h4><AlertTriangle size={16} aria-hidden="true"/> 다음에 고칠 점</h4>
      <ol className="duel-insights duel-plan">{r.advice.map(id=><li key={id} className="duel-insight"><strong>{ADVICE[id].title}</strong><p>{ADVICE[id].text}</p></li>)}</ol></>}
    {r.rounds>=SMOKE_MIN_ROUNDS&&!r.advice.length&&<p className="duel-clean">자리와 싸우는 순서에서 뚜렷한 문제가 보이지 않았습니다. 봇 수나 실력을 한 단계 올려 보세요.</p>}
    <h4><MapIcon size={16} aria-hidden="true"/> 싸운 자리</h4>
    <SquadPlan record={record} place={r.place}>{isSmokeMap(record.map)&&<SmokeOverlay map={record.map} task={record.task}/>}</SquadPlan>
  </section>;
}

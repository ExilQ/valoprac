import {useState} from 'react';
import {AlertTriangle,Flag,Map as MapIcon,Play,TrendingUp} from 'lucide-react';
import {Panel} from '../components/utility/Controls';
import {useApp} from '../app/store';
import {TACTICAL_COURSES} from '../config/mapCourses';
import {loadUseKey,resolveUseKey} from '../config/useKey';
import {isSiteMap,SITE_LAYOUTS} from '../training/site/siteLayouts';
import {SITE_MIN_ROUNDS,reviewSite,type SiteAdvice,type SiteReview} from '../training/site/siteReview';
import {isSiteBots,SITE_BOTS,SITE_RULES,SITE_TASKS,SITE_TITLES,siteTraining,type SiteEnd,type SiteLive,type SiteRecord,type SiteTask} from '../training/site/siteTypes';
import type {SquadLive} from '../training/squad/SquadRounds';
import type {AdaptiveLive} from '../training/adaptive/adaptive';
import type {PracticeMap,SessionData,Settings} from '../engine/types';
import {AdaptiveHud,AdaptiveSetup,AUTO_SKILL_LABEL} from './AdaptiveBot';
import {clock,SquadPlan} from './ClutchTraining';
import {DEFENDER_SKILL_LABELS} from './CombatControls';
import {bindingLabel} from './OperatorScopeControls';
import {TrainingMapPlan} from './TrainingMapPlan';
import {useStored} from './useStored';
import './site.css';

const MAPS=TACTICAL_COURSES.filter(course=>isSiteMap(course.id));
const pct=(v:number|null)=>v===null?'—':`${Math.round(v*100)}%`;
/** The site and its two ways in, on the plan of the map. */
function SiteOverlay({map}:{map:string}){
  const {zone:[left,top,right,bottom],ways}=SITE_LAYOUTS[map];
  return <><rect className="site-zone" x={left} y={top} width={right-left} height={bottom-top}/>
    {ways.map(({at:[x,,z]},i)=><g key={i}><circle className="site-way" cx={x} cy={z} r={1.9}/><text className="site-way-name" x={x} y={z}>{i+1}</text></g>)}</>;
}

/** 13.46 site rounds: defence or retake, the map, the bots and their skill, then the first round. */
export function SiteSetup(){
  const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings),startSite=useApp(x=>x.startSite),last=useApp(x=>x.history).find(h=>h.site)?.site;
  const [picked,setTask]=useState<SiteTask|null>(null),[map,setMap]=useState<PracticeMap|null>(null),[bots,setBots]=useState<number|null>(null),[choice]=useStored(loadUseKey);
  const task=picked??last?.task??'defend',where=map??(last&&isSiteMap(last.map)?last.map as PracticeMap:MAPS[0].id),course=MAPS.find(c=>c.id===where)!;
  const wanted=bots??(last?.task===task?last.bots:null),count=isSiteBots(task,wanted)?wanted:SITE_BOTS[task][0],key=resolveUseKey(choice,s),rules=SITE_RULES[task];
  return <Panel className="exercise-setup clutch-setup site-setup"><h2>거점 훈련</h2>
    <p>{task==='defend'?'봇이 두 진입로 가운데 하나로 들어와 신호기를 설치하려 합니다. 어느 쪽인지 먼저 알아차리고 막으세요.':'봇이 거점을 차지하고 신호기를 켜 두었습니다. 들어가서 정리하고 시간 안에 신호기를 끄세요.'}</p>
    <div className="clutch-choices">
      <div><span className="control-label" id="site-task">훈련</span>
        <div className="duration-options" role="group" aria-labelledby="site-task">
          {SITE_TASKS.map(id=><button type="button" key={id} aria-pressed={task===id} className={task===id?'active':''} onClick={()=>setTask(id)}>{SITE_TITLES[id]}</button>)}</div></div>
      <div><span className="control-label" id="site-bots">봇 수</span>
        <div className="duration-options" role="group" aria-labelledby="site-bots">
          {SITE_BOTS[task].map(n=><button type="button" key={n} aria-pressed={count===n} className={count===n?'active':''} onClick={()=>setBots(n)}>{`${n}명`}</button>)}</div></div>
      <label className="practice-select">맵<select aria-label="거점 맵" value={where} onChange={e=>setMap(e.target.value as PracticeMap)}>
        {MAPS.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="practice-select">봇 실력<select aria-label="봇 실력" value={s.defenderAuto?'auto':s.defenderSkill}
        onChange={e=>update(e.target.value==='auto'?{defenderAuto:true}:{defenderAuto:false,defenderSkill:e.target.value as Settings['defenderSkill']})}>
        <option value="auto">{AUTO_SKILL_LABEL}</option>
        {(Object.keys(DEFENDER_SKILL_LABELS) as Settings['defenderSkill'][]).map(k=><option key={k} value={k}>{DEFENDER_SKILL_LABELS[k]}</option>)}</select></label>
    </div>
    {s.defenderAuto&&<AdaptiveSetup training={siteTraining(task,count)} always/>}
    <div className="clutch-map"><TrainingMapPlan map={where} label={`${course.title}의 거점과 두 진입로`} bare><SiteOverlay map={where}/></TrainingMapPlan>
      <p className="field-note">색칠한 곳이 거점이고, 1과 2가 두 진입로입니다.</p></div>
    <button type="button" className="primary-button" onClick={()=>startSite(where,task,count)}>
      <Play size={16} fill="currentColor" aria-hidden="true"/> <span>{`${rules.rounds}라운드 시작`}</span></button>
    {task==='defend'?<p className="field-note">60초를 버티거나 모두 잡으면 성공입니다. 쓰러지거나 봇이 4초 동안의 설치를 끝내면 실패입니다.</p>
      :<p className="field-note">{`신호기 옆에서 ${key?bindingLabel(key):'—'} 키를 7초 동안 누르면 해제됩니다. 절반을 넘기면 손을 떼어도 거기부터 이어집니다. 한 라운드는 35초이고, 키는 설정에서 바꿀 수 있습니다.`}</p>}
    <p className="field-note">{task==='defend'?'어려운 봇은 한쪽에서 소리를 내고 다른 쪽으로 들어옵니다.':'어려운 봇은 해제 소리를 들으면 나옵니다.'}</p>
  </Panel>;
}

const RESULT:Readonly<Record<SiteEnd,string>>={clear:'모두 잡음 · 성공',held:'끝까지 버팀 · 성공',planted:'설치 완료 · 실패',defused:'해제 완료 · 성공',late:'시간 초과 · 실패',fell:'쓰러짐 · 실패'};
export function SiteHud({live,site,settings,adaptive}:{live:SquadLive;site:SiteLive;settings:Settings;adaptive?:AdaptiveLive}){
  const defend=site.task==='defend',key=resolveUseKey(loadUseKey(),settings),working=!site.end&&(site.busy||!defend&&site.progress>0);
  const label=defend?'봇이 설치하는 중':site.busy?'해제하는 중':'여기부터 이어집니다';
  return <>
    <section className="duel-hud clutch-hud" aria-label="거점 훈련 점수">
      <span className="duel-score"><b>{live.wins}</b><small>성공</small><i>:</i><small>실패</small><b>{live.losses}</b></span>
      <span className="clutch-bots" role="img" aria-label={`남은 봇 ${live.alive} / ${live.bots}`}>{Array.from({length:live.bots},(_,i)=><i key={i} className={i<live.alive?'up':''}/>)}</span>
      <span className="duel-round" aria-live="polite">{site.end?RESULT[site.end]:`${live.round} / ${live.rounds}라운드`}</span>
      {!site.end&&<span className={`clutch-clock ${!defend&&live.left<=10?'late':''}`} aria-label="라운드 남은 시간">{clock(live.left)}</span>}
      {adaptive&&<AdaptiveHud live={adaptive}/>}
    </section>
    {(working||!defend&&site.near&&!site.end)&&<section className={`site-work ${defend?'danger':''}`} aria-label="신호기">
      {working&&<><span>{label}</span><span className="site-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(site.progress*100)}>
        <i style={{width:`${site.progress*100}%`}}/>{!defend&&<b className={site.kept?'kept':''}/>}</span></>}
      {!defend&&site.near&&!site.busy&&key&&<span className="site-prompt"><kbd>{bindingLabel(key)}</kbd> 길게 눌러 해제</span>}
    </section>}
  </>;
}

const ADVICE:Readonly<Record<SiteAdvice,{title:string;text:string}>>={
  way:{title:'진입로를 늦게 알아차린 라운드가 많았습니다',text:'두 진입로를 번갈아 살피고, 발소리가 난 쪽을 먼저 보세요. 두 진입로가 한 번에 보이는 자리를 찾으면 더 쉽습니다.'},
  feint:{title:'반대쪽 소리에 속은 라운드가 많았습니다',text:'발소리 하나만 나면 속임수일 수 있습니다. 소리 쪽을 잠깐 확인한 뒤 바로 반대쪽 진입로도 살피세요.'},
  plant:{title:'설치를 막지 못한 라운드가 있었습니다',text:'설치 소리가 나면 4초 안에 끊어야 합니다. 설치하는 봇은 총을 쏘지 못하므로, 소리가 들리면 바로 각을 열어 쏘세요.'},
  late:{title:'해제할 시간이 모자랐습니다',text:'해제에 7초가 걸립니다. 남은 시간이 15초쯤이면 정리가 덜 됐더라도 신호기로 가서 절반을 먼저 해제해 두세요.'},
  cuts:{title:'해제를 자주 끊겼습니다',text:'해제를 시작하기 전에 신호기가 보이는 자리를 하나씩 확인하세요. 절반만 넘기면 손을 떼어도 거기부터 이어집니다.'},
  idle:{title:'다 잡은 뒤 해제까지 오래 걸렸습니다',text:'마지막 봇을 잡으면 바로 신호기로 달려가세요. 싸우면서 신호기 쪽으로 자리를 옮겨 두면 시간을 아낄 수 있습니다.'},
  place:{title:'같은 자리에서 자주 쓰러졌습니다',text:'아래 평면도에 표시한 자리입니다. 그 자리가 어느 쪽에서 보이는지 살피고, 한쪽만 열리는 자리로 바꿔 보세요.'},
  several:{title:'두 명에게 동시에 보이는 싸움이 많았습니다',text:'모서리에 붙어 한 각만 열어 두세요. 두 번째 봇이 보이면 바로 엄폐로 돌아가 다시 한 명씩 싸우세요.'},
};
export function SiteReport({record,createdAt=Infinity,sessions}:{record:SiteRecord;createdAt?:number;/** Saved sessions; the store's by default. */sessions?:SessionData[]}){
  const history=useApp(x=>x.history),r=reviewSite(record),defend=record.task==='defend';
  const before=(sessions??history).filter(h=>h.site?.task===record.task&&h.site.bots===record.bots&&h.site.rounds.length>=SITE_MIN_ROUNDS&&h.createdAt<createdAt).sort((a,
    b)=>b.createdAt-a.createdAt)[0]?.site;
  const heading=<h3><Flag size={18} aria-hidden="true"/> 거점 분석<span>{`${SITE_TITLES[record.task]} · 봇 ${record.bots}명 · ${r.wins}번 성공 ${r.rounds-r.wins}번 실패`}</span></h3>;
  if(!r.rounds)return <section className="data-card duel-report" aria-label="거점 분석">{heading}<p>끝난 라운드가 없어 분석할 수 없습니다. 한 라운드를 끝까지 해 보세요.</p></section>;
  const past=before&&reviewSite(before),seconds=(v:number|null)=>v===null?'—':`${v.toFixed(1)}초`;
  const rows:[string,(v:SiteReview)=>string][]=[['성공률',v=>pct(v.winRate)],['첫 교전까지 걸린 시간',v=>seconds(v.contact)],
    ...(defend?[['진입로를 알아차린 시간',v=>seconds(v.noticed)],['진입로를 보지 못한 라운드',v=>v.arrivals?`${v.missed}번 / ${v.arrivals}번`:'—'],['설치를 끊은 횟수',v=>`${v.cuts}번`],['설치를 막지 못한 라운드',v=>`${v.tooLate}번`]]
      :[['성공했을 때 남은 시간',v=>seconds(v.left)],['다 잡은 뒤 해제를 시작하기까지',v=>seconds(v.idle)],['해제를 끊긴 횟수',v=>`${v.cuts}번`],['시간 초과',v=>`${v.tooLate}번`]]) as [string,(v:SiteReview)=>string][],
    ['라운드마다 잡은 봇',v=>`${v.downs.toFixed(1)}명`]];
  return <section className="data-card duel-report" aria-label="거점 분석">
    {heading}
    {r.rounds<SITE_MIN_ROUNDS&&<p className="field-note">{`${r.rounds}라운드만 기록되었습니다. ${SITE_MIN_ROUNDS}라운드부터 조언을 드립니다.`}</p>}
    {past?<><h4><TrendingUp size={16} aria-hidden="true"/> 지난번과 비교</h4><div className="table-wrap"><table className="hold-trend"><thead><tr><th>측정값</th><th>이번</th><th>지난번</th></tr></thead>
      <tbody>{rows.map(([label,show])=><tr key={label}><td>{label}</td><td><b>{show(r)}</b></td><td>{show(past)}</td></tr>)}</tbody></table></div></>
      :<div className="data-rows duel-metrics">{rows.map(([label,show])=><span key={label}>{label}<b>{show(r)}</b></span>)}</div>}
    {defend&&<p className="field-note">{`봇이 1번 진입로로 ${r.ways[0]}번, 2번 진입로로 ${r.ways[1]}번 들어왔습니다.`}{r.feints>0&&` ${`반대쪽에서 소리를 낸 라운드는 ${r.feints}번이고, 그중 ${r.feintsWon}번 막았습니다.`}`}</p>}
    {r.advice.length>0&&<><h4><AlertTriangle size={16} aria-hidden="true"/> 다음에 고칠 점</h4>
      <ol className="duel-insights duel-plan">{r.advice.map(id=><li key={id} className="duel-insight"><strong>{ADVICE[id].title}</strong><p>{ADVICE[id].text}</p></li>)}</ol></>}
    {r.rounds>=SITE_MIN_ROUNDS&&!r.advice.length&&<p className="duel-clean">자리와 싸우는 순서에서 뚜렷한 문제가 보이지 않았습니다. 봇 수나 실력을 한 단계 올려 보세요.</p>}
    <h4><MapIcon size={16} aria-hidden="true"/> 싸운 자리</h4>
    <SquadPlan record={record} place={r.place}>{isSiteMap(record.map)&&<SiteOverlay map={record.map}/>}</SquadPlan>
  </section>;
}

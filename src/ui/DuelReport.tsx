import type {VersusLive} from '../versus/opponent';
import {versusOutcome,type VersusReport} from '../versus/report';
import {Latency,ruleLabels,RulesSummary} from './VersusRules';
import {useState} from 'react';
import {Swords,Target,TrendingUp,AlertTriangle,Dumbbell} from 'lucide-react';
import {useApp} from '../app/store';
import type {Settings} from '../engine/types';
import {BOT_MOVEMENT_STYLE_IDS,type BotMovementChoice} from '../engine/tactical/botMovementStyles';
import {botStyleName} from './botStyleNames';
import {analyzeDuel,DUEL_MIN_ROUNDS,type DuelDrill,type DuelInsight,type DuelLive,type DuelRecord} from '../training/duel/duel';
import {DEFENDER_SKILL_LABELS} from './CombatControls';
import {AdaptiveHud,AdaptiveSetup,AUTO_SKILL_LABEL} from './AdaptiveBot';
import type {AdaptiveLive} from '../training/adaptive/adaptive';
import {DUEL_COURSES,isDuelMap} from '../config/mapCourses';

const pct=(v:number|null)=>v===null?'—':`${Math.round(v*100)}%`;
const deg=(v:number|null)=>v===null?'—':`${v.toFixed(1)}°`;
const sec=(v:number|null)=>v===null?'—':`${v.toFixed(2)}초`;

/** Settings that start the 1:1 duel. */
export const DUEL_SETTINGS:Partial<Settings>={practiceMap:'duel',drill:'none',targetCount:1,analysisWall:false,exposureEnabled:true,eliminationRule:'damage'};

/** 13.07: where the fights in each arena begin (measured contact distances). */
const DUEL_ARENA_RANGES:Readonly<Record<(typeof DUEL_COURSES)[number]['id'],string>>={duel:'약 18m','duel-close':'약 10m','duel-mid':'약 14m'};
/** Map selection card: pick the arena, the bot's movement style and skill, then start. */
export function DuelSetup(){
  const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings),setMode=useApp(x=>x.setMode),start=useApp(x=>x.start);
  const style:BotMovementChoice=s.botMovement==='off'?'random':s.botMovement;
  // 13.07: the arena last played stays selected; any other map starts the first arena. The choice is
  // local until the duel starts, so it never changes the map of other modes.
  const [arena,setArena]=useState<string>(isDuelMap(s.practiceMap)?s.practiceMap:'duel');
  const begin=()=>{setMode('free');update({...DUEL_SETTINGS,practiceMap:arena as Settings['practiceMap'],botMovement:style});start();};
  return <section className="duel-setup data-card" aria-label="1:1 봇 결투">
    <header><h2><Swords size={20} aria-hidden="true"/> 1:1 봇 결투</h2>
      <p>봇 한 명과 라운드제로 싸웁니다. 봇은 이동(좌우 무빙·멈춤·지글·와이드), 조준(반응·초탄·추적·반동 제어), 피킹(엄폐 확인·피킹·재피킹) AI를 함께 씁니다. 끝나면 교전 기록으로 내 습관과 문제점, 개선 방향을 알려드립니다.</p></header>
    <div className="duel-setup-controls">
      <label className="practice-select">결투장<select aria-label="결투장" value={arena} onChange={e=>setArena(e.target.value)}>
        {DUEL_COURSES.map(c=><option key={c.id} value={c.id}>{c.title} · {DUEL_ARENA_RANGES[c.id]}</option>)}
      </select></label>
      <label className="practice-select">봇 움직임<select aria-label="봇 움직임" value={style} onChange={e=>update({botMovement:e.target.value as BotMovementChoice})}>
        <option value="random">매 라운드 무작위</option>
        {BOT_MOVEMENT_STYLE_IDS.map(id=><option key={id} value={id}>{botStyleName(id)}</option>)}
      </select></label>
      <label className="practice-select">봇 실력<select aria-label="봇 실력" value={s.defenderAuto?'auto':s.defenderSkill}
        onChange={e=>update(e.target.value==='auto'?{defenderAuto:true}:{defenderAuto:false,defenderSkill:e.target.value as Settings['defenderSkill']})}>
        <option value="auto">{AUTO_SKILL_LABEL}</option>
        {(Object.keys(DEFENDER_SKILL_LABELS) as Settings['defenderSkill'][]).map(k=><option key={k} value={k}>{DEFENDER_SKILL_LABELS[k]}</option>)}
      </select></label>
      <button type="button" className="primary-button" onClick={begin}><Swords size={16} aria-hidden="true"/> 결투 시작</button>
    </div>
    {s.defenderAuto&&<AdaptiveSetup/>}
    <p className="field-note">라운드는 한쪽이 쓰러지면 끝나고 1.6초 뒤 자동으로 다시 시작합니다. 5라운드 이상 하면 분석이 정확해집니다. Esc로 끝내면 결과에서 분석을 볼 수 있습니다.</p>
  </section>;
}

const ROUND_RESULT={win:'라운드 승리',loss:'라운드 패배',draw:'동시에 쓰러져 무승부'};
/** HUD scoreboard during the duel. */
export function DuelHud({live,versus,adaptive}:{live:DuelLive;versus?:VersusLive;adaptive?:AdaptiveLive}){
  return <section className="duel-hud" aria-label="결투 점수" aria-live="polite">
    <span className="duel-score"><b>{live.wins}</b><small>나</small><i>:</i><small>{versus?'상대':'봇'}</small><b>{live.losses}</b></span>
    {versus&&(versus.connectionLost||versus.reconnecting||versus.opponentAway||versus.opponentLeft||versus.opponentPaused||versus.waiting)&&<span className="versus-status">
      {versus.connectionLost?'연결이 끊겼습니다. Esc로 끝내세요':versus.reconnecting?'연결이 끊겨 다시 연결하는 중…'
        :versus.opponentAway?'상대 연결이 끊겨 돌아오기를 기다리는 중…':versus.opponentLeft?'상대가 나갔습니다. Esc로 끝내세요':versus.opponentPaused?'상대가 일시정지했습니다':'상대를 기다리는 중'}</span>}
    <span className="duel-round">{live.between?(ROUND_RESULT[live.lastResult??'loss'])+` · ${live.resumeIn.toFixed(1)}초 뒤 다음 라운드`:`${live.round}라운드`}</span>
    {versus?.setup&&<span className="versus-goal">{ruleLabels(versus.setup).join(' · ')}</span>}
    {versus&&<Latency ms={versus.latency}/>}
    {adaptive&&<AdaptiveHud live={adaptive}/>}
  </section>;
}

const VOID_REASON:Record<NonNullable<VersusReport['reason']>,string>={quit:'끝까지 마치지 않아 무효입니다. 패배로 세지 않습니다.',
  opponent:'상대가 먼저 나가 무효입니다. 패배로 세지 않습니다.',connection:'연결이 끊겨 무효입니다. 패배로 세지 않습니다.',
  dispute:'상대가 체력의 두 배를 맞고도 쓰러지지 않아 무효입니다. 패배로 세지 않습니다.'};
/** 13.10: the outcome of a real-time 1:1 match (the analysis below reads the same rounds). */
export function VersusResult({report}:{report:VersusReport}){
  const outcome=versusOutcome(report);
  return <section className="data-card duel-report" aria-label="실시간 1:1 결과">
    <h3><Swords size={18} aria-hidden="true"/> 실시간 1:1 결과<span data-locale="literal">{report.wins} : {report.losses}</span></h3>
    <p>{outcome==='win'?'승리했습니다!':outcome==='loss'?'이번 대결은 졌습니다. 아래 분석으로 다음 대결을 준비하세요.':VOID_REASON[report.reason??'quit']}</p>
    {report.setup&&<RulesSummary setup={report.setup}/>}
    <p className="field-note">아래 분석의 ‘봇’은 이번 대결의 상대 플레이어입니다. {report.setup?'동시에 쓰러진 라운드는 세지 않습니다.':'동시에 쓰러진 라운드는 양쪽 모두 패배로 기록됩니다.'}</p>
  </section>;
}

function DrillButton({drill}:{drill:DuelDrill}){
  const update=useApp(x=>x.updateSettings),setMode=useApp(x=>x.setMode),start=useApp(x=>x.start);
  const go=()=>{
    if(drill.kind==='mode'){setMode(drill.mode);update({practiceMap:'range',drill:'none'});}
    else if(drill.map==='complex'){setMode('free');update({practiceMap:'complex',peekScenario:'free',drill:'none',targetCount:11,eliminationRule:'damage',analysisWall:false,exposureEnabled:true});}
    else{setMode('free');update({practiceMap:drill.map,drill:'none',targetCount:12,analysisWall:false,exposureEnabled:false,eliminationRule:'damage'});}
    start();
  };
  return <button type="button" className="secondary-button duel-drill" onClick={go}><Dumbbell size={14} aria-hidden="true"/> {drill.label}</button>;
}
export function Insight({item,plan=false}:{item:DuelInsight;plan?:boolean}){
  return <li className="duel-insight"><strong>{item.title}</strong><span>{item.evidence}</span>{plan||item.advice?<p>{item.advice}</p>:null}{plan&&item.drill&&<DrillButton drill={item.drill}/>}</li>;
}

/** Results: score, numbers, traits, strengths, problems and the improvement plan. */
export function DuelReport({record,adaptive=false}:{record:DuelRecord;adaptive?:boolean}){
  const a=analyzeDuel(record),m=a.metrics;
  if(!m.rounds)return <section className="data-card duel-report"><h3><Swords size={18} aria-hidden="true"/> 1:1 결투 분석</h3><p>끝난 라운드가 없어 분석할 수 없습니다. 봇과 한 번 이상 맞붙어 보세요.</p></section>;
  return <section className="data-card duel-report" aria-label="1:1 결투 분석">
    <h3><Swords size={18} aria-hidden="true"/> 1:1 결투 분석<span>{m.wins}승 {m.losses}패 · 승률 {pct(m.winRate)}</span></h3>
    {a.provisional&&<p className="field-note">{m.rounds}라운드만 기록되어 잠정 결과입니다. {DUEL_MIN_ROUNDS}라운드 이상이면 더 믿을 만합니다.</p>}
    {a.traits.length>0&&<p className="duel-traits"><b>나의 교전 스타일</b>{a.traits.map(t=><span key={t} className="duel-trait">{t}</span>)}</p>}
    <div className="data-rows duel-metrics">
      <span>교전 시작 조준 오차<b>{deg(m.placementError)}</b></span>
      <span>세로 오차(+는 머리보다 낮음)<b>{m.placementPitch===null?'—':`${m.placementPitch>0?'+':''}${m.placementPitch.toFixed(1)}°`}</b></span>
      <span>봇이 보인 뒤 첫 발<b>{sec(m.firstShotDelay)}</b></span>
      <span>첫 발 명중 · 머리<b>{pct(m.firstShotAccuracy)} · {pct(m.firstShotHead)}</b></span>
      <span>전체 명중 · 머리 비율<b>{pct(m.accuracy)} · {pct(m.headRate)}</b></span>
      <span>이동 중 사격<b>{pct(m.movingShotShare)}</b></span>
      <span>연사 6발째 이후 명중<b>{pct(m.lateAccuracy)}</b></span>
      <span>먼저 피킹 · 승률<b>{pct(m.peekShare)} · {pct(m.peekWinRate)}</b></span>
      <span>기다릴 때 승률<b>{pct(m.holdWinRate)}</b></span>
      <span>먼저 쏜 라운드 · 승률<b>{pct(m.firstShooterShare)} · {pct(m.firstShooterWinRate)}</b></span>
      <span>평균 교전 거리<b>{m.meanDistance===null?'—':`${m.meanDistance.toFixed(1)}미터`}</b></span>
    </div>
    {a.strengths.length>0&&<><h4><TrendingUp size={16} aria-hidden="true"/> 잘하는 점</h4><ul className="duel-insights">{a.strengths.map(i=><Insight key={i.id} item={i}/>)}</ul></>}
    {a.problems.length>0?<><h4><AlertTriangle size={16} aria-hidden="true"/> 문제점</h4><ul className="duel-insights">{a.problems.map(i=><Insight key={i.id} item={i}/>)}</ul>
      <h4><Target size={16} aria-hidden="true"/> 개선 방향 (우선순위)</h4><ol className="duel-insights duel-plan">{a.plan.map(i=><Insight key={i.id} item={i} plan/>)}</ol></>
      :<p className="duel-clean">기록된 교전에서 뚜렷한 문제점이 보이지 않았습니다. {adaptive?'봇 난도는 이기는 만큼 저절로 올라갑니다.':'봇 실력을 한 단계 올려 보세요.'}</p>}
  </section>;
}

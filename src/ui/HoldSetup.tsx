import {useState} from 'react';
import {Crosshair} from 'lucide-react';
import {useApp} from '../app/store';
import type {Settings} from '../engine/types';
import {HOLD_COURSES,isHoldMap} from '../config/mapCourses';
import {DIRECTION_NAMES,HOLD_LEVELS,HOLD_PROGRAMS,HOLD_ROUND_GOALS,PEEK_NAMES,PROGRAM_NAMES,PROGRAM_NOTES,
  directionName,holdHeight,holdSeconds,type HoldCue,type HoldLive,type HoldRound} from '../training/hold/holdTypes';
import {DEFENDER_SKILL_LABELS} from './CombatControls';

/** 13.23 hold practice: the setup card and the scoreboard (same parts as the 1:1 duel). The result is in
 * HoldReport.tsx: it needs the analysis of the AI package, which the menu must not load. */
export const HOLD_SETTINGS:Partial<Settings>={practiceMap:'hold-mid',drill:'none',targetCount:1,analysisWall:false,exposureEnabled:false,eliminationRule:'damage',combatMode:'gunfight'};
const RANGES:Readonly<Record<(typeof HOLD_COURSES)[number]['id'],string>>={'hold-close':'약 10m','hold-mid':'약 14m','hold-long':'약 20m','hold-mixed':'8~20m, 높낮이'};

/** Distance, the side the bot comes from and its skill, for the setup card and the training panel. `arena` is what the select shows. */
export function HoldChoices({arena,onArena}:{arena:string;onArena:(id:Settings['practiceMap'])=>void}){
  const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings);
  return <>
    <label className="practice-select">훈련 방식<select aria-label="대기샷 훈련 방식" value={s.holdProgram} onChange={e=>update({holdProgram:e.target.value as Settings['holdProgram']})}>
      {HOLD_PROGRAMS.map(id=><option key={id} value={id}>{PROGRAM_NAMES[id]}</option>)}
    </select></label>
    <label className="practice-select">라운드 수<select aria-label="대기샷 라운드 수" value={s.holdRounds} onChange={e=>update({holdRounds:Number(e.target.value)})}>
      {HOLD_ROUND_GOALS.map(n=><option key={n} value={n}>{n?`${n}라운드`:'직접 끝낼 때까지'}</option>)}
    </select></label>
    <label className="practice-select">거리<select aria-label="대기 거리" value={arena} onChange={e=>onArena(e.target.value as Settings['practiceMap'])}>
      {HOLD_COURSES.map(c=><option key={c.id} value={c.id}>{c.title} · {RANGES[c.id]}</option>)}
    </select></label>
    <label className="practice-select">봇이 나오는 방향<select aria-label="봇이 나오는 방향" value={s.holdSide} onChange={e=>update({holdSide:e.target.value as Settings['holdSide']})}>
      {(Object.keys(DIRECTION_NAMES) as Settings['holdSide'][]).map(k=><option key={k} value={k}>{DIRECTION_NAMES[k]}</option>)}
    </select></label>
    <label className="practice-select">봇 실력<select aria-label="대기샷 봇 실력" value={s.holdAdaptive?'auto':s.defenderSkill}
      onChange={e=>update(e.target.value==='auto'?{holdAdaptive:true}:{holdAdaptive:false,defenderSkill:e.target.value as Settings['defenderSkill']})}>
      <option value="auto">자동 (내 실력에 맞춤)</option>
      {(Object.keys(DEFENDER_SKILL_LABELS) as Settings['defenderSkill'][]).map(k=><option key={k} value={k}>{DEFENDER_SKILL_LABELS[k]}</option>)}
    </select></label>
    <p className="field-note hold-program-note">{PROGRAM_NOTES[s.holdProgram]}</p>
  </>;
}
export function HoldSetup(){
  const map=useApp(x=>x.settings.practiceMap),update=useApp(x=>x.updateSettings),setMode=useApp(x=>x.setMode),start=useApp(x=>x.start);
  const [arena,setArena]=useState<Settings['practiceMap']>(isHoldMap(map)?map:'hold-mid');
  const begin=()=>{setMode('free');update({...HOLD_SETTINGS,practiceMap:arena});start();};
  return <section className="duel-setup data-card" aria-label="대기샷 훈련">
    <header><h2><Crosshair size={20} aria-hidden="true"/> 대기샷 훈련</h2>
      <p>각을 잡고 기다리다 나오는 봇을 먼저 쏘는 훈련입니다. 봇은 항상 고른 방향으로 나옵니다. 나오는 시점과 방식(넓게, 좁게, 어깨만 보였다가, 조용히 걸어서, 앉으면서)은 라운드마다 다르고, 나에게 잘 통한 방식을 점점 더 자주 씁니다.</p></header>
    <div className="duel-setup-controls">
      <HoldChoices arena={arena} onArena={setArena}/>
      <button type="button" className="primary-button" onClick={begin}><Crosshair size={16} aria-hidden="true"/> 대기샷 시작</button>
    </div>
    <p className="field-note">라운드마다 잡을 각이 벽 모서리, 양쪽이 열린 벽, 문으로 바뀌지만 봇이 나오는 방향은 같습니다. 8라운드 이상 하면 조준선을 어디에 두어야 하는지 알려드립니다. 정한 라운드를 마치거나 Esc로 끝내면 결과에서 분석을 볼 수 있습니다.</p>
  </section>;
}

const cm=(m:number)=>`${Math.round(Math.abs(m)*100)}cm`;
/** What to change in the next round, in one line. */
export function cueText({id,value}:HoldCue):string{
  switch(id){
    case 'good':return '좋은 자리였습니다. 그대로 유지하세요';
    case 'early':return '봇이 보이기 전에 쐈습니다. 머리가 보일 때 쏘세요';
    case 'unseen':return '봇 머리를 보기 전에 끝났습니다. 몸이 덜 드러나는 자리에 서세요';
    case 'elsewhere':return '다른 곳을 보고 있었습니다. 봇이 나올 모서리부터 찾으세요';
    case 'low':return `조준선을 ${cm(value)} 올리세요`;
    case 'high':return `조준선을 ${cm(value)} 내리세요`;
    case 'hugging':return `모서리에서 ${cm(value)} 더 떨어뜨리세요`;
    case 'wide':return `모서리 쪽으로 ${cm(value)} 당기세요`;
    case 'moving':return '움직이면서 쐈습니다. 멈춘 채 기다리세요';
    case 'slow':return `자리는 좋았고 첫 발이 ${holdSeconds(value)}로 늦었습니다`;
  }
}
function LastRound({round}:{round:HoldRound}){
  const {kind,held,shot}=round.sample;
  return <span className="duel-round">{PEEK_NAMES[kind]}{held&&<> · 조준선 {holdHeight(held.height)}</>}{shot&&<> · 첫 발 {holdSeconds(shot.after)}</>}</span>;
}
export function HoldHud({live}:{live:HoldLive}){
  return <section className="duel-hud" aria-label="대기샷 점수" aria-live="polite">
    <span className="duel-score"><b>{live.wins}</b><small>나</small><i>:</i><small>봇</small><b>{live.losses}</b></span>
    {live.direction&&<span className="duel-round">{directionName(live.direction)}</span>}
    <span className="duel-round">{live.between?`${live.last?.result==='win'?'라운드 승리':live.last?.result==='loss'?'라운드 패배':'시간 초과'} · ${live.resumeIn.toFixed(1)}초 뒤 다음 라운드`
      :`${live.round}${live.goal?` / ${live.goal}`:''}라운드`}</span>
    {live.between&&live.cue&&<strong className={`hold-cue ${live.cue.good?'good':''}`}>{cueText(live.cue)}</strong>}
    {live.between&&live.last&&<LastRound round={live.last}/>}
    {live.level!==undefined&&<span className="duel-round">{`봇 단계 ${live.level} / ${HOLD_LEVELS.length}`}{!!live.placedStreak&&live.placedStreak>1&&<> · {`좋은 자리 ${live.placedStreak}연속`}</>}</span>}
  </section>;
}

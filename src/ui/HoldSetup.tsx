import {useState} from 'react';
import {Crosshair} from 'lucide-react';
import {useApp} from '../app/store';
import type {Settings} from '../engine/types';
import {HOLD_COURSES,isHoldMap} from '../config/mapCourses';
import {DIRECTION_NAMES,PEEK_NAMES,directionName,holdHeight,holdSeconds,type HoldLive,type HoldRound} from '../training/hold/holdTypes';
import {DEFENDER_SKILL_LABELS} from './CombatControls';

/** 13.23 hold practice: the setup card and the scoreboard (same parts as the 1:1 duel). The result is in
 * HoldReport.tsx: it needs the analysis of the AI package, which the menu must not load. */
export const HOLD_SETTINGS:Partial<Settings>={practiceMap:'hold-mid',drill:'none',targetCount:1,analysisWall:false,exposureEnabled:false,eliminationRule:'damage',combatMode:'gunfight'};
const RANGES:Readonly<Record<(typeof HOLD_COURSES)[number]['id'],string>>={'hold-close':'약 10m','hold-mid':'약 14m','hold-long':'약 20m'};

/** Distance, the side the bot comes from and its skill, for the setup card and the training panel. `arena` is what the select shows. */
export function HoldChoices({arena,onArena}:{arena:string;onArena:(id:Settings['practiceMap'])=>void}){
  const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings);
  return <>
    <label className="practice-select">거리<select aria-label="대기 거리" value={arena} onChange={e=>onArena(e.target.value as Settings['practiceMap'])}>
      {HOLD_COURSES.map(c=><option key={c.id} value={c.id}>{c.title} · {RANGES[c.id]}</option>)}
    </select></label>
    <label className="practice-select">봇이 나오는 방향<select aria-label="봇이 나오는 방향" value={s.holdSide} onChange={e=>update({holdSide:e.target.value as Settings['holdSide']})}>
      {(Object.keys(DIRECTION_NAMES) as Settings['holdSide'][]).map(k=><option key={k} value={k}>{DIRECTION_NAMES[k]}</option>)}
    </select></label>
    <label className="practice-select">봇 실력<select aria-label="대기샷 봇 실력" value={s.defenderSkill} onChange={e=>update({defenderSkill:e.target.value as Settings['defenderSkill']})}>
      {(Object.keys(DEFENDER_SKILL_LABELS) as Settings['defenderSkill'][]).map(k=><option key={k} value={k}>{DEFENDER_SKILL_LABELS[k]}</option>)}
    </select></label>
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
    <p className="field-note">라운드마다 잡을 각이 벽 모서리, 양쪽이 열린 벽, 문으로 바뀌지만 봇이 나오는 방향은 같습니다. 8라운드 이상 하면 조준선을 어디에 두어야 하는지 알려드립니다. Esc로 끝내면 결과에서 분석을 볼 수 있습니다.</p>
  </section>;
}

function LastRound({round}:{round:HoldRound}){
  const {kind,held,shot}=round.sample;
  return <span className="duel-round">{PEEK_NAMES[kind]}{held&&<> · 조준선 {holdHeight(held.height)}</>}{shot&&<> · 첫 발 {holdSeconds(shot.after)}</>}</span>;
}
export function HoldHud({live}:{live:HoldLive}){
  return <section className="duel-hud" aria-label="대기샷 점수" aria-live="polite">
    <span className="duel-score"><b>{live.wins}</b><small>나</small><i>:</i><small>봇</small><b>{live.losses}</b></span>
    {live.direction&&<span className="duel-round">{directionName(live.direction)}</span>}
    <span className="duel-round">{live.between?`${live.last?.result==='win'?'라운드 승리':live.last?.result==='loss'?'라운드 패배':'시간 초과'} · ${live.resumeIn.toFixed(1)}초 뒤 다음 라운드`:`${live.round}라운드`}</span>
    {live.between&&live.last&&<LastRound round={live.last}/>}
  </section>;
}

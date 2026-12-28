/** 12.54: shared result views, split from Results.tsx so the statistics page does not load the motion
 * comparison and scenario compiler (and with them Three.js). */
import {ListenReport} from './ListenReport';
import {DuelReport,VersusResult} from './DuelReport';
import {AdaptiveResult} from './AdaptiveBot';
import {useApp} from '../app/store';
import {ClutchReport} from './ClutchTraining';
import {DeathmatchReport} from './DeathmatchTraining';
import {SiteReport} from './SiteTraining';
import {SmokeReport} from './SmokeTraining';
import {HoldReport} from './HoldReport';
import {localeTag} from '../i18n/locale';
import {HopFeedback} from './MechanicsFeedback';
import {PeekingFeedback,OperatorFeedback} from './PeekingFeedback';
import {gameplayMetrics} from '../training/analytics/gameplay';
import {SessionCaptureNote} from './SessionCaptureNote';
import {SessionReplay} from './SessionReplay';
import type { SessionData } from '../engine/types';
import type {ExerciseTrendPoint} from '../training/exercises/trend';
import { ALL_WEAPONS } from '../config/weapons';
import { trainingMapTitle } from './trainingPresentation';
import { SprayPlot } from './SprayPlot';
import './analytics.css';
import { Crosshair, Target, Timer, TrendingUp } from 'lucide-react';

export function Trend({sessions}:{sessions:SessionData[]}){
  const data=sessions.slice(0,14).reverse();
  if(!data.length)return <div className="empty-chart">완료된 훈련이 쌓이면 실제 명중률 추이를 표시합니다.</div>;
  return <div className="trend-chart"><svg viewBox="0 0 720 170" role="img" aria-label="최근 훈련의 헤드샷 명중률 추이, 세로축 0에서 100퍼센트"><path d="M 45 135 H 700 M 45 80 H 700 M 45 25 H 700" stroke="var(--line,#38424c)" strokeDasharray="3 5"/>{[0,50,100].map(n=><text x="8" y={139-n*1.1} key={n} className="trend-axis">{n}%</text>)}<polyline points={data.map((s,i)=>`${45+i/Math.max(1,data.length-1)*655},${135-s.summary.headshotAccuracy*1.1}`).join(' ')} fill="none" stroke="var(--accent,#ef5261)" strokeWidth="2"/>{data.map((s,i)=><circle key={s.id} cx={45+i/Math.max(1,data.length-1)*655} cy={135-s.summary.headshotAccuracy*1.1} r="3" fill="var(--ink,#ecedeb)" stroke="var(--accent,#ef5261)"><title>{`${new Date(s.createdAt).toLocaleDateString(localeTag())} · ${s.summary.headshotAccuracy.toFixed(1)}%`}</title></circle>)}</svg><div><span>이전 기록</span><span>최근 {data.length}회 · 헤드샷 명중률</span></div></div>;
}
/** 13.06: score trend of one one-minute task (completed runs, oldest first). */
export function ExerciseTrend({points,label}:{points:ExerciseTrendPoint[];label:string}){
  if(!points.length)return <div className="empty-chart">이 과제를 60초 끝까지 완료하면 점수 추이를 표시합니다.</div>;
  const top=Math.max(10,Math.ceil(Math.max(...points.map(p=>p.score))/10)*10),x=(i:number)=>45+i/Math.max(1,points.length-1)*655,y=(v:number)=>135-v/top*110;
  return <div className="trend-chart"><svg viewBox="0 0 720 170" role="img" aria-label="최근 1분 과제 점수 추이">
    <path d="M 45 135 H 700 M 45 80 H 700 M 45 25 H 700" stroke="var(--line,#38424c)" strokeDasharray="3 5"/>
    {[0,top/2,top].map(n=><text x="8" y={139-n/top*110} key={n} className="trend-axis">{n}</text>)}
    <polyline points={points.map((p,i)=>`${x(i)},${y(p.score)}`).join(' ')} fill="none" stroke="var(--accent,#ef5261)" strokeWidth="2"/>
    {points.map((p,i)=><circle key={p.id} cx={x(i)} cy={y(p.score)} r="3" fill="var(--ink,#ecedeb)"
     stroke="var(--accent,#ef5261)"><title>{`${new Date(p.createdAt).toLocaleDateString(localeTag())} · ${p.score}`}</title></circle>)}
  </svg><div><span>이전 기록</span><span>최근 {points.length}회 · {label}</span></div></div>;
}
function ReactionPlot({times}:{times:number[]}){
  const bins=[0,0,0,0,0];times.forEach(t=>bins[Math.min(4,Math.floor(t/0.15))]++);const max=Math.max(1,...bins);
  return <div className="reaction-plot">{bins.map((n,i)=><div key={i}><b>{n}</b><i style={{height:`${n/max*70+2}px`}}/><span>{i<4?`${i*150}–${(i+1)*150}`:'600+'}</span></div>)}<small>밀리초 · 방향 전환 후 머리 재획득 지연</small></div>;
}
export function ResultDetails({session}:{session:SessionData}){
  const fresh=useApp(x=>x.screen==='results'&&x.result?.id===session.id);
  // Nothing is shot at in the hearing drill, so its answers take the place of every shooting figure.
  if(session.listen)return <><SessionCaptureNote session={session}/><SessionReplay session={session}/><ListenReport session={session} record={session.listen}/></>;
  const s=session.summary;const ms=(n:number)=>`${Math.round(n*1000)} 밀리초`;
  return <>
    <div className="result-metrics" aria-label="이번 훈련의 핵심 측정값"><div><Crosshair size={19}/><small>헤드샷 명중률</small><strong>{s.headshotAccuracy.toFixed(1)}<em>%</em></strong><span>{s.heads} / {s.shots}발</span></div><div><Target size={19}/><small>제거한 표적</small><strong>{s.eliminations}<em>개</em></strong><span>설정된 제거 규칙 적용</span></div><div><Timer size={19}/><small>평균 제거 시간</small><strong>{s.averageEliminationTime?s.averageEliminationTime.toFixed(2):'—'}<em>초</em></strong><span>표적 생성부터 제거까지</span></div><div><TrendingUp size={19}/><small>첫 발 헤드샷</small><strong>{s.firstShotHeadshot.toFixed(1)}<em>%</em></strong><span>각 연사 묶음의 첫 발 기준</span></div></div>
    <SessionCaptureNote session={session}/><SessionReplay session={session}/>{session.operator&&<OperatorFeedback report={session.operator}/>}
    {session.settings.practiceMap==='bunny'&&session.movement&&<HopFeedback h={session.movement}/>}{session.versus&&<VersusResult report={session.versus}/>}
    {session.clutch||session.site||session.smoke||session.deathmatch?<>{session.adaptive&&<AdaptiveResult record={session.adaptive} fresh={fresh}/>}
      {session.deathmatch?<DeathmatchReport record={session.deathmatch} seconds={session.duration} createdAt={session.createdAt}/>
        :session.clutch?<ClutchReport record={session.clutch} createdAt={session.createdAt}/>:session.smoke
        ?<SmokeReport record={session.smoke} createdAt={session.createdAt}/>:<SiteReport record={session.site!} createdAt={session.createdAt}/>}</>
      :session.hold?<HoldReport record={session.hold} createdAt={session.createdAt}/>:session.duel?<>{session.adaptive&&<AdaptiveResult record={session.adaptive} fresh={fresh}/>}<DuelReport record={session.duel} adaptive={!!session.adaptive}/></>:session.peeking&&<PeekingFeedback report={session.peeking}/>}<details className="result-details-disclosure"><summary>사격·이동 세부 분석 <span>탄착 · 제동 · 추적 · 발소리</span></summary><section className="data-card"><h3>이동·정조준·고저차 분석</h3><div className="data-rows">{gameplayMetrics(session.shots).map(m=><span key={m.id}>{({stationary:'정확도 준비',moving:'이동 오차',ads:'정조준',high:'높은 적',low:'낮은 적'})[m.id]}<b>{m.count}발 · {m.accuracy===null?'미측정':`${m.accuracy.toFixed(1)}% 명중`} · {m.meanSpeed.toFixed(2)}미터/초</b></span>)}</div><p className="field-note">최근 상세 사격 기록 기준입니다. 높은·낮은 적은 내 발 위치와 적 발 위치의 차이 0.4미터 이상으로 구분합니다. 조준 전환 시간은 최근 사격 이벤트의 상태 전환 시점부터 기록하며 화면의 실제 광학 반응 시간은 아닙니다.</p></section>{session.drill&&session.drill.attempts>0&&<section className="data-card"><h3>톡브레이킹 과제</h3><div className="data-rows"><span>사격 시도<b>{session.drill.attempts}회</b></span><span>지정 방향 제동 헤드샷<b>{session.drill.successes}회</b></span><span>이른 발사<b>{session.drill.early}회</b></span><span>잘못된 시작 방향<b>{session.drill.wrongDirection}회</b></span></div></section>}{session.tactical&&<section className="data-card"><h3>전술 각체크</h3><div className="data-rows"><span>완료한 각<b>{session.tactical.clears}개</b></span><span>사망<b>{session.tactical.deaths}회</b></span><span>최장 누적 노출<b>{session.tactical.maxExposure.toFixed(2)}초</b></span></div><p className="field-note">{session.settings.combatMode==='gunfight'?'교전 훈련 · 실제 탄도 피해로 판정':session.settings.combatMode==='learning'?'각 학습 · 사격 피해 없음':session.settings.exposureMode==='persistent'?'엄폐 중 회복하는 누적 노출':'엄폐 시 초기화하는 연속 노출'} · 감도와 분리된 훈련 규칙</p></section>}
    {session.footsteps&&<section className="data-card"><h3>발소리 훈련</h3><div className="data-rows"><span>발생한 발소리<b>{session.footsteps.events}회</b></span><span>한 개 이상 봇에게 들린 발소리<b>{session.footsteps.botHeardEvents}회</b></span><span>종료 시 잔여 누적<b>{(session.footsteps.finalAccumulation*100).toFixed(0)}%</b></span></div><p className="field-note">{trainingMapTitle(session.settings)} · 임시 보정 모델입니다. 게이지 잔여량 자체는 봇 탐지를 일으키지 않습니다.</p></section>}

    {session.mode==='free'&&<p className="field-note">누적 사격·제거 통계는 전체 훈련 기준입니다. 탄착·반응 분포는 최근 상세 기록을 기준으로 표시합니다.</p>}
    {session.weaponTotals&&<section className="data-card"><h3>무기별 사격 통계</h3><div className="data-rows">{Object.entries(session.weaponTotals).map(([id,v])=><span key={id}>{ALL_WEAPONS[id as keyof typeof ALL_WEAPONS].name}<b>{v.shots}발 · 명중 {v.shots?(v.hits/v.shots*100).toFixed(1):'0'}% · 평균 산포 {v.shots?(v.spreadSum/v.shots).toFixed(2):'0'}도 · 잔여 반동 {v.shots?Math.sqrt(v.recoilSquared/v.shots).toFixed(2):'0'}도</b></span>)}</div></section>}
    <div className="result-columns"><section className="data-card"><h3>사격 분석<span>{s.shots}발</span></h3><div className="hit-bar"><i style={{width:`${s.headshotAccuracy}%`}}/><i style={{width:`${(s.bodies+s.limbs)/Math.max(1,s.shots)*100}%`}}/><i style={{flex:1}}/></div><div className="data-rows"><span>헤드샷 <b>{s.heads}</b></span><span>몸통 명중 <b>{s.bodies}</b></span><span>팔다리 명중 <b>{s.limbs}</b></span><span>빗나감 <b>{s.misses} · {s.missRate.toFixed(1)}%</b></span><span>첫 발 부위 명중률 <b>{s.firstShotAccuracy.toFixed(1)}%</b></span><span>몸통 명중 빈도 <b>{(s.bodies/Math.max(1,s.shots)*100).toFixed(1)}%</b></span></div></section>
    <section className="data-card"><h3>제동 타이밍<span>{s.brakingSamples}회 측정</span></h3><div className="data-rows"><span>정확도 기준까지 평균 <b>{s.brakingMeasuredSamples?ms(s.averageBrakeDuration):'—'}</b></span><span>발사 순간 평균 속도 <b>{s.brakingSamples?`${s.averageShotSpeed.toFixed(2)} 미터/초`:'—'}</b></span><span>기준 통과 대비 발사 시점 <b>{s.brakingTimingSamples?ms(s.averageThresholdDelta):'—'}</b></span><span>타이밍 표준편차 <b>{s.brakingTimingSamples?ms(s.brakingConsistency):'—'}</b></span><span>정지·방향 반전까지 평균 <b>{s.decelerationSamples?ms(s.averageDecelerationDuration):'—'}</b></span><span>정지 전 사격 <b>{s.earlyShots}회</b></span></div><p className="field-note">각 제동 동작의 첫 발만 비교합니다. 음수는 기준 통과 전, 양수는 통과 후 사격입니다.</p></section></div>
    {session.mode==='braking'&&<section className="data-card comparison-card"><h3>중립 정지와 반대 입력 비교</h3><div className="table-wrap"><table><thead><tr><th>제동 방법</th><th>측정 횟수</th><th>평균 제동 시간</th><th>헤드샷 성공률</th></tr></thead><tbody><tr><td>키 놓기</td><td>{s.neutral.count}</td><td>{s.neutral.count?ms(s.neutral.duration):'—'}</td><td>{s.neutral.count?`${s.neutral.headshotRate.toFixed(1)}%`:'—'}</td></tr><tr><td>반대 방향 입력</td><td>{s.opposite.count}</td><td>{s.opposite.count?ms(s.opposite.duration):'—'}</td><td>{s.opposite.count?`${s.opposite.headshotRate.toFixed(1)}%`:'—'}</td></tr></tbody></table></div><p className="field-note">현재 임시 이동 모델에 대한 개인 측정 결과입니다. 특정 제동 방법의 우월성을 미리 가정하지 않습니다.</p></section>}
    {(session.mode==='spray'||session.mode==='free')&&<section className="data-card spray-card"><h3>스프레이 분석<span>벽 탄착 {s.spray.count}개</span></h3><SprayPlot session={session}/><div className="spray-numbers"><span>가로 분산 폭 <b>{s.spray.width.toFixed(3)} 미터</b></span><span>세로 분산 폭 <b>{s.spray.height.toFixed(3)} 미터</b></span><span>평균 중심 거리 <b>{s.spray.meanRadius.toFixed(3)} 미터</b></span><span>반경 표준편차 <b>{s.spray.stability.toFixed(3)} 미터</b></span><span>각도 오차 제곱평균근 <b>{s.spray.angularRms.toFixed(2)}도</b></span><span>반복 연사 일관성 오차 <b>{s.spray.consistency===null?'연사 2묶음 이상 필요':`${s.spray.consistency.toFixed(3)} 미터`}</b></span></div></section>}
    {(session.mode==='tracking'||session.mode==='free')&&<div className="result-columns"><section className="data-card"><h3>머리 추적</h3><div className="tracking-score"><strong>{s.trackingAccuracy.toFixed(1)}<small>%</small></strong><span>표적의 머리에 조준한 시간 비율</span></div><div className="data-rows"><span>각도 오차 제곱평균근 <b>{s.trackingRms.toFixed(2)}도</b></span><span>표적 제거 효율 <b>{(s.eliminations/Math.max(session.duration,1)*60).toFixed(1)}개/분</b></span></div></section><section className="data-card"><h3>방향 전환 반응 분포<span>{s.reactionTimes.length}회</span></h3><ReactionPlot times={s.reactionTimes}/><p className="field-note">방향 전환 후 2초 이내에 머리를 다시 조준한 게임 내 지연입니다. 시각 반응속도 자체를 측정한 값은 아닙니다.</p></section></div>}
    </details>
  </>;
}

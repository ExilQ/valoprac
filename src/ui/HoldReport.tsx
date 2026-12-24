import {AlertTriangle,Crosshair,Play,Target,TrendingUp} from 'lucide-react';
import {useApp} from '../app/store';
import {holdCells,holdSummary,nextHoldStep,type HoldSummary} from '../training/hold/holdCoach';
import {HOLD_SETTINGS} from './HoldSetup';
import {ANGLE_NAMES,HOLD_LEVELS,PEEK_NAMES,PROGRAM_NAMES,holdHeight as height,holdSeconds as sec,type HoldRecord} from '../training/hold/holdTypes';
import type {SessionData,Settings} from '../engine/types';
import {Insight} from './DuelReport';
import {analyzeHold,HOLD_REVIEW_ROUNDS} from '../training/hold/holdReview';

const pct=(v:number|null)=>v===null?'—':`${Math.round(v*100)}%`;
const past=(v:number|null)=>v===null?'—':Math.abs(v)<.05?'모서리 위':`${Math.round(Math.abs(v)*100)}cm ${v<0?'벽 쪽':'바깥'}`;

/** Where the crosshair was when each head appeared: the wall on one side, the head's height as the line, and the
 * spot to hold for this player. Every round is drawn as if the wall were on the left. */
const X0=-1,X1=2.4,Y0=-.9,Y1=.6,SCALE=170;
function HoldPlot({record,best}:{record:HoldRecord;best:number|null}){
  const dots=record.rounds.flatMap(r=>r.sample.held?[{r,x:r.sample.held.gap,y:r.sample.held.height}]:[]),inside=dots.filter(d=>d.x>=X0&&d.x<=X1&&d.y>=Y0&&d.y<=Y1);
  if(!dots.length)return null;
  const x=(v:number)=>(v-X0)*SCALE,y=(v:number)=>(Y1-v)*SCALE;
  return <figure className="hold-plot">
    <svg viewBox={`0 0 ${(X1-X0)*SCALE} ${(Y1-Y0)*SCALE}`} role="img" aria-label="봇이 보인 순간의 조준선 위치">
      <rect className="hold-plot-wall" x={0} y={0} width={x(0)} height={(Y1-Y0)*SCALE}/>
      <line className="hold-plot-level" x1={x(0)} x2={x(X1)} y1={y(0)} y2={y(0)}/>
      {best!==null&&best<=X1&&<circle className="hold-plot-head" cx={x(best)} cy={y(0)} r={.17*SCALE}/>}
      {inside.map(({r,x:gap,y:level})=><circle key={r.index} className={r.result==='win'?'hold-plot-dot':'hold-plot-dot missed'} cx={x(gap)} cy={y(level)} r={5}>
        <title>{`${r.index+1}라운드 · ${r.result==='win'?'승리':r.result==='loss'?'패배':'시간 초과'} · 모서리에서 ${past(gap)} · ${height(level)}`}</title></circle>)}
      <text className="hold-plot-text" x={x(0)/2} y={24} textAnchor="middle">벽</text>
      <text className="hold-plot-text" x={x(X1)-8} y={y(0)-8} textAnchor="end">머리 높이</text>
    </svg>
    <figcaption><span><i className="hold-key"/>이긴 라운드의 조준선</span><span><i className="hold-key missed"/>지거나 비긴 라운드의 조준선</span>
      {best!==null&&<span><i className="hold-key head"/>알맞은 조준 자리</span>}{inside.length<dots.length&&<span>{`그림 밖 ${dots.length-inside.length}회`}</span>}</figcaption>
  </figure>;
}

/** This set beside the one before it and the usual one. */
function HoldTrend({now,past}:{now:HoldSummary;past:HoldSummary[]}){
  const mean=(pick:(s:HoldSummary)=>number|null)=>{const v=past.slice(0,5).flatMap(s=>{const x=pick(s);return x===null?[]:[x];});return v.length?v.reduce((a,b)=>a+b,0)/v.length:null;};
  const rate=(v:number|null)=>v===null?'—':`${v.toFixed(1)}회`;
  const rows:[string,(s:HoldSummary)=>number|null,(v:number|null)=>string][]=[['알맞은 자리에서 기다린 비율',s=>s.placed,pct],['승률',s=>s.winRate,pct],
    ['봇이 보인 뒤 첫 발',s=>s.toShot,sec],['첫 발 머리 명중',s=>s.head,pct],['1분당 라운드',s=>s.perMinute,rate]];
  return <><h4><TrendingUp size={16} aria-hidden="true"/> 지난 세트와 비교</h4>
    <div className="table-wrap"><table className="hold-trend"><thead><tr><th>측정값</th><th>이번</th><th>지난 세트</th><th>최근 5세트 평균</th></tr></thead>
      <tbody>{rows.map(([label,pick,show])=><tr key={label}><td>{label}</td>
        <td><b>{show(pick(now))}</b></td><td>{show(past[0]?pick(past[0]):null)}</td><td>{show(mean(pick))}</td></tr>)}</tbody></table></div></>;
}
/** The next set, one press away. */
function HoldNext({record,earlier}:{record:HoldRecord;earlier:HoldRecord[]}){
  const update=useApp(s=>s.updateSettings),setMode=useApp(s=>s.setMode),start=useApp(s=>s.start),step=nextHoldStep(record,earlier);
  if(!step)return null;
  const go=()=>{setMode('free');update({...HOLD_SETTINGS,practiceMap:record.arena as Settings['practiceMap'],holdProgram:record.program??'match',...step.patch});start();};
  return <div className="hold-next"><div><strong>{`다음 세트: ${PROGRAM_NAMES[step.patch.holdProgram??record.program??'match']}`}</strong><p>{step.reason}</p></div>
    <button type="button" className="primary-button" onClick={go}><Play size={16} aria-hidden="true"/> 이어서 훈련하기</button></div>;
}

export function HoldReport({record,createdAt=Infinity,sessions}:{record:HoldRecord;createdAt?:number;/** Saved sessions; the store's by default. */sessions?:SessionData[]}){
  const history=useApp(s=>s.history);
  const earlier=(sessions??history).filter(h=>h.hold&&h.hold.rounds.length>=5&&h.createdAt<createdAt).sort((x,y)=>y.createdAt-x.createdAt).map(h=>h.hold!);
  const a=analyzeHold(record),r=a.review;
  if(!r.rounds)return <section className="data-card duel-report"><h3><Crosshair size={18} aria-hidden="true"/> 대기샷 분석</h3><p>끝난 라운드가 없어 분석할 수 없습니다. 봇이 나올 때까지 한 번 이상 기다려 보세요.</p></section>;
  const summary=holdSummary(record),cells=holdCells([record,...earlier.slice(0,4)]).filter(c=>c.fought>=3);
  return <section className="data-card duel-report" aria-label="대기샷 분석">
    <h3><Crosshair size={18} aria-hidden="true"/> 대기샷 분석<span>{`${a.wins}승 ${a.losses}패${a.draws?` ${a.draws}무`:''} · 승률 ${pct(r.winRate)}`}</span></h3>
    {a.provisional&&<p className="field-note">{`${r.rounds}라운드만 기록되었습니다. ${HOLD_REVIEW_ROUNDS}라운드부터 조언을 드립니다.`}</p>}
    <HoldNext record={record} earlier={earlier}/>
    <HoldPlot record={record} best={r.bestGap}/>
    <div className="data-rows duel-metrics">
      <span>기다릴 때 조준선 높이<b>{height(r.height)}</b></span>
      <span>모서리에서 조준선까지<b>{past(r.gap)}</b></span>
      <span>알맞은 조준 자리<b>{past(r.bestGap)}</b></span>
      <span>봇이 보인 뒤 첫 발<b>{sec(r.toShot)}</b></span>
      <span>첫 발 머리 명중<b>{pct(r.firstShotHead)}</b></span>
      <span>알맞은 자리에서 기다린 비율<b>{pct(summary.placed)}</b></span>
      {summary.level!==null&&<span>봇 단계<b>{`${summary.level} / ${HOLD_LEVELS.length}`}</b></span>}
      {summary.follow!==null&&<span>두 번째 봇까지 걸린 시간<b>{sec(summary.follow)}</b></span>}
      {r.elsewhere!==null&&r.elsewhere>0&&<span>다른 각을 보고 있던 라운드<b>{pct(r.elsewhere)}</b></span>}
    </div>
    <h4><Target size={16} aria-hidden="true"/> 봇이 나온 방식별 승률</h4>
    <div className="data-rows duel-metrics">{a.kinds.map(k=><span key={k.kind}>{PEEK_NAMES[k.kind]}<b>{`${k.fought}라운드 중 ${k.won}승`}</b></span>)}</div>
    {cells.length>0&&<><h4><Target size={16} aria-hidden="true"/> 각과 방식별 승률 (최근 5세트)</h4>
      <div className="data-rows duel-metrics">{cells.sort((x,y)=>x.won/x.fought-y.won/y.fought||y.fought-x.fought).slice(0,6)
        .map(c=><span key={c.angle+c.kind}>{ANGLE_NAMES[c.angle]} · {PEEK_NAMES[c.kind]}<b>{pct(c.won/c.fought)}</b></span>)}</div></>}
    {earlier.length>0&&<HoldTrend now={summary} past={earlier.map(holdSummary)}/>}
    {a.plan.length>0?<><h4><AlertTriangle size={16} aria-hidden="true"/> 개선 방향 (우선순위)</h4><ol className="duel-insights duel-plan">{a.plan.map(i=><Insight key={i.id} item={i} plan/>)}</ol></>
      :!a.provisional&&(summary.placed??1)>=.5&&<p className="duel-clean">조준선 위치와 첫 발에서 뚜렷한 문제점이 보이지 않았습니다. 봇 실력이나 거리를 한 단계 올려 보세요.</p>}
  </section>;
}

import {AlertTriangle,Crosshair,Target} from 'lucide-react';
import {PEEK_NAMES,holdHeight as height,holdSeconds as sec,type HoldRecord} from '../training/hold/holdTypes';
import {Insight} from './DuelReport';
import {analyzeHold,HOLD_REVIEW_ROUNDS} from '../training/hold/holdReview';

const pct=(v:number|null)=>v===null?'—':`${Math.round(v*100)}%`;
const past=(v:number|null)=>v===null?'—':Math.abs(v)<.05?'모서리 위':`${Math.round(Math.abs(v)*100)}cm ${v<0?'벽 쪽':'바깥'}`;

/** Where the crosshair was when each head appeared: the wall on one side, the head's height as the line, and the
 * spot where the head usually was by the time of the first shot. Every round is drawn as if the wall were on the left. */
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
      {best!==null&&<span><i className="hold-key head"/>쏠 때쯤 봇 머리</span>}{inside.length<dots.length&&<span>{`그림 밖 ${dots.length-inside.length}회`}</span>}</figcaption>
  </figure>;
}

export function HoldReport({record}:{record:HoldRecord}){
  const a=analyzeHold(record),r=a.review;
  if(!r.rounds)return <section className="data-card duel-report"><h3><Crosshair size={18} aria-hidden="true"/> 대기샷 분석</h3><p>끝난 라운드가 없어 분석할 수 없습니다. 봇이 나올 때까지 한 번 이상 기다려 보세요.</p></section>;
  return <section className="data-card duel-report" aria-label="대기샷 분석">
    <h3><Crosshair size={18} aria-hidden="true"/> 대기샷 분석<span>{`${a.wins}승 ${a.losses}패${a.draws?` ${a.draws}무`:''} · 승률 ${pct(r.winRate)}`}</span></h3>
    {a.provisional&&<p className="field-note">{`${r.rounds}라운드만 기록되었습니다. ${HOLD_REVIEW_ROUNDS}라운드부터 조언을 드립니다.`}</p>}
    <HoldPlot record={record} best={r.bestGap}/>
    <div className="data-rows duel-metrics">
      <span>기다릴 때 조준선 높이<b>{height(r.height)}</b></span>
      <span>모서리에서 조준선까지<b>{past(r.gap)}</b></span>
      <span>쏠 때쯤 봇 머리 위치<b>{past(r.bestGap)}</b></span>
      <span>봇이 보인 뒤 첫 발<b>{sec(r.toShot)}</b></span>
      <span>첫 발 머리 명중<b>{pct(r.firstShotHead)}</b></span>
      {r.elsewhere!==null&&r.elsewhere>0&&<span>다른 각을 보고 있던 라운드<b>{pct(r.elsewhere)}</b></span>}
    </div>
    <h4><Target size={16} aria-hidden="true"/> 봇이 나온 방식별 승률</h4>
    <div className="data-rows duel-metrics">{a.kinds.map(k=><span key={k.kind}>{PEEK_NAMES[k.kind]}<b>{`${k.fought}라운드 중 ${k.won}승`}</b></span>)}</div>
    {a.plan.length>0?<><h4><AlertTriangle size={16} aria-hidden="true"/> 개선 방향 (우선순위)</h4><ol className="duel-insights duel-plan">{a.plan.map(i=><Insight key={i.id} item={i} plan/>)}</ol></>
      :!a.provisional&&<p className="duel-clean">조준선 위치와 첫 발에서 뚜렷한 문제점이 보이지 않았습니다. 봇 실력이나 거리를 한 단계 올려 보세요.</p>}
  </section>;
}

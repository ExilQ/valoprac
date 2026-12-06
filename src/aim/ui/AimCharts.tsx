import {useState,useEffect,useMemo} from 'react';
import {COLS,type AimRecord} from '../types';
import {angularDistance} from '../math';
import {gpPredict} from '../optimizer';
import type {CandidateResult} from '../statistics';
export const number=(n:number|null|undefined,unit='',digits=2)=>n===null||n===undefined||!Number.isFinite(n)?'미측정':`${n.toFixed(digits)}${unit}`;
export function SeriesChart({values,label,unit=''}:{values:{x:number;y:number}[];label:string;unit?:string}){
 if(!values.length)return <p className="aim-empty">표시할 실제 측정값이 없습니다.</p>;
 const minX=Math.min(...values.map(v=>v.x)),maxX=Math.max(minX+1,...values.map(v=>v.x)),maxY=Math.max(.01,...values.map(v=>v.y)),minY=Math.min(0,...values.map(v=>v.y)),points=values.map(v=>`${40+(v.x-minX)/(maxX-minX)*640},${170-(v.y-minY)/(maxY-minY)*145}`).join(' ');
 return <figure className="aim-chart"><figcaption>{label}</figcaption><svg viewBox="0 0 710 205" role="img" aria-label={label}><path d="M40 20H685 M40 95H685" fill="none" stroke="var(--chart-grid,#d7dfdf)"/><path d="M40 20V170H685" fill="none" stroke="var(--chart-axis,#53636d)"/><polyline points={points} fill="none" stroke="var(--chart-primary,#146d73)" strokeWidth="2"/><text x="2" y="22">{maxY.toFixed(2)}{unit}</text><text x="2" y="173">{minY.toFixed(2)}</text><text x="40" y="196">{minX.toFixed(1)}</text><text x="640" y="196">{maxX.toFixed(1)}</text></svg></figure>;
}
export function SensitivityCurve({results,base,range,model=false}:{results:CandidateResult[];base?:number;range?:[number,number]|null;model?:boolean}){
 const values=results.slice().filter(v=>Number.isFinite(v.score)).sort((a,b)=>a.sensitivity-b.sensitivity),[selected,setSelected]=useState<number|null>(null);
 const active=values.find(v=>v.sensitivity===selected)??values.find(v=>v.sensitivity===base)??values[0];
 const canModel=model&&values.length>=4&&values.every(v=>v.rounds>=2&&v.interval!==null);
 const predictions=useMemo(()=>{if(!canModel)return [];
   const low=Math.min(...values.map(v=>v.sensitivity)),high=Math.max(...values.map(v=>v.sensitivity)),observations=values.map(v=>({x:v.sensitivity,y:v.score,variance:v.interval?((v.interval[1]-v.interval[0])/3.92)**2:.04}));
   return Array.from({length:61},(_,i)=>{const sensitivity=Math.exp(Math.log(low)+(Math.log(high)-Math.log(low))*i/60);
   return {sensitivity,...gpPredict(observations,sensitivity)};});},[canModel,results]);
 if(!values.length)return <p className="aim-empty">비교 가능한 반복 블록을 완료하면 실측 성능을 표시합니다. 빈 그래프를 추정 점수로 채우지 않습니다.</p>;
 const low=Math.min(values[0].sensitivity,base??Infinity,range?.[0]??Infinity),high=Math.max(values.at(-1)!.sensitivity,base??0,range?.[1]??0),x=(v:number)=>60+(Math.log(v)-Math.log(low))/(Math.log(high/low)||1)*600,y=(v:number)=>175-Math.max(0,Math.min(1,v))*150;
 const predictionBand=predictions.length?[...predictions.map(v=>`${x(v.sensitivity)},${y(v.mean+1.96*v.sd)}`),...predictions.slice().reverse().map(v=>`${x(v.sensitivity)},${y(v.mean-1.96*v.sd)}`)].join(' '):'';
 return <figure className="aim-chart precision-curve"><figcaption>감도별 성능 · 목표별 정규화 비교값 · 실력 백분율 아님</figcaption><svg viewBox="0 0 710 230" role="img" aria-label="감도별 실측 성능, 반복 구간과 기준 감도" onPointerMove={e=>{const rect=e.currentTarget.getBoundingClientRect(),at=(e.clientX-rect.left)/rect.width*710;
   setSelected(values.reduce((a,b)=>Math.abs(x(a.sensitivity)-at)<Math.abs(x(b.sensitivity)-at)?a:b).sensitivity);}}>
  <path d="M50 25H685 M50 100H685" stroke="var(--chart-grid,#d7dfdf)" fill="none"/><path d="M50 20V175H685" stroke="var(--chart-axis,#53636d)" fill="none"/><text x="20" y="25">1</text><text x="20" y="178">0</text>
  {range&&<rect x={x(range[0])} y="20" width={Math.max(2,x(range[1])-x(range[0]))} height="155" fill="var(--chart-primary,#146d73)" opacity=".10"/>}
  {base!==undefined&&<><path d={`M${x(base)} 20V175`} stroke="var(--chart-axis,#53636d)" strokeDasharray="4 4"/><text x={Math.min(625,x(base)+5)} y="15">기준 {number(base,'',3)}</text></>}
  {!!predictions.length&&<><polygon points={predictionBand} fill="var(--chart-secondary,#386c91)" opacity=".11"/><polyline points={predictions.map(v=>`${x(v.sensitivity)},${y(v.mean)}`).join(' ')} stroke="var(--chart-secondary,#386c91)" strokeDasharray="5 4" fill="none"/></>}
  {values.map(v=><g key={v.sensitivity}>{v.interval&&<path d={`M${x(v.sensitivity)} ${y(v.interval[0])}V${y(v.interval[1])}`} stroke="var(--chart-axis,#53636d)" strokeWidth="2"/>}<circle cx={x(v.sensitivity)} cy={y(v.score)} r={v.sensitivity===active.sensitivity?7:4} fill={v.sensitivity===active.sensitivity?'var(--chart-primary,#146d73)':'var(--surface,#fff)'} stroke="var(--chart-primary,#146d73)" strokeWidth="2"/><text x={x(v.sensitivity)-16} y="202">{v.sensitivity.toFixed(3)}</text><title>{`감도 ${v.sensitivity.toFixed(3)} · 실측 ${v.score.toFixed(3)} · ${v.rounds}반복`}</title></g>)}<text x="280" y="222">감도 · 로그 간격</text>
 </svg><div className="curve-candidates" aria-label="그래프의 감도 선택">{values.map(v=><button key={v.sensitivity} aria-pressed={v.sensitivity===active.sensitivity} onClick={()=>setSelected(v.sensitivity)}>{v.sensitivity.toFixed(3)}</button>)}</div>
 <p className="curve-readout" aria-live="polite"><strong>감도 {number(active.sensitivity,'',3)}</strong><span>실측 {number(active.score,'',3)}</span><span>{active.rounds}개 완전 반복 · {active.blocks}블록</span><span>구간 {active.interval?active.interval.map(v=>v.toFixed(3)).join('–'):'독립 반복 부족'}</span></p>
 <small>점은 실측값, 세로선은 반복 묶음의 불확실성 구간입니다. 후보 사이가 동등하다는 뜻은 아닙니다. {canModel?'점선과 음영은 고정 가정을 둔 GP 평균·모형 구간이며, 개인 효과의 확률이 아닙니다.':'충분한 반복 후보가 없거나 모형을 선택하지 않아 예측선을 표시하지 않습니다.'}</small></figure>;
}
const PHASE_LABELS:Record<string,string>={reaction:'반응 구간',initiation:'이동 개시',ballistic:'초기 플릭',deceleration:'감속',approach:'첫 접근',correction:'미세 보정',stabilization:'안정화',shot:'발사'};
const PHASE_COLORS:Record<string,string>={reaction:'var(--phase-reaction,#53636d)',initiation:'var(--phase-initiation,#6c687b)',ballistic:'var(--phase-ballistic,#146d73)',deceleration:'var(--phase-deceleration,#386c91)',approach:'var(--phase-approach,#4d725e)',correction:'var(--phase-correction,#876021)',stabilization:'var(--phase-stabilization,#176b52)',shot:'var(--chart-highlight,#b74743)'};
function traceRows(record:AimRecord){return Array.from({length:Math.floor(record.trace.length/COLS)},(_,i)=>({t:record.trace[i*COLS],x:record.trace[i*COLS+3],y:record.trace[i*COLS+4],tx:record.trace[i*COLS+5],ty:record.trace[i*COLS+6],r:record.trace[i*COLS+7],kind:record.trace[i*COLS+8]}));}
export function TrajectoryReplay({record}:{record:AimRecord}){
 const [at,setAt]=useState(1),[play,setPlay]=useState(false);
 useEffect(()=>{setAt(1);
   setPlay(false);},[record.meta.id]);
 useEffect(()=>{if(!play)return;
   let frame=0,start=0;
   const animate=(now:number)=>{if(!start)start=now;
   const t=Math.min(1,(now-start)/Math.max(200,record.meta.duration*1000));
   setAt(t);
   if(t<1)frame=requestAnimationFrame(animate);else setPlay(false);};
   frame=requestAnimationFrame(animate);
   return()=>cancelAnimationFrame(frame);},[play,record.meta.id]);
 const rows=traceRows(record);if(!rows.length)return <p className="aim-empty">보관 한도를 지난 궤적은 요약 지표만 남아 있습니다.</p>;
 const phases=record.metrics.phases??[],minX=Math.min(...rows.map(p=>Math.min(p.x,p.tx)))-1,maxX=Math.max(...rows.map(p=>Math.max(p.x,p.tx)))+1,minY=Math.min(...rows.map(p=>Math.min(p.y,p.ty)))-1,maxY=Math.max(...rows.map(p=>Math.max(p.y,p.ty)))+1,scale=Math.min(620/(maxX-minX),250/(maxY-minY)),px=(v:number)=>45+(v-minX)*scale,py=(v:number)=>285-(v-minY)*scale,start=rows[0].t,end=rows.at(-1)!.t,selected=rows.filter(p=>p.t<=start+(end-start)*at),last=selected.at(-1)??rows[0];
 return <div className="aim-replay"><figure className="aim-chart"><figcaption>실제 각도 궤적 · 단계별 조준 경로 / 점선 표적 / 원형 클릭</figcaption><svg viewBox="0 0 710 320" role="img" aria-label="초기 플릭·감속·미세보정 실제 궤적 재생"><polyline points={selected.map(p=>`${px(p.tx)},${py(p.ty)}`).join(' ')} stroke="var(--chart-primary,#146d73)" fill="none" strokeDasharray="4 3"/>{selected.slice(1).map((p,i)=>{const phase=phases.find(q=>p.t-start>=q.start&&p.t-start<=q.end);
   return <path key={i} d={`M${px(selected[i].x)} ${py(selected[i].y)}L${px(p.x)} ${py(p.y)}`} stroke={phase?PHASE_COLORS[phase.phase]:'var(--chart-primary,#146d73)'} strokeWidth="2"/>;})}{selected.filter(p=>p.kind===1).map((p,i)=><circle key={i} cx={px(p.x)} cy={py(p.y)} r="5" stroke="var(--chart-highlight,#b74743)" fill="none"/>)}<circle cx={px(last.tx)} cy={py(last.ty)} r={Math.max(2,last.r*scale)} stroke="var(--chart-primary,#146d73)" fill="none"/><circle cx={px(last.x)} cy={py(last.y)} r="3" fill="var(--chart-primary,#146d73)"/><text x="45" y="310">수평·수직 단위: 도 · 현재 {(last.t-start).toFixed(2)}초</text></svg></figure>
 {phases.length>0?<div className="trajectory-phases" aria-label="측정된 동작 구간">{phases.map((p,i)=><span key={i}><i style={{background:PHASE_COLORS[p.phase]}}/>{PHASE_LABELS[p.phase]} {Math.round(p.start*1000)}–{Math.round(p.end*1000)}ms</span>)}</div>:<p className="field-note">분리 가능한 단계를 식별하지 못했습니다. 연속 스와이프를 정지 플릭으로 가정하지 않습니다.</p>}
 <div className="practice-buttons"><button onClick={()=>{setAt(0);
   setPlay(true);}}>궤적 재생</button><button onClick={()=>setPlay(false)}>재생 정지</button></div><label className="range-field"><span>재생 위치 {Math.round(at*100)}%</span><input aria-label="궤적 재생 위치" type="range" min="0" max="1" step=".005" value={at} onChange={e=>{setPlay(false);
   setAt(+e.target.value);}}/></label><SeriesChart values={rows.map(p=>({x:p.t-start,y:angularDistance(p.x,p.y,p.tx,p.ty)}))} label="시간에 따른 조준 오차 · 가로 초 / 세로 도" unit="°"/></div>;
}
export function TrajectoryComparison({before,after}:{before:AimRecord;after:AimRecord}){
 const a=traceRows(before),b=traceRows(after);if(!a.length||!b.length)return <p className="field-note">두 측정의 실제 궤적이 모두 보관되어야 비교할 수 있습니다.</p>;
 const relative=(rows:ReturnType<typeof traceRows>)=>rows.map(p=>({x:p.x-rows[0].x,y:p.y-rows[0].y})),aa=relative(a),bb=relative(b),all=[...aa,...bb],lowX=Math.min(...all.map(p=>p.x))-1,highX=Math.max(...all.map(p=>p.x))+1,lowY=Math.min(...all.map(p=>p.y))-1,highY=Math.max(...all.map(p=>p.y))+1,scale=Math.min(620/(highX-lowX),180/(highY-lowY)),points=(rows:typeof aa)=>rows.map(p=>`${45+(p.x-lowX)*scale},${210-(p.y-lowY)*scale}`).join(' ');
 return <figure className="aim-chart"><figcaption>실제 궤적 비교 · 시작점 정렬 · 실선 기준 / 점선 비교</figcaption><svg viewBox="0 0 710 235" role="img" aria-label="두 실제 시도의 조준 궤적 비교"><polyline points={points(aa)} stroke="var(--chart-primary,#146d73)" strokeWidth="2" fill="none"/><polyline points={points(bb)} stroke="var(--chart-comparison,#876021)" strokeWidth="2" strokeDasharray="6 4" fill="none"/><text x="45" y="227">기준 감도 {before.meta.sensitivity} / 비교 감도 {after.meta.sensitivity} · 단위 도</text></svg><small>한 쌍의 시각 비교는 통계적 개선 판정이 아닙니다. 표적 난도와 입력 조건이 같은 시도만 선택합니다.</small></figure>;
}

import {grouping,gameplayMetrics} from '../training/analytics/gameplay';
import type { ShotEvent } from '../engine/types';
import type { Runtime, Telemetry } from '../engine/Runtime';
export function LiveRecoil({runtime,telemetry,compact=false}:{compact?:boolean;runtime:Pick<Runtime,'simulation'>|null;telemetry:Telemetry}){
 return <RecoilReadout compact={compact} shots={runtime?.simulation.shots.slice(-36)??[]} spread={telemetry.spread} recoil={telemetry.recoil}/>;
}
export function RecoilReadout({shots,spread,recoil,compact=false}:{compact?:boolean;shots:ShotEvent[];spread:number;recoil:number}){
const group=grouping(shots),metrics=gameplayMetrics(shots);
const wall=shots.filter(s=>s.hit==='wall'&&s.impact.z<-29.9);
const mx=wall.reduce((a,s)=>a+s.impact.x,0)/Math.max(1,wall.length),my=wall.reduce((a,s)=>a+s.impact.y,0)/Math.max(1,wall.length),extent=Math.max(0.4,...wall.map(s=>Math.max(Math.abs(s.impact.x-mx),Math.abs(s.impact.y-my))));
 const compensation=shots.reduce((sum,s)=>sum+Math.hypot(s.recoil.pitch,s.recoil.yaw),0)/Math.max(1,shots.length);
 return <aside className="live-recoil"><b>반동 분석 · 최근 36발</b><svg viewBox="0 0 240 160" role="img" aria-label="실시간 벽 탄착과 반동 진행"><path d="M 60 15 V 145 M 10 80 H 110 M 130 80 H 230" stroke="#3c5862"/>{wall.map((s,i)=><circle key={i} cx={60+(s.impact.x-mx)/extent*46} cy={80-(s.impact.y-my)/extent*60} r="2" fill="#9de6ca"/>)}<polyline fill="none" stroke="#e8be80" strokeWidth="1.5" points={shots.map((s,i)=>`${130+i/Math.max(1,shots.length-1)*100},${140-Math.min(120,s.recoil.pitch*9)}`).join(' ')}/><polyline fill="none" stroke="#9bc9ec" points={shots.map((s,i)=>`${130+i/Math.max(1,shots.length-1)*100},${80-s.recoil.yaw*8}`).join(' ')}/></svg>{!compact&&<span>세로 반동 · 가로 반동</span>}<small>현재 산포 {spread.toFixed(2)}도 · 잔여 반동 {recoil.toFixed(2)}도</small>{!compact&&<small>보정 후 잔여 반동 {compensation.toFixed(2)}도 · 최근 벽 탄착 {wall.length}</small>}{group&&<><small>탄착군 가로 {group.width.toFixed(2)} · 세로 {group.height.toFixed(2)} · 지름 {group.diameter.toFixed(2)}미터</small><small>각 산포 제곱평균 {group.angularRms.toFixed(2)}도 · 발사 속도 {group.meanSpeed.toFixed(2)}미터/초</small><small>완전 정지 후 평균 {Math.round(group.stoppedFor*1000)}밀리초</small></>}{!compact&&metrics.filter(m=>m.count>0).slice(0,3).map(m=><small key={m.id}>{({stationary:'정확도 준비',moving:'이동 오차',ads:'정조준',high:'높은 적',low:'낮은 적'})[m.id]} {m.count}발 · 명중 {m.accuracy?.toFixed(1)}%</small>)}</aside>;
}

import {useEffect,useState,type ReactNode} from 'react';
import {MapPin} from 'lucide-react';
import {loadMapPlans,type MapPlan} from './mapPlanData';

/** Menu-only plan drawn from the same collision/route definitions, precomputed in
 *  public/map-plans.json so the landing page does not need Three.js. */
interface PlanExtras {/** Drawn over the plan, in metres. */children?:ReactNode;
  /** Says what the picture shows, in place of the map's own description. */label?:string;
  /** Only the map: no route, start or defenders. */bare?:boolean;}
export function TrainingMapPlan({map,...extras}:{map:string}&PlanExtras){
 const [plan,setPlan]=useState<MapPlan|null|undefined>(undefined);
 useEffect(()=>{let live=true;setPlan(undefined);void loadMapPlans().then(plans=>{if(live)setPlan(plans?.[map]??null);});return ()=>{live=false;};},[map]);
 return <MapPlanView map={map} plan={plan} {...extras}/>;
}
/** Pure drawing; `undefined` while loading, `null` when the plan is unavailable. */
export function MapPlanView({map,plan,children,label,bare=false}:{map:string;plan:MapPlan|null|undefined}&PlanExtras){
 if(map==='tactical')return <div className="utility-legacy-map-note"><MapPin size={30}/><strong>기존 코너 피킹</strong><p>이전 발소리 시제품입니다. 노출 사망은 지원하지 않습니다.</p></div>;
 if(!plan)return <svg className="utility-map-plan" viewBox="0 0 26 42" role="img" aria-busy={plan===undefined} aria-label={plan===undefined?'평면도를 불러오는 중':'평면도를 불러오지 못했습니다'}/>;
 const [bx,bz,bw,bd]=plan.bounds,[sx,sz]=plan.spawn;
 return <svg className="utility-map-plan" viewBox={`${bx-1} ${bz-1} ${bw+2} ${bd+2}`} role="img" aria-label={label??`${map==='range'?'기본 사격장':plan.title} 실제 엄폐물과 이동 경로 평면도`}>
  <rect x={bx} y={bz} width={bw} height={bd} className="utility-plan-floor"/>
  {plan.boxes.map(([x,z,w,d,wall],i)=><rect key={i} x={x} y={z} width={w} height={d} className={wall?'utility-plan-wall':'utility-plan-cover'}/>)}
  {!bare&&plan.route.length>1&&<polyline points={plan.route.map(([x,z])=>`${x},${z}`).join(' ')} className="utility-plan-route" fill="none" strokeWidth=".35"/>}
  {plan.transfer&&<g><title>전이문 입구 · 전이문 출구</title>{plan.transfer.map(([x,z],i)=><path key={i} d={`M${x} ${z-1}l1 1-1 1-1-1z`} fill="none" stroke="currentColor" strokeWidth=".35"/>)}</g>}
  {!bare&&<>{plan.defenders.map(([x,z],i)=><circle key={i} cx={x} cy={z} r=".7" className="utility-plan-defender"/>)}
  <circle cx={sx} cy={sz} r=".85" className="utility-plan-start"/><path transform={plan.entryYaw?`rotate(${-plan.entryYaw*180/Math.PI} ${sx} ${sz})`:undefined} d={`M${sx-1.5} ${sz+2.3}h3l-1.5-1.4z`} className="utility-plan-start"/></>}
  {children}
 </svg>;
}

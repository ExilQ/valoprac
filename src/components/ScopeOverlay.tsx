import {bindingLabel} from '../ui/OperatorScopeControls';
/** Operator scope; `fixed` draws a single-magnification scope (13.01 Marshal, Outlaw). */
export function ScopeOverlay({amount,zoom,state,zoomBinding='KeyV',fixed}:{amount:number;zoom:number;state?:string;zoomBinding?:string;fixed?:{name:string;zoom:number}}){
 if(!Number.isFinite(amount)||amount<.015)return null;
 const magnification=Number.isFinite(zoom)?zoom:1;
 return <div className="sniper-scope" style={{opacity:Math.min(1,amount*1.4)}} role="img" aria-label={`${fixed?fixed.name:'오퍼레이터'} 스코프 ${magnification.toFixed(1)}배`}>
  <div className="scope-aperture"/><div className="scope-reticle"><i className="scope-center"/><small>{magnification.toFixed(1)}×</small></div>
  <span className="scope-status">{fixed?`${fixed.name} · ${fixed.zoom}× 고정 배율`:state==='bolt-cycling'?'볼트 회복 중':state==='scoping'?'조준 전환 중':`${bindingLabel(zoomBinding)} · 배율 전환`}
    {fixed?'':' / 2.5× · 5×'}</span>
 </div>;
}

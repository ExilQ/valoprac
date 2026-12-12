import {useEffect,useMemo,useRef,useState} from 'react';
import {useFocusTrap} from './focusTrap';
import {X,Check} from 'lucide-react';
import {ALL_GUNS,ALL_WEAPONS,isSidearm,weaponCategory,weaponCost} from '../config/weapons';
import type {WeaponCategory} from '../config/arsenal';
import type {GunId,WeaponId} from '../engine/types';
import {WeaponSilhouette} from './WeaponSelection';
import {trainingKeyLabel} from './trainingPresentation';
import './buyMenu.css';

/** 13.01 in-training buy menu (B). Costs are the competitive prices for
 * reference; the training range never spends credits. Original layout. */
const COLUMNS:{title:string;categories:WeaponCategory[]}[]=[
 {title:'권총',categories:['sidearm']},
 {title:'기관단총 · 산탄총',categories:['smg','shotgun']},
 {title:'소총',categories:['rifle']},
 {title:'저격총 · 중화기',categories:['sniper','heavy']},
];
const CATEGORY_LABEL:Record<WeaponCategory,string>={sidearm:'권총',smg:'기관단총',shotgun:'산탄총',rifle:'소총',sniper:'저격총',heavy:'중화기'};
const PENETRATION={low:'낮음',medium:'중간',high:'높음'} as const;
const decimal=(value:number)=>Number.isInteger(value)?String(value):value.toFixed(2).replace(/0+$/,'').replace(/\.$/,'');

function altLabel(id:GunId){
 const p=ALL_WEAPONS[id],alt=p.alt;
 if(id==='operator')return '스코프 2.5배 · 5배';
 if(!alt)return p.adsZoom>1?`정조준 ${decimal(p.adsZoom)}배`:'없음';
 if(alt.kind==='burst')return `정조준 ${decimal(alt.zoom??1)}배 · ${alt.burst!.count}점사`;
 if(alt.kind==='pellets')return `우클릭 ${alt.pellets}발 산탄`;
 if(alt.kind==='airburst')return `우클릭 공중 폭발탄 (${decimal(alt.detonate??7.5)}미터)`;
 return alt.scope?`스코프 ${decimal(alt.zoom??1)}배`:`정조준 ${decimal(alt.zoom??1)}배`;
}
function rateLabel(id:GunId){
 const p=ALL_WEAPONS[id];
 if(p.spinUp)return `${decimal(p.spinUp.from)}→${decimal(p.spinUp.to)}`;
 return decimal(p.fireMode==='bolt'||p.fireMode==='semi'?p.fireRate:p.fireRate);
}
/** What a key does inside the shop: Esc returns to the pause menu, the
 * shop binding (B unless rebound) closes it and resumes training. */
export function shopKeyAction(code:string,shopKey:string):'pause'|'resume'|null{return code==='Escape'?'pause':code===shopKey?'resume':null;}
const modeLabel=(id:GunId)=>{const m=ALL_WEAPONS[id].fireMode;return m==='auto'?'자동':m==='bolt'?'볼트 액션':'반자동';};

export function BuyMenu({weapon,primary,secondary,shopKey='KeyB',onBuy,onClose}:{weapon:WeaponId;primary:GunId;secondary:GunId;shopKey?:string;onBuy:(id:GunId)=>void;
 onClose:(resume:boolean)=>void}){
 const [focus,setFocus]=useState<GunId>(weapon!=='knife'?weapon:primary);
 const root=useRef<HTMLDivElement>(null);
 const columns=useMemo(()=>COLUMNS.map(c=>({...c,items:ALL_GUNS.filter(id=>c.categories.includes(weaponCategory(id))).sort((a,
   b)=>c.categories.indexOf(weaponCategory(a))-c.categories.indexOf(weaponCategory(b))||weaponCost(a)-weaponCost(b))})),[]);
 useEffect(()=>{root.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();},[]);
 useFocusTrap(root);
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{if(event.repeat)return;const action=shopKeyAction(event.code,shopKey);if(action){event.preventDefault();onClose(action==='resume');}};
  document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);
 },[onClose,shopKey]);
 const shopLabel=trainingKeyLabel(shopKey);
 const p=ALL_WEAPONS[focus];
 return <div className="buy-menu" role="dialog" aria-modal="true" aria-labelledby="buy-menu-title" ref={root}>
  <header className="buy-menu-head">
   <div><p className="buy-menu-eyebrow">훈련 상점</p><h2 id="buy-menu-title">무기 구매</h2></div>
   <dl className="buy-menu-loadout">
    <div><dt>1 주무기</dt><dd>{ALL_WEAPONS[primary].name}</dd></div>
    <div><dt>2 보조 무기</dt><dd>{ALL_WEAPONS[secondary].name}</dd></div>
    <div><dt>크레딧</dt><dd>무제한 <small>훈련장</small></dd></div>
   </dl>
   <button type="button" className="buy-menu-close" onClick={()=>onClose(true)} aria-label="상점 닫고 훈련 계속하기"><X size={18} aria-hidden="true"/><kbd>{shopLabel}</kbd></button>
  </header>
  <div className="buy-menu-body">
   <div className="buy-menu-grid">
    {columns.map(c=><section key={c.title} className="buy-column" aria-label={c.title}><h3>{c.title}</h3>
     {c.items.map(id=>{const item=ALL_WEAPONS[id],owned=id===primary||id===secondary,held=id===weapon;
      return <button type="button" key={id} className="buy-card" data-owned={owned?'true':undefined} aria-pressed={held} onMouseEnter={()=>setFocus(id)} onFocus={()=>setFocus(id)}
        onClick={()=>{setFocus(id);onBuy(id);}} aria-label={`${item.name} 구매 · ${weaponCost(id)} 크레딧`}>
       <span className="buy-card-art"><WeaponSilhouette id={id}/></span>
       <span className="buy-card-name">{item.name}</span>
       <span className="buy-card-cost">{weaponCost(id)===0?'기본':`¤ ${weaponCost(id)}`}</span>
       {owned&&<span className="buy-card-owned"><Check size={12} aria-hidden="true"/>{isSidearm(id)?'보조':'주무기'}</span>}
      </button>;})}
    </section>)}
   </div>
   <aside className="buy-detail" aria-live="polite">
    <p className="buy-detail-kind">{CATEGORY_LABEL[weaponCategory(focus)]} · {modeLabel(focus)}</p>
    <h3>{p.name}</h3>
    <div className="buy-detail-art"><WeaponSilhouette id={focus}/></div>
    <dl className="buy-detail-stats">
     <div><dt>발사 속도</dt><dd>{rateLabel(focus)}<small>발/초</small></dd></div>
     <div><dt>탄창</dt><dd>{p.magazine}<small>/ {p.reserve}</small></dd></div>
     <div><dt>재장전</dt><dd>{decimal(p.reloadTime)}<small>초</small></dd></div>
     <div><dt>이동 속도</dt><dd>{decimal(p.movementSpeed??5.4)}<small>m/s</small></dd></div>
     <div><dt>벽 관통</dt><dd>{PENETRATION[p.penetration??'medium']}</dd></div>
     <div><dt>보조 사격</dt><dd className="buy-alt">{altLabel(focus)}</dd></div>
    </dl>
    <table className="buy-damage"><caption>{p.pellets?`산탄 ${p.pellets}발 · 발당 피해`:'피해'}</caption>
      <thead><tr><th scope="col">거리</th><th scope="col">머리</th><th scope="col">몸통</th><th scope="col">다리</th></tr></thead>
     <tbody>{p.damage.map((d,i)=>{const lower=i===0?0:p.damage[i-1].maxDistance;
       return <tr key={i}><th scope="row">{Number.isFinite(d.maxDistance)?`${lower}–${d.maxDistance}m`:`${lower}m+`}</th>
         <td>{decimal(d.head)}</td><td>{decimal(d.body)}</td><td>{decimal(d.leg)}</td></tr>;})}</tbody></table>
    <p className="buy-detail-note">{isSidearm(focus)?'2번 슬롯(보조 무기)에 장착됩니다.':'1번 슬롯(주무기)에 장착됩니다.'}</p>
   </aside>
  </div>
  <footer className="buy-menu-foot"><span><kbd>클릭</kbd> 구매 후 바로 장착</span><span><kbd>{shopLabel}</kbd> 닫고 계속</span><span><kbd>Esc</kbd> 일시정지 메뉴</span></footer>
 </div>;
}

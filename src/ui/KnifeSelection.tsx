import { useId, useState } from 'react';
import { Check } from 'lucide-react';
import { KNIFE_ATTACKS, KNIFE_SKINS, WEAPONS, type KnifeStyle } from '../config/weapons';
import { equipKnifeSkin, loadKnifeSkin } from '../config/weaponFinishes';
import { useApp } from '../app/store';
import type { KnifeSkinId } from '../engine/types';

const STYLES:readonly {id:KnifeStyle;name:string}[]=[{id:'real',name:'현실'},{id:'fantasy',name:'판타지'},{id:'scifi',name:'SF · 미래'}];

/** Picture of the first-person model itself, made by scripts/render-knife-thumbnails.mjs. */
export function KnifePicture({skin}:{skin:KnifeSkinId}){
  return <img className="weapon-silhouette knife" src={`/knives/${skin}.webp`} width={360} height={120} alt="" loading="lazy" decoding="async"/>;
}

/** Slot 3: choose the knife design. Equipping applies on the next draw. */
export function KnifeSelection(){
  const group=useId(),[skin,setSkin]=useState(loadKnifeSkin),weapon=useApp(s=>s.weapon),choose=useApp(s=>s.setWeapon);
  const knife=WEAPONS.knife,current=KNIFE_SKINS.find(k=>k.id===skin)??KNIFE_SKINS[0];
  return <section className="knife-selection" aria-labelledby={`${group}-title`}>
    <header><div><p className="weapon-row-category">3번 슬롯 · 근접 무기</p><h2 id={`${group}-title`}>칼과 검</h2></div>
      <button type="button" className={weapon==='knife'?'secondary-button':'primary-button'} aria-pressed={weapon==='knife'} onClick={()=>choose('knife')}>{weapon==='knife'?<><Check size={14} aria-hidden="true"/> 칼로 시작</>:'칼을 들고 시작'}</button></header>
    <p className="knife-selection-note">훈련 중 <kbd>1</kbd> 주무기 · <kbd>2</kbd> 보조무기 · <kbd>3</kbd> 칼. 칼을 들면 {knife.movementSpeed}미터/초로 더 빨리 달립니다. 좌클릭 베기 {KNIFE_ATTACKS.slash.damage} · 우클릭 찌르기 {KNIFE_ATTACKS.stab.damage} 피해.</p>
    <div role="radiogroup" aria-label="칼 디자인">
      {STYLES.map(style=><div key={style.id} className="knife-style" role="group" aria-labelledby={`${group}-${style.id}`}>
        <h3 id={`${group}-${style.id}`}>{style.name}</h3>
        <div className="knife-skin-grid">
          {KNIFE_SKINS.filter(item=>item.style===style.id).map(item=><label key={item.id} className={`knife-skin${item.id===skin?' selected':''}`}>
            <input type="radio" name={group} checked={item.id===skin} onChange={()=>setSkin(equipKnifeSkin(item.id))}/>
            <span className="knife-skin-art"><KnifePicture skin={item.id}/></span>
            <span className="knife-skin-text"><strong>{item.name}</strong><small>{item.description}</small></span>
            {item.id===skin&&<Check size={15} aria-hidden="true"/>}
          </label>)}
        </div>
      </div>)}
    </div>
    <p className="knife-selection-current" role="status">장착: {current.name}</p>
  </section>;
}

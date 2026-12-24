import {ALL_WEAPONS} from '../config/weapons';
import type {GunId} from '../engine/types';

export const decimal=(value:number)=>Number.isInteger(value)?String(value):value.toFixed(2).replace(/0+$/,'').replace(/\.$/,'');

/** What right-click does with this gun, for the buy menu and the ammo readout. */
export function altLabel(id:GunId){
 const p=ALL_WEAPONS[id],alt=p.alt;
 if(id==='operator')return '스코프 2.5배 · 5배';
 if(!alt)return p.adsZoom>1?`정조준 ${decimal(p.adsZoom)}배`:'없음';
 if(alt.kind==='burst')return `정조준 ${decimal(alt.zoom??1)}배 · ${alt.burst!.count}점사`;
 if(alt.kind==='pellets')return `우클릭 ${alt.pellets}발 산탄`;
 if(alt.kind==='airburst')return `우클릭 공중 폭발탄 (${decimal(alt.detonate??7.5)}미터)`;
 return alt.scope?`스코프 ${decimal(alt.zoom??1)}배`:`정조준 ${decimal(alt.zoom??1)}배`;
}

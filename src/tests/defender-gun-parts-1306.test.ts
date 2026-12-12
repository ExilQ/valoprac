import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';

// 13.09 model audit (M40): every part of a third-person gun touches the rest of it, as M39 checked for the
// first-person models. The merged silhouette is split into triangle islands; islands whose boxes come within
// 1 mm are joined, and each gun must end as one group. Before M40 the rifles' front post floated 18 mm over the
// fore-end, the Sheriff's front post 12 mm over the barrel and its rear sight 6.5 mm over the frame, and the
// operator's bolt handle stood 6.5 mm off the receiver's side.
const GAP=.001;
function islands(g:T.BufferGeometry){
 const p=g.getAttribute('position'),w=Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i));
 const up=w.map((_,i)=>i),find=(i:number):number=>up[i]===i?i:(up[i]=find(up[i])),at=new Map<string,number>();
 w.forEach((v,i)=>{const k=v.toArray().map(x=>Math.round(x*1e5)).join(),j=at.get(k);if(j===undefined)at.set(k,i);else up[find(i)]=find(j);});
 for(let t=0;t<p.count;t+=3){up[find(t+1)]=find(t);up[find(t+2)]=find(t);}
 const boxes=new Map<number,T.Box3>();
 w.forEach((v,i)=>{const r=find(i);if(!boxes.has(r))boxes.set(r,new T.Box3());boxes.get(r)!.expandByPoint(v);});
 return [...boxes.values()];
}
/** Islands not joined (within GAP) to the largest group, by their centre. */
function loose(parts:T.Box3[]){
 const up=parts.map((_,i)=>i),find=(i:number):number=>up[i]===i?i:(up[i]=find(up[i]));
 for(let i=0;i<parts.length;i++){const grown=parts[i].clone().expandByScalar(GAP);
  for(let j=i+1;j<parts.length;j++)if(grown.intersectsBox(parts[j]))up[find(i)]=find(j);}
 const size=new Map<number,number>();parts.forEach((_,i)=>size.set(find(i),(size.get(find(i))??0)+1));
 const main=[...size].sort((a,b)=>b[1]-a[1])[0][0];
 return parts.filter((_,i)=>find(i)!==main).map(b=>b.getCenter(new T.Vector3()).toArray().map(x=>x.toFixed(3)).join());
}
describe('M40 third-person gun parts touch the rest of the model',()=>{
 for(const id of ['rifleA','rifleB','operator','sheriff'] as const)it(`${id}: no floating part`,()=>{
  const parts=islands(defenderWeaponGeometry(id));expect(parts.length).toBeGreaterThan(5);expect(loose(parts)).toEqual([]);
 });
});

import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {ARSENAL_IDS} from '../config/arsenal';

// 13.13 audit M73: M39 checked the guns at rest. The slide pistols rack their slide 24 mm back on the draw, and
// the barrel was only a 4 mm crown fixed to the frame: from half travel the crown (Classic, Frenzy), the whole
// suppressor (Ghost) and the compensator (Bandit) hung in the air ahead of the slide, and at full travel the front
// sight post stayed behind while the slide moved under it. The barrel now runs 3 cm back under the slide and the
// sights ride the slide. Same island test as M39, at every point of every gun's action travel.
const GAP=.001,same=(g:T.BufferGeometry)=>g,mat=(m:T.Material)=>m;
type Island={name:string;box:T.Box3};
function islands(mesh:T.Mesh):Island[]{
 const p=mesh.geometry.attributes.position,ix=mesh.geometry.index;
 const w=Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld));
 const up=w.map((_,i)=>i),find=(i:number):number=>up[i]===i?i:(up[i]=find(up[i]));
 const at=new Map<string,number>();
 w.forEach((v,i)=>{const k=v.toArray().map(x=>Math.round(x*1e5)).join();const j=at.get(k);if(j===undefined)at.set(k,i);else up[find(i)]=find(j);});
 const n=ix?ix.count:p.count,vi=(k:number)=>ix?ix.getX(k):k;
 for(let t=0;t<n;t+=3){up[find(vi(t+1))]=find(vi(t));up[find(vi(t+2))]=find(vi(t));}
 const boxes=new Map<number,T.Box3>();w.forEach((v,i)=>{const r=find(i);if(!boxes.has(r))boxes.set(r,new T.Box3());boxes.get(r)!.expandByPoint(v);});
 return [...boxes.values()].map(box=>({name:`${mesh.name||mesh.parent?.name||'?'} @${box.getCenter(new T.Vector3()).toArray().map(x=>x.toFixed(3))}`,box}));
}
/** Islands not joined (within GAP) to the largest group. */
function loose(parts:Island[]){
 const up=parts.map((_,i)=>i),find=(i:number):number=>up[i]===i?i:(up[i]=find(up[i]));
 for(let i=0;i<parts.length;i++){const grown=parts[i].box.clone().expandByScalar(GAP);
  for(let j=i+1;j<parts.length;j++)if(grown.intersectsBox(parts[j].box))up[find(i)]=find(j);}
 const size=new Map<number,number>();parts.forEach((_,i)=>size.set(find(i),(size.get(find(i))??0)+1));
 const main=[...size].sort((a,b)=>b[1]-a[1])[0][0];
 return parts.filter((_,i)=>find(i)!==main).map(p=>p.name);
}
function gunParts(id:string,action:number){
 const v=(['rifleA','rifleB','operator','sheriff'].includes(id)?createWeaponView:createArsenalView)(id as never,same,mat);
 v.animateAction?.(action);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);const parts:Island[]=[];
 v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(...islands(o));});
 return {v,parts};
}
const named=(root:T.Object3D,name:string)=>{let found:T.Object3D|undefined;root.traverse(o=>{if(o.name===name&&!found)found=o;});return found!;};
describe('M73 gun parts stay joined through the action travel',()=>{
 for(const id of ['rifleA','rifleB','operator','sheriff',...ARSENAL_IDS])it(`${id}: no floating part at any travel`,()=>{
  for(const a of [.25,.5,.75,1]){const {parts}=gunParts(id,a);expect(loose(parts),`${id} at ${a}`).toEqual([]);}
 },30000);
 it('slide pistols: the sights ride the slide and the barrel shows only when it is back',()=>{
  for(const id of ['classic','frenzy','ghost','bandit'] as const){
   const rest=gunParts(id,0),back=gunParts(id,1);
   const slide=(v:typeof rest.v)=>new T.Box3().setFromObject(named(v.root,'receiver'));
   const travel=named(back.v.root,'action').position.z;expect(travel,id).toBeCloseTo(.024,6);
   expect(named(back.v.root,'sights').position.z,id).toBeCloseTo(travel,9);expect(named(rest.v.root,'sights').position.z,id).toBe(0);
   expect(slide(back.v).min.z-slide(rest.v).min.z,id).toBeCloseTo(travel,6);
  }
 });
});

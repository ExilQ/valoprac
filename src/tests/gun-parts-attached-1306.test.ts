import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createKnifeView} from '../engine/rendering/KnifeView';
import {KNIFE_DESIGNS} from '../engine/rendering/KnifeDesigns';
import {ARSENAL_IDS} from '../config/arsenal';
import {KNIFE_SKIN_IDS} from '../config/weapons';

// 13.09 model audit (M39): every part of a first-person gun or knife touches the rest of it. Each mesh is split
// into its triangle islands (batched meshes hold many parts); islands whose boxes come within 1 mm are joined,
// and a model must end as one group. Before M39 the Operator's objective bell stood 10 mm off the scope tube
// and its mounts 2.5 mm over the receiver, the Sheriff's rear sight ears floated over the frame, rifleB's
// magazine release stood 1.5 mm off the receiver, and on the arsenal long guns the selector stood 2 mm off the
// lower receiver and the front sight ears hung 1.4 mm beside their base; the karambit and kunai handles began
// about 3 mm behind their blades.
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
function gunParts(id:string){
 const v=(['rifleA','rifleB','operator','sheriff'].includes(id)?createWeaponView:createArsenalView)(id as never,same,mat);
 v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);const parts:Island[]=[];
 // The gloves are skinned; everything else in the view is the gun.
 v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(...islands(o));});
 return parts;
}
describe('M39 first-person gun and knife parts touch the rest of the model',()=>{
 for(const id of ['rifleA','rifleB','operator','sheriff',...ARSENAL_IDS])it(`${id}: no floating part`,()=>{
  const parts=gunParts(id);expect(parts.length).toBeGreaterThan(20);expect(loose(parts)).toEqual([]);
 });
 it('every knife skin is one piece',()=>{
  const k=createKnifeView(same,mat);
  for(const skin of KNIFE_SKIN_IDS){k.setSkin(skin);k.root.updateMatrixWorld(true);const parts:Island[]=[];
   k.root.traverseVisible(o=>{let p:T.Object3D|null=o,inSkin=false;while(p){if(p.name===`knife skin ${skin}`)inSkin=true;p=p.parent;}
    if(inSkin&&o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(...islands(o));});
   // Some fantasy and science-fiction pieces hover by design (shards, a halo): each design states how many.
   expect(parts.length,skin).toBeGreaterThan(5);expect(loose(parts).length,skin).toBe(KNIFE_DESIGNS[skin].floating??0);}
 });
});

import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import type {GunId} from '../engine/types';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.13 (M60): the palm's curve slows into the knuckle line, so its last sideways turn fell between two rings
// 6 mm apart and the 84 mm wide ring's inner edge stepped behind the ring before it. 10-40 mm2 of the palm was
// inside out on 14 support palms and the Odin's firing palm (M55 had left 0-40 mm2). Palm rings now face a
// weighted mean of their neighbours' tangents, which spreads the turn over five rings.
type Tube={start:number;end:number};
function tubes(g:T.BufferGeometry):Tube[]{
 const n=g.getAttribute('position').count,p=Array.from({length:n},(_,i)=>i);
 const root=(x:number):number=>p[x]===x?x:(p[x]=root(p[x]));
 const ix=g.index!;
 for(let k=0;k<ix.count;k+=3){const a=root(ix.getX(k));p[root(ix.getX(k+1))]=a;p[root(ix.getX(k+2))]=a;}
 const m=new Map<number,Tube>();
 for(let i=0;i<n;i++){const q=root(i),t=m.get(q);if(t)t.end=i;else m.set(q,{start:i,end:i});}
 return [...m.values()].sort((a,b)=>a.start-b.start);
}
/** Area (mm2) of palm-loft faces with a vertex normal facing against the face (the loft order is sleeve, cuff, palm). */
function foldedPalm(id:GunId){
 const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m);
 v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 const out:Record<string,number>={};
 v.root.traverse(o=>{
  if(!(o instanceof T.SkinnedMesh))return;
  const g=o.geometry,t=tubes(g)[2],P=g.getAttribute('position'),N=g.getAttribute('normal'),ix=g.index!;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),f=new T.Vector3(),e=new T.Vector3(),w=new T.Vector3();
  let folded=0;
  for(let k=0;k<ix.count;k+=3){
   const ids=[0,1,2].map(j=>ix.getX(k+j));if(ids[0]<t.start||ids[0]>t.end)continue;
   a.fromBufferAttribute(P,ids[0]);b.fromBufferAttribute(P,ids[1]);c.fromBufferAttribute(P,ids[2]);
   f.crossVectors(e.subVectors(b,a),w.subVectors(c,a));const s=f.length()/2;if(s<1e-12)continue;f.normalize();
   if(ids.some(id=>w.fromBufferAttribute(N,id).dot(f)< -.05))folded+=s*1e6;
  }
  out[o.name.startsWith('support')?'support':'firing']=folded;
 });
 return out;
}

describe('13.13 palm rings across the turn into the knuckles',()=>{
 for(const id of ALL_GUNS)
  it(`${id}: less than 3 mm2 of either palm is folded inside out`,()=>{
   const folded=foldedPalm(id);
   expect(Object.keys(folded).sort()).toEqual(['firing','support']);
   for(const [hand,area] of Object.entries(folded))expect(area,hand).toBeLessThan(3);
  },60000);
});

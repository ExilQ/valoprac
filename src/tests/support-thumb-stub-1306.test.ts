import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import type {GunId} from '../engine/types';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.13 (M59): on a short fore-end the support thumb's lie-along walk ended before the thumb's
// length, and the joints it did not reach repeated the end point. The tip was a stub (Spectre:
// 3.5 mm ring steps after 10-14 mm ones) that the ring spline curled round, folding 75 mm2 of the
// thumb inside out under the handguard. The joints are now spaced over the length the walk has.
const RADIAL=12;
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
function supportThumb(id:GunId){
 const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m);
 v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 let glove:T.SkinnedMesh|undefined;
 v.root.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.name.startsWith('support'))glove=o;});
 const g=glove!.geometry,t=tubes(g)[8],P=g.getAttribute('position'),N=g.getAttribute('normal'),ix=g.index!;
 // Area (mm2) of thumb faces whose vertex normals point against the face: the tube is inside out there.
 let folded=0;
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),f=new T.Vector3(),e=new T.Vector3(),w=new T.Vector3();
 for(let k=0;k<ix.count;k+=3){
  const ids=[0,1,2].map(j=>ix.getX(k+j));if(ids[0]<t.start||ids[0]>t.end)continue;
  a.fromBufferAttribute(P,ids[0]);b.fromBufferAttribute(P,ids[1]);c.fromBufferAttribute(P,ids[2]);
  f.crossVectors(e.subVectors(b,a),w.subVectors(c,a));const s=f.length()/2;if(s<1e-12)continue;f.normalize();
  if(ids.some(id=>w.fromBufferAttribute(N,id).dot(f)< -.05))folded+=s*1e6;
 }
 const rings=(t.end-t.start+1)/RADIAL;
 const centres=[...Array(rings)].map((_,r)=>{const cc=new T.Vector3();for(let j=0;j<RADIAL;j++)cc.add(a.fromBufferAttribute(P,t.start+r*RADIAL+j));return cc.multiplyScalar(1/RADIAL);});
 const steps=centres.slice(1).map((cc,i)=>cc.distanceTo(centres[i])*1000);
 return {folded,rings,steps};
}

describe('13.13 support thumb has no stub tip',()=>{
 for(const id of ALL_GUNS)
  it(`${id}: less than 5 mm2 of the support thumb is folded inside out`,()=>{
   expect(supportThumb(id).folded).toBeLessThan(5);
  },60000);
 for(const id of ['rifleA','operator','spectre','judge','stinger'] as GunId[])
  it(`${id}: the thumb's tip segments are at least half as long as its middle ones`,()=>{
   const {rings,steps}=supportThumb(id);
   expect(rings).toBe(14);
   expect(Math.min(...steps.slice(6,9))/Math.max(...steps.slice(3,6))).toBeGreaterThan(.5);
  },60000);
});

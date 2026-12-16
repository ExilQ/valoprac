import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

// Audit M56. The firing palm leaves spheres behind so the cupping hand's fingers stop on it. The firing hand's own
// fingers met them too: each curl started on the palm, 21-28 mm off the grip, then bent 93-110 degrees back down
// onto it, which folded every middle, ring and little finger base inside out (36-67 mm2 each) and left the fingers
// floating off the grip near the knuckles. A palm's spheres now stop only the other hand. Wrapping the grip itself,
// the middle fingertip reached the thumb, so a firing finger now stops short of its own thumb. Two-handed pistols keep
// the old path: the cupping hand covers it and rests on it.
type Tube={start:number;end:number};
/** The glove's lofts in build order (sleeve, cuff, palm, knuckle ridge, index, middle, ring, little, thumb): each is
 * one connected run of vertices. */
function tubes(geometry:T.BufferGeometry):Tube[]{
 const n=geometry.getAttribute('position').count,parent=Array.from({length:n},(_,i)=>i),root=(x:number):number=>parent[x]===x?x:(parent[x]=root(parent[x]));
 const index=geometry.index!;for(let k=0;k<index.count;k+=3){const a=root(index.getX(k));parent[root(index.getX(k+1))]=a;parent[root(index.getX(k+2))]=a;}
 const runs=new Map<number,Tube>();for(let i=0;i<n;i++){const r=root(i),run=runs.get(r);if(run)run.end=i;else runs.set(r,{start:i,end:i});}
 return [...runs.values()].sort((a,b)=>a.start-b.start);
}
/** Area (mm2) of a tube's faces with a vertex normal turned more than 90 degrees from the face. */
function folded(geometry:T.BufferGeometry,tube:Tube){
 const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),index=geometry.index!;
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),face=new T.Vector3(),edge=new T.Vector3(),vertex=new T.Vector3();let area=0;
 for(let k=0;k<index.count;k+=3){const ids=[0,1,2].map(j=>index.getX(k+j));if(ids[0]<tube.start||ids[0]>tube.end)continue;
  a.fromBufferAttribute(position,ids[0]);b.fromBufferAttribute(position,ids[1]);c.fromBufferAttribute(position,ids[2]);
  face.crossVectors(edge.subVectors(b,a),vertex.subVectors(c,a));const size=face.length()/2;if(size<1e-12)continue;face.normalize();
  if(ids.some(id=>vertex.fromBufferAttribute(normal,id).dot(face)< -.05))area+=size;}
 return area*1e6;
}
function firingHand(id:(typeof ALL_GUNS)[number]){
 const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id,x=>x,m=>m);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 let glove:T.SkinnedMesh|undefined;const parts:T.Mesh[]=[];
 v.root.traverseVisible(o=>{if(o instanceof T.SkinnedMesh){if(o.name.startsWith('dominant'))glove=o;}else if(o instanceof T.Mesh)parts.push(o);});
 return {glove:glove!,parts};
}
const FINGER_RING=12,FINGERTIP_RINGS=4,PISTOLS:string[]=['sheriff','classic','shorty','frenzy','ghost','bandit'];

describe('M56: the firing fingers start on the grip',()=>{
 for(const id of ALL_GUNS.filter(g=>!PISTOLS.includes(g)))it(`${id}: middle, ring and little finger bases do not fold, and every ring stays near the gun`,()=>{
  const {glove,parts}=firingHand(id),geometry=glove.geometry,list=tubes(geometry);expect(list.length).toBe(9);
  const triangles:T.Triangle[]=[];
  for(const m of parts){const p=m.geometry.getAttribute('position'),ix=m.geometry.index,n=ix?ix.count:p.count;
   const at=(k:number)=>new T.Vector3().fromBufferAttribute(p as T.BufferAttribute,ix?ix.getX(k):k).applyMatrix4(m.matrixWorld);
   for(let i=0;i<n;i+=3)triangles.push(new T.Triangle(at(i),at(i+1),at(i+2)));}
  const near=new T.Vector3(),vertex=new T.Vector3();
  for(const f of [1,2,3]){const tube=list[4+f];
   // 36-67 mm2 on every gun before (rings 2-3, the bend back down from the palm).
   expect(folded(geometry,tube),`${id} finger ${f} folded`).toBeLessThan(5);
   // The finger's rings from its first curl mark to the tip pad: the side toward the gun within 9 mm of it
   // (22-28 mm at the first mark before; at most 8.9 mm after, rifleA's flat grip corner).
   const rings=(tube.end-tube.start+1)/FINGER_RING;
   for(let r=3;r<rings-FINGERTIP_RINGS;r++){let gap=Infinity;
    for(let j=0;j<FINGER_RING;j++){glove.getVertexPosition(tube.start+r*FINGER_RING+j,vertex).applyMatrix4(glove.matrixWorld);
     for(const t of triangles){t.closestPointToPoint(vertex,near);gap=Math.min(gap,near.distanceTo(vertex));}}
    expect(gap,`${id} finger ${f} ring ${r}`).toBeLessThan(.0095);}
  }
  // The thumb (curled from the grip) does not fold where it rode over the palm either (operator 169, marshal 142 mm2).
  expect(folded(geometry,list[8]),`${id} thumb folded`).toBeLessThan(5);
 },120000);
});

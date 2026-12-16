import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

// Audit M57. The trigger finger turns 70-84 degrees from its middle segment into the pad that lies across the blade.
// The tube was drawn through that corner: its rings 3.4 mm apart turned up to 52 degrees each, and the 8-9 mm thick
// tube folded inside out on the inner side of the turn on every gun (37-95 mm2, a dark crease under the finger in
// close views). The corner is now rounded with an arc of up to 12 mm radius (tighter where the gun is near), and the
// pad joint stays at the corner, so the trigger press and the pad's contact on the blade are unchanged.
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
const FINGER_RING=12;

describe('M57: the trigger finger turns into its pad without folding',()=>{
 for(const id of ALL_GUNS)it(`${id}: the index tube does not fold and turns gradually`,()=>{
  const {glove}=firingHand(id),geometry=glove.geometry,list=tubes(geometry);expect(list.length).toBe(9);
  const index=list[4];
  // 37-95 mm2 before; at most 3 mm2 after (the short pistol pads).
  expect(folded(geometry,index),`${id} index folded`).toBeLessThan(5);
  const rings=(index.end-index.start+1)/FINGER_RING,centres:T.Vector3[]=[],v=new T.Vector3();
  for(let r=0;r<rings;r++){const c=new T.Vector3();
   for(let j=0;j<FINGER_RING;j++)c.add(glove.getVertexPosition(index.start+r*FINGER_RING+j,v).applyMatrix4(glove.matrixWorld));
   centres.push(c.multiplyScalar(1/FINGER_RING));}
  // The largest turn between neighbouring rings: 37-52 degrees before, at most 20 after.
  let worst=0;for(let r=1;r<rings-1;r++)worst=Math.max(worst,centres[r].clone().sub(centres[r-1]).angleTo(centres[r+1].clone().sub(centres[r])));
  expect(worst*180/Math.PI,`${id} sharpest ring turn`).toBeLessThan(24);
 },120000);
});

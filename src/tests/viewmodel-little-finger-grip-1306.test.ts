import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {ARSENAL_IDS,type ArsenalId} from '../config/arsenal';
import type {WeaponId} from '../engine/types';

// 13.06 audit M43: the firing hand is the same size on every gun, so its little finger sits about 3 cm down the
// grip. On the Classic, Shorty and Ghost the grip ended above it (the gun's lowest point was 5-11 mm above the
// finger's centre line), and the finger curled round empty air under the baseplate. Each firing finger's outer
// segment now has part of its surface on the gun, as on every other gun.
const GUNS=['rifleA','rifleB','sheriff','operator',...ARSENAL_IDS] as string[];
/** Share of the outer segment's surface within 4 mm of the gun, for the middle, ring and little finger. */
function contact(id:string){
 const arsenal=(ARSENAL_IDS as readonly string[]).includes(id);
 const v=arsenal?createArsenalView(id as ArsenalId,g=>g,m=>m):createWeaponView(id as WeaponId,g=>g,m=>m);v.root.updateMatrixWorld(true);
 const rigs:T.SkinnedMesh[]=[],parts:T.Mesh[]=[];
 v.root.traverseVisible(o=>{if(o instanceof T.SkinnedMesh)rigs.push(o);else if(o instanceof T.Mesh)parts.push(o);});
 const rig=rigs.find(r=>r.name.startsWith('dominant'))!;rig.skeleton.update();
 const pos=rig.geometry.attributes.position as T.BufferAttribute,si=rig.geometry.attributes.skinIndex as T.BufferAttribute,sw=rig.geometry.attributes.skinWeight as T.BufferAttribute;
 const shares:number[]=[],gaps:number[]=[];
 for(const f of [1,2,3]){const joint=4+f*2,verts:T.Vector3[]=[];
  for(let i=0;i<pos.count;i++){let w=0;for(let k=0;k<4;k++)if(si.getComponent(i,k)===joint)w+=sw.getComponent(i,k);
   if(w>=.5){const p=new T.Vector3();rig.getVertexPosition(i,p);verts.push(p.applyMatrix4(rig.matrixWorld));}}
  const sphere=new T.Sphere().setFromPoints(verts);sphere.radius+=.01;
  const tris:T.Triangle[]=[],box=new T.Box3();
  for(const m of parts){const p=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:p.count;
   for(let i=0;i<n;i+=3){const t=new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld)) as [T.Vector3,T.Vector3,T.Vector3]);
    if(box.setFromPoints([t.a,t.b,t.c]).intersectsSphere(sphere))tris.push(t);}}
  const cp=new T.Vector3();
  let gap=Infinity;for(const p of verts)for(const t of tris){t.closestPointToPoint(p,cp);gap=Math.min(gap,cp.distanceTo(p));}gaps.push(gap);
  shares.push(verts.filter(p=>tris.some(t=>{t.closestPointToPoint(p,cp);return cp.distanceTo(p)<.004;})).length/verts.length);}
 for(const r of rigs)r.skeleton.dispose();
 return {shares,gaps};
}
describe('13.06 audit M43: firing fingers on the grip',()=>{
 for(const id of GUNS)it(`${id}: middle, ring and little finger each rest on the gun`,()=>{
  const {shares:[middle,ring,little],gaps}=contact(id);
  // Measured 10-18 % on every gun after the fix; the little finger under the old short grips had 1 %. M56: the fingers
  // now wrap the grip itself and their outer segments reach round its far corner (5.6-15 %, nearest 0-2.3 mm).
  expect(middle,`${id} middle`).toBeGreaterThan(.05);expect(ring,`${id} ring`).toBeGreaterThan(.05);expect(little,`${id} little`).toBeGreaterThan(.05);
  for(const [f,gap] of gaps.entries())expect(gap,`${id} finger ${f+1} gap`).toBeLessThan(.0025);
 },30000);
});

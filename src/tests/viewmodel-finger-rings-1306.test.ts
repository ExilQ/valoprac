import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import type {ArsenalId} from '../config/arsenal';

// 13.06: support fingers on rifle fore-ends had handguard ribs, vents and rails
// showing through them as diamond-shaped holes (2–4 % of finger vertices, up to
// 4.3 mm deep): the tube ran straight between joints, and the clearance was kept
// along the ray rather than the surface's normal.
const GUNS:(ArsenalId|'rifleA'|'operator')[]=['rifleA','operator','spectre','bulldog','guardian','marshal','judge','odin'];
const FINGER_BONES=[5,10];
const directions=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());

describe('13.06 support fingers clear of the fore-end details',()=>{
 for(const id of GUNS)it(id,()=>{
  const v=id==='rifleA'||id==='operator'?createWeaponView(id,g=>g,m=>m):createArsenalView(id,g=>g,m=>m);
  v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
  const parts:T.Mesh[]=[];v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(o);});
  for(const m of parts)for(const material of ([] as T.Material[]).concat(m.material))material.side=T.DoubleSide;
  let hand:T.SkinnedMesh|undefined;v.root.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.name.startsWith('support'))hand=o;});
  const triangles=new Map<T.Mesh,T.Triangle[]>();
  const of=(m:T.Mesh)=>{let list=triangles.get(m);if(list)return list;list=[];const p=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:p.count;
   for(let i=0;i<n;i+=3)list.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld)) as [T.Vector3,T.Vector3,T.Vector3]));
   triangles.set(m,list);return list;};
  const g=hand!.geometry,p=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;
  const ray=new T.Raycaster(),w=new T.Vector3(),closest=new T.Vector3();let fingers=0,inside=0,deepest=0;
  for(let i=0;i<p.count;i++){
   const bone=sw.getX(i)>=.5?si.getX(i):si.getY(i);if(bone<FINGER_BONES[0]||bone>FINGER_BONES[1])continue;fingers++;
   hand!.getVertexPosition(i,w).applyMatrix4(hand!.matrixWorld);
   for(const m of parts){let odd=0;for(const d of directions){ray.set(w,d);if(ray.intersectObject(m,false).length%2===1)odd++;}if(odd<2)continue;
    let depth=Infinity;for(const t of of(m)){t.closestPointToPoint(w,closest);depth=Math.min(depth,closest.distanceTo(w));}
    if(depth>.0003){inside++;deepest=Math.max(deepest,depth);}break;}
  }
  expect(fingers).toBeGreaterThan(500);
  expect(inside/fingers,`${id} support finger share inside a part`).toBeLessThan(.01);
  expect(deepest,`${id} deepest support finger vertex`).toBeLessThan(.0025);
 });
});

import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import type {ArsenalId} from '../config/arsenal';

// 13.06: behind a rifle grip the firing thumb was pushed back and up into
// solid stocks (up to 18 mm deep on Bulldog, Warden, Outlaw, Ares and Odin,
// 24 mm on the legacy rifle).
const SOLID_STOCKS:(ArsenalId|'rifleA')[]=['rifleA','bucky','bulldog','warden','outlaw','ares','odin'];
const THUMB_BONE=11;
const directions=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());

describe('13.06 firing thumb clear of the stock',()=>{
 for(const id of SOLID_STOCKS)it(id,()=>{
  const v=id==='rifleA'?createWeaponView(id,g=>g,m=>m):createArsenalView(id,g=>g,m=>m);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
  const stocks:T.Mesh[]=[];v.root.traverse(o=>{if(o.name==='stock'&&(o as T.Mesh).isMesh)stocks.push(o as T.Mesh);});
  expect(stocks.length).toBeGreaterThan(0);
  for(const m of stocks)for(const material of ([] as T.Material[]).concat(m.material))material.side=T.DoubleSide;
  let hand:T.SkinnedMesh|undefined;
  v.root.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.name.startsWith('dominant'))hand=o;});
  const g=hand!.geometry,p=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;
  const ray=new T.Raycaster(),w=new T.Vector3();let thumb=0,inside=0;
  for(let i=0;i<p.count;i++){
   if((sw.getX(i)>=.5?si.getX(i):si.getY(i))<THUMB_BONE)continue;thumb++;
   hand!.getVertexPosition(i,w).applyMatrix4(hand!.matrixWorld);
   for(const m of stocks){let odd=0;for(const d of directions){ray.set(w,d);if(ray.intersectObject(m,false).length%2===1)odd++;}if(odd>=2){inside++;break;}}
  }
  expect(thumb).toBeGreaterThan(100);
  expect(inside/thumb,`${id} thumb share inside the stock`).toBeLessThan(.01);
 });
});

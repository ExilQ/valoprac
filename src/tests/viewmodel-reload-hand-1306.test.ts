import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {magazineRest} from '../engine/rendering/viewmodel';
import {reloadFrame} from '../engine/rendering/reloadMotion';
import {ALL_WEAPONS} from '../config/weapons';

// 13.06: during a reload the support hand used to slide back along the gun with
// its fingers still curled round the fore-end, so 13-24 % of the glove sank up to
// 32 mm into rifle receivers, and on sidearms the same slide ran it into the grip.
// 13.11: checked on the game's reload frames (reloadMotion.ts). The magazine is left
// out: the hand now carries the fresh one up into the well.
const view=(id:string)=>(id==='rifleA'?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);
const dirs=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());

function supportInside(id:string,p:number){
 const v=view(id);v.root.updateMatrixWorld(true);
 const parts:T.Mesh[]=[];
 const magazine=new Set<T.Object3D>();v.magazine.traverse(o=>magazine.add(o));
 v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh)&&!magazine.has(o))parts.push(o);});
 for(const m of parts)for(const mm of ([] as T.Material[]).concat(m.material))mm.side=T.DoubleSide;
 const d=ALL_WEAPONS[id as 'rifleA'].reloadTime,f=reloadFrame(id as 'rifleA',p*d,d);
 v.magazine.position.y=magazineRest(v.magazine)-f.magazine;
 v.animate!(0,0,f.support,0,0);v.root.updateMatrixWorld(true);
 const ray=new T.Raycaster(),w=new T.Vector3();let n=0,inside=0;
 v.root.traverse(o=>{
  if(!(o instanceof T.SkinnedMesh)||!o.name.startsWith('support'))return;
  const count=o.geometry.attributes.position.count;
  for(let i=0;i<count;i+=4){n++;o.getVertexPosition(i,w).applyMatrix4(o.matrixWorld);
   const hit=parts.some(m=>dirs.filter(d=>{ray.set(w,d);return ray.intersectObject(m,false).length%2===1;}).length>=2);
   if(hit)inside++;}
 });
 return {n,share:inside/n};
}

describe('13.06 reload support hand',()=>{
 for(const id of ['rifleA','bulldog','marshal','frenzy','bandit'])
  it(`${id}: support glove stays out of the gun through the reload`,()=>{
   for(const p of [.06,.12,.2,.5,.6,.66,.75,.85]){const r=supportInside(id,p);
    expect(r.n).toBeGreaterThan(100);
    expect(r.share,`${id} reload at ${p}`).toBeLessThan(.02);}
  },60000);
});

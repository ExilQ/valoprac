import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {magazineRest,RELOAD_MAGAZINE_DROP} from '../engine/rendering/viewmodel';

// 13.06: during a reload the support hand used to slide back along the gun with
// its fingers still curled round the fore-end, so 13-24 % of the glove sank up to
// 32 mm into rifle receivers, and on sidearms the same slide ran it into the grip.
const view=(id:string)=>(id==='rifleA'?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);
const dirs=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());

function supportInside(id:string,pose:number){
 const v=view(id);v.root.updateMatrixWorld(true);
 const parts:T.Mesh[]=[];
 v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(o);});
 for(const m of parts)for(const mm of ([] as T.Material[]).concat(m.material))mm.side=T.DoubleSide;
 v.magazine.position.y=magazineRest(v.magazine)-pose*RELOAD_MAGAZINE_DROP;
 v.animate!(0,0,pose,0,0);v.root.updateMatrixWorld(true);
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
   for(const pose of [.5,1]){const r=supportInside(id,pose);
    expect(r.n).toBeGreaterThan(100);
    expect(r.share,`${id} reload ${pose}`).toBeLessThan(.02);}
  },60000);
});

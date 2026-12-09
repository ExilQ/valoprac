import {it} from 'vitest';
import * as T from 'three';
import {writeFileSync} from 'node:fs';
import {createArsenalView as A} from '../../engine/rendering/ArsenalView';
import {createWeaponView as W} from '../../engine/rendering/WeaponView';
import {magazineRest,RELOAD_MAGAZINE_DROP} from '../../engine/rendering/viewmodel';
const createArsenalView=(id:never,g:any,m:any)=>(['rifleA','rifleB','operator','sheriff'].includes(id)?W:A)(id,g,m);
it('p',()=>{const out:string[]=[];if(process.env.RY)(globalThis as any).RY=+process.env.RY;if(process.env.RO)(globalThis as any).RO=+process.env.RO;for(const k of ['PX','PZ'])if(process.env[k])(globalThis as any)[k]=+process.env[k]!;
 for(const id of (process.env.IDS??'bucky,marshal').split(',') as never[]){const v=createArsenalView(id,g=>g,m=>m);v.root.updateMatrixWorld(true);
  const parts:T.Mesh[]=[];v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(o);});
  for(const m of parts)for(const mm of ([] as T.Material[]).concat(m.material))mm.side=T.DoubleSide;
  const ray=new T.Raycaster(),dirs=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
  const tri=(m:T.Mesh)=>{const p=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:p.count,o:T.Triangle[]=[];for(let i=0;i<n;i+=3)o.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld)) as [T.Vector3,T.Vector3,T.Vector3]));return o;};
  for(const ph of (process.env.PH??'0,.1,.2,.35,.5,.75,1').split(',').map(Number)){const rest=magazineRest(v.magazine);v.magazine.position.y=rest-ph*RELOAD_MAGAZINE_DROP;v.animate(0,0,ph,0,0);v.root.updateMatrixWorld(true);
   const tris=new Map(parts.map(m=>[m,tri(m)]));const c=new T.Vector3();
   const row:string[]=[`${id} ph ${ph}`];
   v.root.traverse(o=>{if(!(o instanceof T.SkinnedMesh))return;const g=o.geometry,p=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;let n=0,ins=0,depth=0,where=new Map<string,number>();
    for(let i=0;i<p.count;i+=1){const b=sw.getX(i)>=.5?si.getX(i):si.getY(i);if(i%2)continue;n++;const w=o.getVertexPosition(i,new T.Vector3()).applyMatrix4(o.matrixWorld);
     for(const m of parts){let odd=0;for(const d of dirs){ray.set(w,d);if(ray.intersectObject(m,false).length%2===1)odd++;}if(odd<2)continue;let best=1e9;for(const t of tris.get(m)!){t.closestPointToPoint(w,c);best=Math.min(best,c.distanceTo(w));}
      if(best>Number(process.env.TH??.0003)){ins++;depth=Math.max(depth,best);const k=(m.name||m.parent?.name||'?')+'/b'+b;where.set(k,(where.get(k)??0)+1);}break;}}
    row.push(`${o.name.startsWith('support')?'S':'D'} ${(ins/n*100).toFixed(1)}% ${(depth*1000).toFixed(1)}mm ${[...where].sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,c])=>k+'x'+c).join(',')}`);});
   out.push(row.join(' | '));}}
 writeFileSync(process.env.OUT!,out.join('\n'));},600000);

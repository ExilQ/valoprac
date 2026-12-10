import {it} from 'vitest';
import * as T from 'three';
import {writeFileSync} from 'node:fs';
import {createArsenalView as A} from '../../engine/rendering/ArsenalView';
import {createWeaponView as W} from '../../engine/rendering/WeaponView';
const make=(id:string)=>(['rifleA','rifleB','operator','sheriff'].includes(id)?W:A)(id as never,(g:T.BufferGeometry)=>g,(m:T.Material)=>m);
const dirs=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
it('p',()=>{const out:string[]=[];
 for(const id of (process.env.IDS??'rifleA').split(',')){const v=make(id);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
  const gloves:Record<string,T.Mesh>={};
  v.root.traverse(o=>{if(!(o instanceof T.SkinnedMesh))return;const p=o.geometry.attributes.position,a=new Float32Array(p.count*3),w=new T.Vector3();
   for(let i=0;i<p.count;i++){o.getVertexPosition(i,w).applyMatrix4(o.matrixWorld);a.set([w.x,w.y,w.z],i*3);}
   const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(a,3));g.setIndex(o.geometry.index);g.computeBoundingBox();
   gloves[o.name.startsWith('support')?'S':'D']=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));});
  const parts:T.Mesh[]=[];v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(o);});
  const ray=new T.Raycaster(),p=new T.Vector3(),c=new T.Vector3();
  for(const [hand,glove] of Object.entries(gloves)){const box=glove.geometry.boundingBox!.clone().expandByScalar(.005);
   const gp=glove.geometry.attributes.position,gi=glove.geometry.index!,tris:T.Triangle[]=[];
   for(let i=0;i<gi.count;i+=3)tris.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(gp,gi.getX(i+k))) as [T.Vector3,T.Vector3,T.Vector3]));
   const by=new Map<string,[number,number,number]>();let total=0,inside=0;
   for(const m of parts){const pos=m.geometry.attributes.position,ix=m.geometry.index,n=ix?ix.count:pos.count;
    const vert=(k:number)=>new T.Vector3().fromBufferAttribute(pos,ix?ix.getX(k):k).applyMatrix4(m.matrixWorld);
    for(let t=0;t<n;t+=3){const a=vert(t),b=vert(t+1),cc=vert(t+2);
     for(const [wa,wb,wc] of [[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3],[.7,.15,.15],[.15,.7,.15],[.15,.15,.7]]){
      p.set(0,0,0).addScaledVector(a,wa).addScaledVector(b,wb).addScaledVector(cc,wc);if(!box.containsPoint(p))continue;total++;
      let odd=0;for(const d of dirs){ray.set(p,d);if(ray.intersectObject(glove,false).length%2===1)odd++;}if(odd<2)continue;
      let best=1e9;for(const tr of tris){tr.closestPointToPoint(p,c);best=Math.min(best,c.distanceTo(p));}
      if(best<Number(process.env.TH??.001))continue;inside++;if(process.env.PTS&&best>.004)out.push(`  pt ${hand} ${m.name} ${p.toArray().map(x=>x.toFixed(3)).join(',')} ${(best*1000).toFixed(1)}`);const k=m.name||m.parent?.name||'?';const e=by.get(k)??[0,0,0];e[0]++;e[1]=Math.max(e[1],best);by.set(k,e);}}}
   out.push(`${id} ${hand} gun-in-glove ${inside}/${total} ${[...by].sort((x,y)=>y[1][0]-x[1][0]).slice(0,5).map(([k,e])=>`${k}x${e[0]}@${(e[1]*1000).toFixed(1)}mm`).join(', ')}`);}}
 writeFileSync(process.env.OUT!,out.join('\n'));},900000);

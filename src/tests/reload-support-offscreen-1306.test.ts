import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {poseViewmodel,viewmodelVerticalFov,magazineRest,RELOAD_MAGAZINE_DROP} from '../engine/rendering/viewmodel';

/**
 * 13.09 audit M38 (guard, no defect in play): on the Stinger and the Spectre the support hand rests just ahead
 * of the magazine, and early in the reload (pose 0.02-0.3) the dropping magazine runs up to 13 mm into the
 * glove's wrist (every other gun stays under 1 mm). Projected through the viewmodel camera, the magazine and
 * every glove vertex inside it stay below the bottom of the frame (NDC under -1.18 at 4:3, -1.57 at 16:9), so
 * nothing of it is seen. This keeps it there.
 */
const DIRS=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
function highest(id:'stinger'|'spectre',aspect:number){
 const v=createArsenalView(id,g=>g,m=>m),camera=new T.PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4),holder=new T.Group();
 holder.add(v.root);camera.add(holder);
 const mags:T.Mesh[]=[];v.magazine.traverse(o=>{if(o instanceof T.Mesh){mags.push(o);for(const m of ([] as T.Material[]).concat(o.material))m.side=T.DoubleSide;}});
 const ray=new T.Raycaster(),w=new T.Vector3(),rest=magazineRest(v.magazine);let inside=0,glove=-Infinity,magazine=-Infinity;
 for(const r of [.02,.05,.1,.15,.2,.3]){
  poseViewmodel(id,0,0,1,r,0,0,0,0,holder);v.magazine.position.y=rest-r*RELOAD_MAGAZINE_DROP;v.animate!(0,0,r,0,0);camera.updateMatrixWorld(true);
  for(const m of mags){const p=m.geometry.attributes.position;for(let i=0;i<p.count;i++)magazine=Math.max(magazine,w.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).project(camera).y);}
  v.root.traverse(o=>{if(!(o instanceof T.SkinnedMesh)||!o.name.startsWith('support'))return;const p=o.geometry.attributes.position;
   for(let i=0;i<p.count;i+=2){const q=o.getVertexPosition(i,new T.Vector3()).applyMatrix4(o.matrixWorld);
    const hit=mags.some(m=>DIRS.filter(d=>{ray.set(q,d);return ray.intersectObject(m,false).length%2===1;}).length>=2);
    if(hit){inside++;glove=Math.max(glove,q.project(camera).y);}}});
 }
 return {inside,glove,magazine};
}
describe('13.09 reload contact on the Stinger and Spectre stays off screen (M38)',()=>{
 for(const id of ['stinger','spectre'] as const)it(id,()=>{
  for(const aspect of [4/3,16/9]){const r=highest(id,aspect);
   // The contact is real (the probe sees it) and the frame's bottom edge is NDC -1.
   expect(r.inside,`${id} @${aspect.toFixed(2)}`).toBeGreaterThan(0);
   expect(r.glove,`${id} @${aspect.toFixed(2)} glove`).toBeLessThan(-1.1);
   expect(r.magazine,`${id} @${aspect.toFixed(2)} magazine`).toBeLessThan(-1.1);}
 },120000);
});

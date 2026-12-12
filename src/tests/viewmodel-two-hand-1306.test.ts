import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import type {ArsenalId} from '../config/arsenal';

/**
 * 13.06 two-handed pistol hold. The support hand cups the firing hand, so its
 * fingers must close on the firing fingers and its palm must rest on them,
 * not pass through them. Before 13.06 the ray test against the firing
 * fingers had its sign flipped (it never hit), the support palm sat at a fixed
 * distance from the grip and the firing palm stopped nothing: 30–45 % of the
 * support glove's finger vertices lay inside the firing glove, up to 20 mm deep.
 */
const PISTOLS=['sheriff','classic','frenzy','bandit'] as const;

function baked(rig:T.SkinnedMesh){
 const g=rig.geometry,p=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;
 const positions:number[]=[],bone:number[]=[];
 for(let i=0;i<p.count;i++){positions.push(...rig.getVertexPosition(i,new T.Vector3()).applyMatrix4(rig.matrixWorld).toArray());bone.push(sw.getX(i)>=.5?si.getX(i):si.getY(i));}
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setIndex(g.index);
 const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));mesh.updateMatrixWorld(true);
 const index=g.index!,triangles:T.Triangle[]=[],at=(k:number)=>new T.Vector3().fromBufferAttribute(geometry.attributes.position as T.BufferAttribute,index.getX(k));
 for(let k=0;k<index.count;k+=3)triangles.push(new T.Triangle(at(k),at(k+1),at(k+2)));
 return {mesh,bone,position:geometry.attributes.position as T.BufferAttribute,triangles};
}

/** Share of `a`'s hand vertices (palm and fingers) inside `b`, and the deepest one. */
function overlap(a:ReturnType<typeof baked>,b:ReturnType<typeof baked>){
 const ray=new T.Raycaster(),closest=new T.Vector3(),w=new T.Vector3();
 const directions=[new T.Vector3(.3,.9,.31),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
 let hand=0,inside=0,depth=0;
 for(let i=0;i<a.position.count;i++){if(a.bone[i]<2)continue;hand++;w.fromBufferAttribute(a.position,i);
  // Crossings are counted along three rays; a majority of odd counts is inside (the
  // glove is a union of closed tubes, so one ray can cross two overlapping tubes).
  let odd=0;for(const d of directions){ray.set(w,d);if(ray.intersectObject(b.mesh,false).length%2===1)odd++;}
  if(odd<2)continue;inside++;
  let best=Infinity;for(const t of b.triangles){t.closestPointToPoint(w,closest);best=Math.min(best,closest.distanceTo(w));}depth=Math.max(depth,best);}
 return {share:inside/hand,depth};
}

describe('13.06 two-handed pistol hold',()=>{
 for(const id of PISTOLS)it(`${id}: the support hand cups the firing hand without passing through it`,()=>{
  const v=id==='sheriff'?createWeaponView(id,g=>g,m=>m):createArsenalView(id as ArsenalId,g=>g,m=>m);v.root.updateMatrixWorld(true);
  const rigs:T.SkinnedMesh[]=[];v.root.traverse(o=>{if(o instanceof T.SkinnedMesh)rigs.push(o);});
  const firing=baked(rigs.find(r=>r.name.startsWith('dominant'))!),support=baked(rigs.find(r=>r.name.startsWith('support'))!);
  for(const [a,b,label] of [[support,firing,'support in firing'],[firing,support,'firing in support']] as const){
   const {share,depth}=overlap(a,b);
   expect(share,`${id} ${label} share`).toBeLessThan(.06);
   expect(depth,`${id} ${label} depth`).toBeLessThan(.006);
  }
  // Cupping, not floating: every support finger comes within 5 mm of the firing glove.
  const closest=new T.Vector3(),w=new T.Vector3();
  for(let f=0;f<4;f++){let gap=Infinity;
   for(let i=0;i<support.position.count;i+=3){if(support.bone[i]!==3+f*2&&support.bone[i]!==4+f*2)continue;w.fromBufferAttribute(support.position,i);
    for(const t of firing.triangles){t.closestPointToPoint(w,closest);gap=Math.min(gap,closest.distanceTo(w));}}
   expect(gap,`${id} support finger ${f}`).toBeLessThan(.005);
  }
  for(const r of rigs)r.skeleton.dispose();
 },60000);
});

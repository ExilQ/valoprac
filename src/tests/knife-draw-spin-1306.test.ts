import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createKnifeView} from '../engine/rendering/KnifeView';
import type {KnifeSkinId} from '../engine/types';

// 13.06: the karambit (spun once round the index finger) and the kunai (flipped end over end)
// turn in the hand during the draw. The hand stayed curled, so the blade and handle passed up
// to 7.7 mm through the fingers, palm and thumb. The fingers now straighten, the knife slides
// along the finger axis away from the palm and the thumb moves clear while it turns.
const knife=createKnifeView(g=>g,m=>m);
const RAYS=[new T.Vector3(.3,.9,.31),new T.Vector3(-.7,.2,.5),new T.Vector3(.1,-.4,-.9)].map(d=>d.normalize());

/** Deepest hand vertex inside the knife at draw fraction `draw` (morphed finger vertices included). */
function deepest(skin:KnifeSkinId,draw:number){
 knife.setSkin(skin);knife.animate(0,0,null,draw);knife.root.updateMatrixWorld(true);
 const hand=knife.root.getObjectByName(`knife hand ${skin}`)!,mount=knife.root.getObjectByName('knife grip mount')!;
 const parts:T.Mesh[]=[];mount.traverse(o=>{if(o instanceof T.Mesh&&o.parent!.visible&&o.parent!.parent!.visible)parts.push(o);});
 for(const m of parts)(m.material as T.Material).side=T.DoubleSide;
 const tris:T.Triangle[]=[];
 for(const m of parts){const p=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:p.count;
  for(let i=0;i<n;i+=3){const v=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld));tris.push(new T.Triangle(v[0],v[1],v[2]));}}
 const ray=new T.Raycaster(),c=new T.Vector3();
 const inside=(w:T.Vector3)=>RAYS.filter(d=>{ray.set(w,d);return parts.reduce((s,m)=>s+ray.intersectObject(m,false).length,0)%2===1;}).length>=2;
 let depth=0;
 hand.traverse(o=>{if(!(o instanceof T.Mesh))return;const p=o.geometry.attributes.position;
  for(let i=0;i<p.count;i++){const w=o.getVertexPosition(i,new T.Vector3()).applyMatrix4(o.matrixWorld);
   if(inside(w))depth=Math.max(depth,tris.reduce((best,t)=>Math.min(best,t.closestPointToPoint(w,c).distanceTo(w)),1));}});
 return depth;
}

describe('13.06 knife draw spin clears the hand',()=>{
 for(const skin of ['karambit','kunai'] as KnifeSkinId[])
  it(`${skin}: no hand vertex 1 mm inside the knife at any point of the draw`,()=>{
   let worst=0,at=0;
   for(let e=.1;e<=.9001;e+=.05){const d=deepest(skin,e);if(d>worst){worst=d;at=e;}}
   expect(worst,`${skin} ${(worst*1000).toFixed(1)} mm at draw ${at.toFixed(2)}`).toBeLessThan(.001);
  },300000);
 it('the hand is closed again once the knife is ready',()=>{
  knife.setSkin('karambit');knife.animate(0,0,null,0);
  const finger=knife.root.getObjectByName('knife hand karambit')!.getObjectByName('knife finger 1') as T.Mesh;
  expect(finger.morphTargetInfluences!.every(w=>w===0)).toBe(true);
 });
});

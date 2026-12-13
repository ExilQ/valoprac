import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createKnifeView} from '../engine/rendering/KnifeView';
import type {KnifeSkinId} from '../engine/types';

// 13.06: the knife hand is fitted to each design's handle. Its torus-ring
// fingers sank 4–5 mm into every round handle, the palm 6–9 mm and the thumbs
// 2–4 mm; the ring-grip index finger floated 10 mm clear of everything.
const SKINS:KnifeSkinId[]=['field','tanto','karambit','kunai','aether','obsidian'];
const knife=createKnifeView(g=>g,m=>m);
const RAYS=[new T.Vector3(.3,.9,.31),new T.Vector3(-.7,.2,.5),new T.Vector3(.1,-.4,-.9)].map(d=>d.normalize());

function measure(skin:KnifeSkinId){
 knife.setSkin(skin);knife.animate(0,0,null);knife.root.updateMatrixWorld(true);
 const hand=knife.root.getObjectByName(`knife hand ${skin}`)!,mount=knife.root.getObjectByName('knife grip mount')!;
 const parts:T.Mesh[]=[];mount.traverse(o=>{if(o instanceof T.Mesh&&o.parent!.visible&&o.parent!.parent!.visible)parts.push(o);});
 for(const m of parts)(m.material as T.Material).side=T.DoubleSide;
 const tris:T.Triangle[]=[];
 for(const m of parts){const p=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:p.count;
  for(let i=0;i<n;i+=3){const v=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld));tris.push(new T.Triangle(v[0],v[1],v[2]));}}
 const ray=new T.Raycaster(),c=new T.Vector3();
 const inside=(w:T.Vector3)=>RAYS.filter(d=>{ray.set(w,d);return parts.reduce((s,m)=>s+ray.intersectObject(m,false).length,0)%2===1;}).length>=2;
 const distance=(w:T.Vector3)=>tris.reduce((best,t)=>Math.min(best,t.closestPointToPoint(w,c).distanceTo(w)),1);
 const result=new Map<string,{depth:number;gap:number}>();
 hand.traverse(o=>{if(!(o instanceof T.Mesh))return;const p=o.geometry.attributes.position as T.BufferAttribute;let depth=0,gap=1;
  for(let i=0;i<p.count;i++){const w=new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld),d=distance(w);
   if(inside(w))depth=Math.max(depth,d);else gap=Math.min(gap,d);}
  result.set(o.name,{depth,gap});});
 return result;
}

describe('13.06 knife hand contact',()=>{
 for(const skin of SKINS)it(`rests on the ${skin} handle without sinking into it`,()=>{
  const parts=measure(skin);
  expect([...parts.keys()].sort()).toEqual(['knife finger 0','knife finger 1','knife finger 2','knife finger 3','knife palm','knife thumb']);
  for(const [name,{depth,gap}] of parts){
   expect(depth,`${skin} ${name} depth`).toBeLessThan(.0005);
   // Fingers touch the grip (they ride on wraps and rings); the index finger through the karambit ring hangs in it.
   if(name.startsWith('knife finger')&&!(skin==='karambit'&&name.endsWith('0')))expect(gap,`${skin} ${name} gap`).toBeLessThan(.0035);
  }
 },30000);
 it('lofts the fingers with a knuckle lift, joint swellings and a rounded tip',()=>{
  knife.setSkin('field');
  const finger=knife.root.getObjectByName('knife hand field')!.getObjectByName('knife finger 1') as T.Mesh,path=finger.userData.path as T.Vector3[];
  const radius=(p:T.Vector3)=>Math.hypot(p.x,p.y);
  // The knuckle stands off the handle; the rest of the curl hugs it.
  expect(radius(path[0])-radius(path[path.length-1])).toBeGreaterThan(.005);
  // Wraps well round the handle (at least 200°) without closing over itself (under 260°).
  const turn=path.slice(1).reduce((s,p,i)=>{const a=Math.atan2(p.y,p.x)-Math.atan2(path[i].y,path[i].x);return s+Math.atan2(Math.sin(a),Math.cos(a));},0);
  expect(-turn).toBeGreaterThan(200*Math.PI/180);expect(-turn).toBeLessThan(260*Math.PI/180);
  // The tube ends in a dome, not a cut: the last ring is far smaller than the finger.
  const p=finger.geometry.attributes.position as T.BufferAttribute,n=finger.userData.segments as number,last=p.count-n,centre=new T.Vector3();
  for(let j=0;j<n;j++)centre.add(new T.Vector3().fromBufferAttribute(p,last+j));centre.multiplyScalar(1/n);
  expect(new T.Vector3().fromBufferAttribute(p,last).distanceTo(centre)).toBeLessThan(.0015);
 });
 it('keeps the sleeve end inside the glove cuff',()=>{
  for(const skin of SKINS){knife.setSkin(skin);knife.animate(0,0,null);knife.root.updateMatrixWorld(true);
   const meshes=knife.root.children.filter((o):o is T.Mesh=>o instanceof T.Mesh&&o.geometry instanceof T.CylinderGeometry);
   const height=(o:T.Mesh)=>(o.geometry as T.CylinderGeometry).parameters.height,[cuff,sleeve]=meshes.sort((a,b)=>height(a)-height(b));
   const cp=(cuff.geometry as T.CylinderGeometry).parameters,sp=(sleeve.geometry as T.CylinderGeometry).parameters;
   const axis=new T.Vector3(0,1,0).applyQuaternion(sleeve.quaternion),sleeveEnd=sleeve.position.clone().addScaledVector(axis,-sleeve.scale.y/2);
   // Cuff radius where the sleeve ends (the cuff's bottom, toward the hand, is narrower).
   const along=sleeveEnd.clone().sub(cuff.position).dot(axis)/cp.height+.5;
   expect(along,skin).toBeGreaterThan(0);expect(along,skin).toBeLessThan(1);
   expect(cp.radiusBottom+(cp.radiusTop-cp.radiusBottom)*along,skin).toBeGreaterThan(sp.radiusBottom);
  }
 });
});

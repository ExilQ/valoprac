import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.06: the firing palm sat at a fixed distance from the grip axis, so the side
// panels and back edge of flat grips came 7-11 mm through the back of the hand.
// Points on the gun's surface (grip parts, not the trigger the index rests on)
// may now be inside the firing glove only at contact depth.
const legacy=['rifleA','rifleB','operator','sheriff'];
const view=(id:string)=>(legacy.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);
const dirs=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
const DEPTH=.004;

function gripInsideFiringGlove(id:string){
 const v=view(id);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 let glove:T.Mesh|undefined;
 v.root.traverse(o=>{
  if(!(o instanceof T.SkinnedMesh)||o.name.startsWith('support'))return;
  const p=o.geometry.attributes.position,a=new Float32Array(p.count*3),w=new T.Vector3();
  for(let i=0;i<p.count;i++){o.getVertexPosition(i,w).applyMatrix4(o.matrixWorld);a.set([w.x,w.y,w.z],i*3);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(a,3));g.setIndex(o.geometry.index);g.computeBoundingBox();
  glove=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));
 });
 const box=glove!.geometry.boundingBox!,gp=glove!.geometry.attributes.position,gi=glove!.geometry.index!,tris:T.Triangle[]=[];
 for(let i=0;i<gi.count;i+=3)tris.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(gp,gi.getX(i+k))) as [T.Vector3,T.Vector3,T.Vector3]));
 const ray=new T.Raycaster(),p=new T.Vector3(),c=new T.Vector3();let deep=0,worst=0;
 v.root.traverseVisible(o=>{
  if(!(o instanceof T.Mesh)||o instanceof T.SkinnedMesh||/trigger/i.test(o.name))return;
  const pos=o.geometry.attributes.position,ix=o.geometry.index,n=ix?ix.count:pos.count;
  const at=(k:number)=>new T.Vector3().fromBufferAttribute(pos,ix?ix.getX(k):k).applyMatrix4(o.matrixWorld);
  for(let t=0;t<n;t+=3){const a=at(t),b=at(t+1),d=at(t+2);
   for(const [wa,wb,wd] of [[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]]){
    p.set(0,0,0).addScaledVector(a,wa).addScaledVector(b,wb).addScaledVector(d,wd);if(!box.containsPoint(p))continue;
    if(dirs.filter(dir=>{ray.set(p,dir);return ray.intersectObject(glove!,false).length%2===1;}).length<2)continue;
    let near=Infinity;for(const tr of tris){tr.closestPointToPoint(p,c);near=Math.min(near,c.distanceTo(p));}
    worst=Math.max(worst,near);if(near>DEPTH)deep++;}}
 });
 return {deep,worst};
}

describe('13.06 firing palm seat',()=>{
 for(const id of ['rifleA','rifleB','guardian','classic','sheriff'])
  it(`${id}: grip parts stay out of the back of the firing hand`,()=>{
   const r=gripInsideFiringGlove(id);
   expect(r.deep,`${id} worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
  },120000);
});

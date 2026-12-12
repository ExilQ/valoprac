import * as T from 'three';
import {createArsenalView} from '../../engine/rendering/ArsenalView';
import {createWeaponView} from '../../engine/rendering/WeaponView';

const LEGACY=['rifleA','rifleB','operator','sheriff'];
const DIRS=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
const BARYCENTRIC=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]];

/** Points on the gun's surface (parts `include` accepts) inside the firing glove at rest:
 * 3-ray parity against the posed glove, depth to the glove's nearest triangle. */
export function gunInsideFiringGlove(id:string,include:(part:T.Mesh)=>boolean,depth:number){
 return gunInsideGlove(id,include,depth,false);
}

/** Same as gunInsideFiringGlove, for the firing (`support` false) or support glove,
 * optionally at a point `action` (0..1) of the pump/bolt stroke. */
export function gunInsideGlove(id:string,include:(part:T.Mesh)=>boolean,depth:number,support:boolean,action=0){
 const v=(LEGACY.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);
 v.animateAction?.(action);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 let glove:T.Mesh|undefined;
 v.root.traverse(o=>{
  if(!(o instanceof T.SkinnedMesh)||o.name.startsWith('support')!==support)return;
  const p=o.geometry.attributes.position,a=new Float32Array(p.count*3),w=new T.Vector3();
  for(let i=0;i<p.count;i++){o.getVertexPosition(i,w).applyMatrix4(o.matrixWorld);a.set([w.x,w.y,w.z],i*3);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(a,3));g.setIndex(o.geometry.index);g.computeBoundingBox();
  glove=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));
 });
 const box=glove!.geometry.boundingBox!,gp=glove!.geometry.attributes.position,gi=glove!.geometry.index!,tris:T.Triangle[]=[];
 for(let i=0;i<gi.count;i+=3)tris.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(gp,gi.getX(i+k))) as [T.Vector3,T.Vector3,T.Vector3]));
 const ray=new T.Raycaster(),p=new T.Vector3(),c=new T.Vector3();let deep=0,worst=0;
 v.root.traverseVisible(o=>{
  if(!(o instanceof T.Mesh)||o instanceof T.SkinnedMesh||!include(o))return;
  const pos=o.geometry.attributes.position,ix=o.geometry.index,n=ix?ix.count:pos.count;
  const at=(k:number)=>new T.Vector3().fromBufferAttribute(pos,ix?ix.getX(k):k).applyMatrix4(o.matrixWorld);
  for(let t=0;t<n;t+=3){const a=at(t),b=at(t+1),d=at(t+2);
   for(const [wa,wb,wd] of BARYCENTRIC){
    p.set(0,0,0).addScaledVector(a,wa).addScaledVector(b,wb).addScaledVector(d,wd);if(!box.containsPoint(p))continue;
    if(DIRS.filter(dir=>{ray.set(p,dir);return ray.intersectObject(glove!,false).length%2===1;}).length<2)continue;
    let near=Infinity;for(const tr of tris){tr.closestPointToPoint(p,c);near=Math.min(near,c.distanceTo(p));}
    worst=Math.max(worst,near);if(near>depth)deep++;}}
 });
 return {deep,worst};
}

/** Vertices of the firing glove skinned to `bones` (mostly) that lie inside a gun part
 * (3-ray parity against that part) deeper than `depth`. */
export function fingerInsideGun(id:string,bones:number[],depth:number){
 const v=(LEGACY.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);
 v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 const parts:T.Mesh[]=[];v.root.traverseVisible(o=>{if(o instanceof T.Mesh&&!(o instanceof T.SkinnedMesh))parts.push(o);});
 for(const m of parts)for(const mm of ([] as T.Material[]).concat(m.material))mm.side=T.DoubleSide;
 const tris=new Map<T.Mesh,T.Triangle[]>();
 for(const m of parts){const pos=m.geometry.attributes.position,ix=m.geometry.index,n=ix?ix.count:pos.count,list:T.Triangle[]=[];
  const at=(k:number)=>new T.Vector3().fromBufferAttribute(pos,ix?ix.getX(k):k).applyMatrix4(m.matrixWorld);
  for(let t=0;t<n;t+=3)list.push(new T.Triangle(at(t),at(t+1),at(t+2)));tris.set(m,list);}
 const ray=new T.Raycaster(),c=new T.Vector3();let deep=0,worst=0;
 v.root.traverse(o=>{
  if(!(o instanceof T.SkinnedMesh)||o.name.startsWith('support'))return;
  const g=o.geometry,p=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;
  for(let i=0;i<p.count;i++){if(!bones.includes(sw.getX(i)>=.5?si.getX(i):si.getY(i)))continue;
   const w=o.getVertexPosition(i,new T.Vector3()).applyMatrix4(o.matrixWorld);
   for(const m of parts){if(DIRS.filter(d=>{ray.set(w,d);return ray.intersectObject(m,false).length%2===1;}).length<2)continue;
    let near=Infinity;for(const tr of tris.get(m)!){tr.closestPointToPoint(w,c);near=Math.min(near,c.distanceTo(w));}
    worst=Math.max(worst,near);if(near>depth)deep++;break;}}
 });
 return {deep,worst};
}

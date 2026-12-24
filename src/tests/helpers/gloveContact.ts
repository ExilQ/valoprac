import * as T from 'three';
import {createArsenalView} from '../../engine/rendering/ArsenalView';
import {createWeaponView} from '../../engine/rendering/WeaponView';

const LEGACY=['rifleA','rifleB','operator','sheriff'];
const DIRS=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
const BARYCENTRIC=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]];

/** Exact point queries on a closed triangle mesh. The triangles are binned once per ray
 * direction (on the plane across it), so a query tests a few triangles instead of all. */
class Solid{
 private readonly spheres:T.Sphere[];
 private readonly grids:{u:T.Vector3;v:T.Vector3;cells:Map<number,T.Triangle[]>}[];
 private readonly ray=new T.Ray();private readonly hit=new T.Vector3();
 constructor(private readonly tris:T.Triangle[],private readonly cell=.004){
  this.spheres=tris.map(t=>new T.Sphere().setFromPoints([t.a,t.b,t.c]));
  this.grids=DIRS.map(dir=>{
   const u=new T.Vector3(1,0,0).cross(dir).normalize(),v=new T.Vector3().crossVectors(dir,u),cells=new Map<number,T.Triangle[]>();
   for(const t of tris){
    const us=[t.a,t.b,t.c].map(q=>q.dot(u)),vs=[t.a,t.b,t.c].map(q=>q.dot(v)),pad=1e-6;
    for(let i=this.bin(Math.min(...us)-pad);i<=this.bin(Math.max(...us)+pad);i++)for(let j=this.bin(Math.min(...vs)-pad);j<=this.bin(Math.max(...vs)+pad);j++){
     const key=this.key(i,j),list=cells.get(key);if(list)list.push(t);else cells.set(key,[t]);}
   }
   return {u,v,cells};
  });
 }
 private bin(x:number){return Math.floor(x/this.cell);}
 private key(i:number,j:number){return (i+32768)*65536+j+32768;}
 /** Parity along each direction; inside when at least two of the three agree. */
 contains(p:T.Vector3){
  let odd=0;
  for(let d=0;d<DIRS.length;d++){
   const g=this.grids[d];this.ray.set(p,DIRS[d]);let hits=0;
   for(const t of g.cells.get(this.key(this.bin(p.dot(g.u)),this.bin(p.dot(g.v))))??[])if(this.ray.intersectTriangle(t.a,t.b,t.c,false,this.hit))hits++;
   odd+=hits%2;
  }
  return odd>=2;
 }
 /** Distance to the nearest triangle; one whose bounding sphere is already farther is skipped. */
 distance(p:T.Vector3){
  let near=Infinity;
  for(let i=0;i<this.tris.length;i++){
   const s=this.spheres[i],reach=near+s.radius+1e-9;if(s.center.distanceToSquared(p)>reach*reach)continue;
   this.tris[i].closestPointToPoint(p,this.hit);near=Math.min(near,this.hit.distanceTo(p));}
  return near;
 }
}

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
 const solid=new Solid(tris),p=new T.Vector3();let deep=0,worst=0;
 v.root.traverseVisible(o=>{
  if(!(o instanceof T.Mesh)||o instanceof T.SkinnedMesh||!include(o))return;
  const pos=o.geometry.attributes.position,ix=o.geometry.index,n=ix?ix.count:pos.count;
  const at=(k:number)=>new T.Vector3().fromBufferAttribute(pos,ix?ix.getX(k):k).applyMatrix4(o.matrixWorld);
  for(let t=0;t<n;t+=3){const a=at(t),b=at(t+1),d=at(t+2);
   for(const [wa,wb,wd] of BARYCENTRIC){
    p.set(0,0,0).addScaledVector(a,wa).addScaledVector(b,wb).addScaledVector(d,wd);if(!box.containsPoint(p))continue;
    if(!solid.contains(p))continue;
    const near=solid.distance(p);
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

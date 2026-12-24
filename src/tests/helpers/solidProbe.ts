import * as T from 'three';

/** Rays used to tell whether a point is inside a model: two of three must cross its surface an odd number of times. */
const RAYS=[new T.Vector3(.3,.9,.31),new T.Vector3(-.7,.2,.5),new T.Vector3(.1,-.4,-.9)].map(d=>d.normalize());
const CELL=.002;

/**
 * Inside and distance queries against posed meshes. The knives of 13.32 have up to 20,000 triangles, so testing every
 * hand vertex against each of them took minutes. For each ray direction the triangles are sorted into 2 mm cells of the
 * plane across it; a ray then only meets the triangles of its own cell. Same answers as casting against every triangle.
 */
export function solidProbe(parts:readonly T.Mesh[]){
  const triangles:T.Triangle[]=[],boxes:T.Box3[]=[],all=new T.Box3();
  for(const m of parts){const p=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:p.count;
    for(let i=0;i<n;i+=3){const [a,b,c]=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld));
      triangles.push(new T.Triangle(a,b,c));const box=new T.Box3().setFromPoints([a,b,c]);boxes.push(box);all.union(box);}}
  const views=RAYS.map(d=>{const u=new T.Vector3().crossVectors(d,Math.abs(d.y)<.8?new T.Vector3(0,1,0):new T.Vector3(1,0,0)).normalize(),v=new T.Vector3().crossVectors(d,u);
    const cells=new Map<number,T.Triangle[]>(),cell=(x:number,y:number)=>(x+4096)*8192+y+4096;
    for(const t of triangles){const x=[t.a,t.b,t.c].map(p=>p.dot(u)),y=[t.a,t.b,t.c].map(p=>p.dot(v));
      for(let i=Math.floor(Math.min(...x)/CELL);i<=Math.floor(Math.max(...x)/CELL);i++)for(let j=Math.floor(Math.min(...y)/CELL);j<=Math.floor(Math.max(...y)/CELL);j++){
        const k=cell(i,j),list=cells.get(k);if(list)list.push(t);else cells.set(k,[t]);}}
    return {d,at:(w:T.Vector3)=>cells.get(cell(Math.floor(w.dot(u)/CELL),Math.floor(w.dot(v)/CELL)))??[]};});
  const ray=new T.Ray(),hit=new T.Vector3();
  const inside=(w:T.Vector3)=>all.containsPoint(w)&&views.filter(({d,at})=>{ray.set(w,d);
    let n=0;for(const t of at(w))if(ray.intersectTriangle(t.a,t.b,t.c,false,hit))n++;return n%2===1;}).length>=2;
  /** Distance to the surface, or `limit` if nothing is nearer. */
  const distance=(w:T.Vector3,limit=1)=>{let best=limit;
    for(let i=0;i<triangles.length;i++)if(boxes[i].distanceToPoint(w)<best)best=Math.min(best,triangles[i].closestPointToPoint(w,hit).distanceTo(w));
    return best;};
  return {inside,distance};
}

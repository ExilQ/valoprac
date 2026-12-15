import {Vector2,Vector3,type BufferGeometry,type Material,type Mesh,type Object3D} from 'three';

// Shared by the coplanar-face tests (audit M50, M51): the largest plane area (m2) that faces of one colour share with
// faces of another colour, with the same facing, within `tolerance` metres of each other. Faces pressed against an
// opposite-facing face (a buried joint) are left out; `keep` filters faces by their world normal.
type Tri={p:Vector3[];n:Vector3;d:number;key:string};
function clip(poly:Vector2[],a:Vector2,b:Vector2){
 const out:Vector2[]=[],side=(p:Vector2)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
 for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],sp=side(p),sq=side(q);
  if(sp>=0)out.push(p);
  if((sp>=0)!==(sq>=0)){const t=sp/(sp-sq);out.push(new Vector2(p.x+(q.x-p.x)*t,p.y+(q.y-p.y)*t));}}
 return out;}
const area=(p:Vector2[])=>{let s=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];s+=a.x*b.y-b.x*a.y;}return s/2;};
function overlap(t1:Tri,t2:Tri){
 const u=new Vector3(Math.abs(t1.n.x)<.9?1:0,Math.abs(t1.n.x)<.9?0:1,0).cross(t1.n).normalize(),w=new Vector3().crossVectors(t1.n,u);
 const flat=(t:Tri)=>{const q=t.p.map(p=>new Vector2(p.dot(u),p.dot(w)));return area(q)<0?q.reverse():q;};
 const b=flat(t2);let poly=flat(t1);
 for(let i=0;i<3&&poly.length;i++)poly=clip(poly,b[i],b[(i+1)%3]);
 return poly.length>2?Math.abs(area(poly)):0;}
function inside(c:Vector3,t:Tri){
 const e=(a:Vector3,b:Vector3)=>new Vector3().subVectors(b,a).cross(new Vector3().subVectors(c,a)).dot(t.n);
 const s=[e(t.p[0],t.p[1]),e(t.p[1],t.p[2]),e(t.p[2],t.p[0])];return s.every(x=>x>=-1e-12)||s.every(x=>x<=1e-12);}
function surfaceKey(m:Material|undefined,g:BufferGeometry,i:number){
 const s=m as {color?:{getHexString():string};map?:unknown}|undefined,c=g.attributes.color;
 return `${s?.color?.getHexString()??'?'}${s?.map?'t':''}${c?`v${c.getX(i).toFixed(2)},${c.getY(i).toFixed(2)},${c.getZ(i).toFixed(2)}`:''}`;}
export interface CoplanarOptions {keep?:(n:Vector3)=>boolean;tolerance?:number;}
export function sharedPlaneArea(root:Object3D,{keep=()=>true,tolerance=5e-5}:CoplanarOptions={}){
 root.updateMatrixWorld(true);const tris:Tri[]=[],all:Tri[]=[];
 const shown=(o:Object3D)=>{for(let q:Object3D|null=o;q;q=q.parent)if(!q.visible)return false;return true;};
 root.traverse(o=>{const m=o as Mesh;if(!m.isMesh||(m as {isSkinnedMesh?:boolean}).isSkinnedMesh||!shown(m))return;
  const g=m.geometry,pos=g.attributes.position,idx=g.index,mats=Array.isArray(m.material)?m.material:[m.material];
  const matOf=(t:number)=>{for(const gr of g.groups)if(t*3>=gr.start&&t*3<gr.start+gr.count)return mats[gr.materialIndex??0];return mats[0];};
  for(let t=0;t<(idx?idx.count:pos.count)/3;t++){
   const ix=(k:number)=>idx?idx.getX(t*3+k):t*3+k,p=[0,1,2].map(k=>new Vector3().fromBufferAttribute(pos,ix(k)).applyMatrix4(m.matrixWorld));
   const n=new Vector3().subVectors(p[1],p[0]).cross(new Vector3().subVectors(p[2],p[0])),l=n.length();if(l<1e-12)continue;n.divideScalar(l);
   const tri={p,n,d:n.dot(p[0]),key:surfaceKey(matOf(t),g,ix(0))};all.push(tri);if(keep(n))tris.push(tri);}});
 const buried=(t:Tri)=>{const c=t.p[0].clone().add(t.p[1]).add(t.p[2]).divideScalar(3);
  return all.some(o=>o.n.dot(t.n)<-.9999&&Math.abs(o.d+t.d)<5e-5&&inside(c,o));};
 const visible=tris.filter(t=>!buried(t)),bin=Math.max(tolerance,1e-4);
 const buckets=new Map<string,Tri[]>();
 for(const t of visible)for(const dd of [0,1]){const k=`${Math.round(t.n.x*200)},${Math.round(t.n.y*200)},${Math.round(t.n.z*200)},${Math.floor(t.d/bin)+dd}`;
  (buckets.get(k)??buckets.set(k,[]).get(k)!).push(t);}
 const seen=new Set<string>();let worst=0;const byPair=new Map<string,number>();
 for(const list of buckets.values())for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){const a=list[i],b=list[j];
  if(a.key===b.key||a.n.dot(b.n)<.9999||Math.abs(a.d-b.d)>tolerance)continue;
  const k=`${visible.indexOf(a)}:${visible.indexOf(b)}`;if(seen.has(k))continue;seen.add(k);
  const pair=[a.key,b.key].sort().join('|'),sum=(byPair.get(pair)??0)+overlap(a,b);byPair.set(pair,sum);worst=Math.max(worst,sum);}
 return worst;}

/**
 * 13.11 quadric edge-collapse simplification (Garland and Heckbert), half-edge variant: a vertex
 * merges into one of its neighbours, so every kept vertex keeps the normal, finish and skin weights
 * sampled on the sculpt. Collapses never cross a finish border, never flip a face and keep the mesh
 * manifold, so colours stay crisp and the surface stays closed.
 */
export interface DecimateInput {
  positions:Float32Array;indices:Uint32Array;
  /** Per-vertex finish id: an edge between two finishes is never collapsed. */
  finish:Uint8Array;
  /** Per-vertex weight on the error (detail areas such as the face get more). */
  importance?:Float32Array;
  /** Keep finish borders as hard edges (true by default); textured levels carry the finish in a map instead. */
  finishBorders?:boolean;
}
export interface DecimateResult {indices:Uint32Array;/** Old vertex index for each kept vertex. */kept:Uint32Array;}

class Heap {
  cost:number[]=[];a:number[]=[];b:number[]=[];stamp:number[]=[];
  push(c:number,a:number,b:number,s:number){
    const h=this.cost,i0=h.length;h.push(c);this.a.push(a);this.b.push(b);this.stamp.push(s);
    let i=i0;while(i>0){const p=(i-1)>>1;if(h[p]<=h[i])break;this.swap(i,p);i=p;}
  }
  private swap(i:number,j:number){
    for(const arr of [this.cost,this.a,this.b,this.stamp]){const t=arr[i];arr[i]=arr[j];arr[j]=t;}
  }
  pop(){
    const h=this.cost,n=h.length-1;if(n<0)return false;
    this.swap(0,n);this.top=[h.pop()!,this.a.pop()!,this.b.pop()!,this.stamp.pop()!];
    let i=0;for(;;){const l=i*2+1,r=l+1;let m=i;if(l<n&&h[l]<h[m])m=l;if(r<n&&h[r]<h[m])m=r;if(m===i)break;this.swap(i,m);i=m;}
    return true;
  }
  top:[number,number,number,number]=[0,0,0,0];
  get size(){return this.cost.length;}
}

export function decimate(input:DecimateInput,targetTriangles:number):DecimateResult {
  const {positions:P,finish}=input,vertexCount=P.length/3,tri=Array.from(input.indices);
  const triCount=tri.length/3,alive=new Uint8Array(triCount).fill(1);
  const faces:number[][]=Array.from({length:vertexCount},()=>[]);
  for(let f=0;f<triCount;f++)for(let k=0;k<3;k++)faces[tri[f*3+k]].push(f);
  // Quadrics (10 unique terms of the symmetric 4x4).
  const Q=new Float64Array(vertexCount*10);
  const normal=(f:number,out:number[])=>{
    const a=tri[f*3]*3,b=tri[f*3+1]*3,c=tri[f*3+2]*3;
    const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2];
    out[0]=uy*vz-uz*vy;out[1]=uz*vx-ux*vz;out[2]=ux*vy-uy*vx;
    return Math.hypot(out[0],out[1],out[2]);
  };
  const n=[0,0,0],m=[0,0,0];
  for(let f=0;f<triCount;f++){
    const l=normal(f,n);if(l<1e-14)continue;
    const nx=n[0]/l,ny=n[1]/l,nz=n[2]/l,a=tri[f*3]*3,d=-(nx*P[a]+ny*P[a+1]+nz*P[a+2]),w=l*.5;
    const q=[nx*nx,nx*ny,nx*nz,nx*d,ny*ny,ny*nz,ny*d,nz*nz,nz*d,d*d];
    for(let k=0;k<3;k++){const v=tri[f*3+k],s=w*(input.importance?.[v]??1);for(let t=0;t<10;t++)Q[v*10+t]+=q[t]*s;}
  }
  const error=(u:number,v:number)=>{
    const x=P[v*3],y=P[v*3+1],z=P[v*3+2],a=u*10,b=v*10,q=(t:number)=>Q[a+t]+Q[b+t];
    return q(0)*x*x+2*q(1)*x*y+2*q(2)*x*z+2*q(3)*x+q(4)*y*y+2*q(5)*y*z+2*q(6)*y+q(7)*z*z+2*q(8)*z+q(9);
  };
  // A vertex is on a finish border when any neighbour has another finish.
  const border=new Uint8Array(vertexCount);
  for(let f=0;f<triCount;f++){const a=tri[f*3],b=tri[f*3+1],c=tri[f*3+2];
    if(finish[a]!==finish[b]||finish[b]!==finish[c]||finish[a]!==finish[c])border[a]=border[b]=border[c]=1;}
  const stamp=new Uint32Array(vertexCount),gone=new Uint8Array(vertexCount),heap=new Heap();
  const neighbours=(v:number,out:Set<number>)=>{out.clear();for(const f of faces[v])if(alive[f])for(let k=0;k<3;k++){const w=tri[f*3+k];if(w!==v)out.add(w);}return out;};
  const keepBorders=input.finishBorders??true;
  const allowed=(u:number,v:number)=>!keepBorders||finish[u]===finish[v]&&(!border[u]||border[v]);
  const nu=new Set<number>(),nv=new Set<number>();
  const pushVertex=(u:number)=>{
    for(const v of neighbours(u,nu)){
      if(allowed(u,v))heap.push(error(u,v),u,v,stamp[u]+stamp[v]*7919);
      if(allowed(v,u))heap.push(error(v,u),v,u,stamp[v]+stamp[u]*7919);
    }
  };
  for(let v=0;v<vertexCount;v++)if(faces[v].length)for(const w of neighbours(v,nu))if(v<w){
    if(allowed(v,w))heap.push(error(v,w),v,w,0);if(allowed(w,v))heap.push(error(w,v),w,v,0);}
  let liveTriangles=triCount;
  while(liveTriangles>targetTriangles&&heap.pop()){
    const [,u,v,s]=heap.top;
    if(gone[u]||gone[v]||s!==stamp[u]+stamp[v]*7919)continue;
    // Link condition: u and v share exactly the two vertices opposite their edge.
    neighbours(u,nu);neighbours(v,nv);if(!nu.has(v))continue;
    let common=0;for(const w of nu)if(nv.has(w))common++;
    if(common!==2)continue;
    // No face of u may flip or become a sliver once u moves to v.
    let ok=true;
    for(const f of faces[u]){
      if(!alive[f])continue;let hasV=false;for(let k=0;k<3;k++)if(tri[f*3+k]===v)hasV=true;if(hasV)continue;
      const before=normal(f,n),bx=n[0],by=n[1],bz=n[2];let slot=0;
      for(let k=0;k<3;k++)if(tri[f*3+k]===u){tri[f*3+k]=v;slot=k;}
      const after=normal(f,m);tri[f*3+slot]=u;
      if(after<before*.02||(bx*m[0]+by*m[1]+bz*m[2])<.3*before*after){ok=false;break;}
    }
    if(!ok)continue;
    for(const f of faces[u]){
      if(!alive[f])continue;let hasV=false;for(let k=0;k<3;k++)if(tri[f*3+k]===v)hasV=true;
      if(hasV){alive[f]=0;liveTriangles--;continue;}
      for(let k=0;k<3;k++)if(tri[f*3+k]===u)tri[f*3+k]=v;
      faces[v].push(f);
    }
    gone[u]=1;faces[u]=[];
    for(let t=0;t<10;t++)Q[v*10+t]+=Q[u*10+t];
    stamp[v]++;for(const w of neighbours(v,nv))stamp[w]++;
    pushVertex(v);for(const w of nv)pushVertex(w);
    faces[v]=faces[v].filter(f=>alive[f]);
  }
  const remap=new Int32Array(vertexCount).fill(-1),kept:number[]=[],out:number[]=[];
  for(let f=0;f<triCount;f++){if(!alive[f])continue;
    for(let k=0;k<3;k++){const v=tri[f*3+k];if(remap[v]<0){remap[v]=kept.length;kept.push(v);}out.push(remap[v]);}}
  return {indices:new Uint32Array(out),kept:new Uint32Array(kept)};
}

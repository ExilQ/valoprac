/**
 * 13.12 texture atlas for the sculpted body (bake time only, apart from the shared frame helpers at the end).
 *
 * Game characters keep their small details in textures laid over a lighter mesh: a normal map for the
 * relief, a colour map for the finishes and an occlusion map for the creases. The surface is cut into
 * charts, each a patch of one body region whose faces all look roughly along one axis, so it can be
 * flattened by projecting along that axis without folding over itself. Charts are packed into a square
 * atlas with a gutter between them, and vertices on a chart border are split so each side keeps its own
 * texture coordinate (position, skin and normal stay shared, so the surface stays closed).
 */

/** Axis directions a chart can face: +X, -X, +Y, -Y, +Z, -Z. Each projects onto two of the others. */
/** Charts with fewer faces try to join a neighbour, whose axis every face must face by at least this cosine. */
const MERGE=40,MERGE_FACING=.2;
const AXES:readonly (readonly [number,number,number])[]=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
/** Texture axes (u then v, v down the image) for each facing, chosen so every chart is seen from outside. */
const PLANES:readonly (readonly [readonly [number,number,number],readonly [number,number,number]])[]=[
  [[0,0,-1],[0,-1,0]],[[0,0,1],[0,-1,0]],[[1,0,0],[0,0,1]],[[1,0,0],[0,0,-1]],[[1,0,0],[0,-1,0]],[[-1,0,0],[0,-1,0]],
];

export interface AtlasInput {
  positions:Float32Array;indices:Uint32Array;
  /** Body region of each vertex (bodySculpt BODY_REGIONS): charts never span two regions. */
  region:Uint8Array;
}
export interface Atlas {
  /** For each output vertex, the input vertex it copies. */
  source:Uint32Array;
  /** Texture coordinates (0 to 1, v down the image) per output vertex. */
  uv:Float32Array;
  indices:Uint32Array;
  charts:number;
  /** Texels per metre at the given size. */
  density:number;
}

function faceNormal(P:Float32Array,a:number,b:number,c:number,out:number[]){
  const ux=P[b*3]-P[a*3],uy=P[b*3+1]-P[a*3+1],uz=P[b*3+2]-P[a*3+2],vx=P[c*3]-P[a*3],vy=P[c*3+1]-P[a*3+1],vz=P[c*3+2]-P[a*3+2];
  out[0]=uy*vz-uz*vy;out[1]=uz*vx-ux*vz;out[2]=ux*vy-uy*vx;
  const l=Math.hypot(out[0],out[1],out[2]);if(l>0){out[0]/=l;out[1]/=l;out[2]/=l;}
  return l*.5;
}

/** Pixel-centre coverage of a triangle (top-left fill rule), so two triangles sharing an edge never both claim a cell. */
export function rasterTriangle(ax:number,ay:number,bx:number,by:number,cx:number,cy:number,visit:(x:number,y:number,w0:number,w1:number,w2:number)=>boolean|void){
  let area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(area===0)return true;
  // Wound the other way: swap two corners, and their weights back when reporting.
  const swapped=area<0;if(swapped){const tx=bx,ty=by;bx=cx;by=cy;cx=tx;cy=ty;area=-area;}
  const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.ceil(Math.max(ax,bx,cx)),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.ceil(Math.max(ay,by,cy));
  const edge=(px:number,py:number,qx:number,qy:number,x:number,y:number)=>(qx-px)*(y-py)-(qy-py)*(x-px);
  const topLeft=(px:number,py:number,qx:number,qy:number)=>(py===qy&&qx<px)||qy<py;
  const b0=topLeft(bx,by,cx,cy)?0:1e-12,b1=topLeft(cx,cy,ax,ay)?0:1e-12,b2=topLeft(ax,ay,bx,by)?0:1e-12;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const px=x+.5,py=y+.5,w0=edge(bx,by,cx,cy,px,py),w1=edge(cx,cy,ax,ay,px,py),w2=edge(ax,ay,bx,by,px,py);
    if(w0<b0||w1<b1||w2<b2)continue;
    if(visit(x,y,w0/area,(swapped?w2:w1)/area,(swapped?w1:w2)/area)===false)return false;
  }
  return true;
}

/** Facing of each triangle: its region's chart axis, smoothed so single stray faces join their neighbours. */
function facings(input:AtlasInput,triRegion:Uint8Array,neighbours:Int32Array,normals:Float32Array){
  const T=input.indices.length/3,axis=new Uint8Array(T),n=[0,0,0];
  for(let t=0;t<T;t++){
    n[0]=normals[t*3];n[1]=normals[t*3+1];n[2]=normals[t*3+2];
    let best=-2,pick=0;for(let a=0;a<6;a++){const d=n[0]*AXES[a][0]+n[1]*AXES[a][1]+n[2]*AXES[a][2];if(d>best){best=d;pick=a;}}
    axis[t]=pick;
  }
  // A face takes its neighbours' axis when two of them agree on it and it still faces that way.
  for(let pass=0;pass<6;pass++){let changed=0;
    for(let t=0;t<T;t++){
      const a=neighbours[t*3],b=neighbours[t*3+1],c=neighbours[t*3+2],vote=(x:number,y:number)=>x>=0&&y>=0&&axis[x]===axis[y]&&triRegion[x]===triRegion[t]&&triRegion[y]===triRegion[t];
      const pick=vote(a,b)?axis[a]:vote(b,c)?axis[b]:vote(a,c)?axis[a]:-1;
      if(pick<0||pick===axis[t])continue;
      const A=AXES[pick];if(normals[t*3]*A[0]+normals[t*3+1]*A[1]+normals[t*3+2]*A[2]<.25)continue;
      axis[t]=pick;changed++;
    }
    if(!changed)break;}
  return axis;
}

/** Triangle across each edge (edge k runs from corner k to k+1), or -1. */
function triangleNeighbours(indices:Uint32Array,vertices:number){
  const T=indices.length/3,out=new Int32Array(T*3).fill(-1),edges=new Map<number,number>();
  for(let t=0;t<T;t++)for(let k=0;k<3;k++){
    const a=indices[t*3+k],b=indices[t*3+(k+1)%3],key=Math.min(a,b)*vertices+Math.max(a,b),other=edges.get(key);
    if(other===undefined)edges.set(key,t*3+k);else{out[t*3+k]=Math.floor(other/3);out[other]=t;}
  }
  return out;
}

/**
 * Cuts the mesh into charts and packs them into a `size`-texel square with `gutter` texels around each.
 * Charts grow face by face from a seed across shared edges, taking a face only if it has the seed's region
 * and facing and its projection lands on texels the chart has not used yet, so no chart overlaps itself.
 */
export function buildAtlas(input:AtlasInput,size:number,gutter:number):Atlas {
  const {positions:P,indices}=input,V=P.length/3,T=indices.length/3,normals=new Float32Array(T*3),area=new Float64Array(T),n=[0,0,0];
  const triRegion=new Uint8Array(T);
  for(let t=0;t<T;t++){
    const a=indices[t*3],b=indices[t*3+1],c=indices[t*3+2];area[t]=faceNormal(P,a,b,c,n);normals.set(n,t*3);
    const ra=input.region[a],rb=input.region[b],rc=input.region[c];triRegion[t]=rb===rc?rb:ra;
  }
  const neighbours=triangleNeighbours(indices,V),axis=facings(input,triRegion,neighbours,normals);
  // Growth test resolution: a little finer than the final texels, from a first density estimate.
  let total=0;for(let t=0;t<T;t++)total+=area[t];
  const guess=Math.sqrt(size*size*.6/total),test=guess*1.25,chart=new Int32Array(T).fill(-1);
  const charts:{tris:number[];axis:number;used:Set<number>}[]=[];
  const project=(v:number,a:number,s:number):[number,number]=>{const [U,W]=PLANES[a];
    return [(P[v*3]*U[0]+P[v*3+1]*U[1]+P[v*3+2]*U[2])*s,(P[v*3]*W[0]+P[v*3+1]*W[1]+P[v*3+2]*W[2])*s];};
  // Rasterises face t along axis a into used, recording new cells in added; false (and nothing kept) on overlap.
  const claim=(t:number,a:number,used:Set<number>,added?:number[])=>{
    const [ax,ay]=project(indices[t*3],a,test),[bx,by]=project(indices[t*3+1],a,test),[cx,cy]=project(indices[t*3+2],a,test),cells:number[]=[];
    // Offsets keep the raster in positive cells (the body spans under 2 m).
    const ok=rasterTriangle(ax+4096,ay+4096,bx+4096,by+4096,cx+4096,cy+4096,(x,y)=>{const key=y*16384+x;if(used.has(key))return false;cells.push(key);});
    if(!ok)return false;for(const c of cells){used.add(c);added?.push(c);}return true;
  };
  const facing=(t:number,a:number)=>normals[t*3]*AXES[a][0]+normals[t*3+1]*AXES[a][1]+normals[t*3+2]*AXES[a][2];
  // Seeds in order of area so big flat patches start first.
  const order=[...area.keys()].sort((x,y)=>area[y]-area[x]||x-y);
  for(const seed of order){
    if(chart[seed]>=0)continue;
    const id=charts.length,a=axis[seed],used=new Set<number>(),tris:number[]=[],queue=[seed];
    claim(seed,a,used);chart[seed]=id;tris.push(seed);
    for(let head=0;head<queue.length;head++){
      const t=queue[head];
      for(let k=0;k<3;k++){const u=neighbours[t*3+k];
        if(u<0||chart[u]>=0||axis[u]!==a||triRegion[u]!==triRegion[seed])continue;
        if(!claim(u,a,used))continue;chart[u]=id;tris.push(u);queue.push(u);}
    }
    charts.push({tris,axis:a,used});
  }
  // Small charts (stray faces on a ragged region border or a tight curve) join a neighbouring chart when
  // every face still looks its way and fits without overlap; the largest willing neighbour goes first.
  const bySize=[...charts.keys()].sort((x,y)=>charts[x].tris.length-charts[y].tris.length||x-y);
  for(const id of bySize){
    const c=charts[id];if(!c.tris.length||c.tris.length>=MERGE)continue;
    const near=new Set<number>();
    for(const t of c.tris)for(let k=0;k<3;k++){const u=neighbours[t*3+k];if(u>=0&&chart[u]!==id)near.add(chart[u]);}
    const candidates=[...near].sort((x,y)=>charts[y].tris.length-charts[x].tris.length||x-y);
    for(const other of candidates){
      const o=charts[other];if(o.tris.length<c.tris.length)continue;
      if(c.tris.some(t=>facing(t,o.axis)<MERGE_FACING))continue;
      const added:number[]=[];
      if(!c.tris.every(t=>claim(t,o.axis,o.used,added))){for(const k of added)o.used.delete(k);continue;}
      for(const t of c.tris){chart[t]=other;o.tris.push(t);}
      c.tris=[];break;
    }
  }
  // Renumber the surviving charts.
  const live=charts.filter(c=>c.tris.length);charts.length=0;charts.push(...live);
  charts.forEach((c,i)=>{for(const t of c.tris)chart[t]=i;});
  // Split vertices per chart.
  const remap=new Map<number,number>(),source:number[]=[],out=new Uint32Array(T*3),chartOf:number[]=[];
  for(let t=0;t<T;t++)for(let k=0;k<3;k++){
    const v=indices[t*3+k],key=chart[t]*V+v;let w=remap.get(key);
    if(w===undefined){w=source.length;remap.set(key,w);source.push(v);chartOf.push(chart[t]);}
    out[t*3+k]=w;
  }
  // Chart extents in metres.
  const boxes=charts.map(c=>{let u0=Infinity,v0=Infinity,u1=-Infinity,v1=-Infinity;
    for(const t of c.tris)for(let k=0;k<3;k++){const [u,v]=project(indices[t*3+k],c.axis,1);u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v);}
    return {u0,v0,w:u1-u0,h:v1-v0};});
  const byHeight=[...boxes.keys()].sort((x,y)=>boxes[y].h-boxes[x].h||boxes[y].w-boxes[x].w||x-y);
  // Shelf packing at density s (texels per metre); returns each chart's corner or null if it overflows.
  const pack=(s:number)=>{
    const at:[number,number][]=new Array(boxes.length);let x=gutter,y=gutter,shelf=0;
    for(const i of byHeight){
      const w=Math.ceil(boxes[i].w*s)+1,h=Math.ceil(boxes[i].h*s)+1;
      if(x+w+gutter>size){x=gutter;y+=shelf+gutter;shelf=0;}
      if(w+gutter*2>size||y+h+gutter>size)return null;
      at[i]=[x,y];x+=w+gutter;shelf=Math.max(shelf,h);
    }
    return at;
  };
  let lo=guess*.3,hi=guess*1.2,best=pack(lo);
  if(!best)throw new Error('Body atlas does not fit');
  for(let i=0;i<18;i++){const mid=(lo+hi)/2,p=pack(mid);if(p){lo=mid;best=p;}else hi=mid;}
  const s=lo,uv=new Float32Array(source.length*2);
  for(let w=0;w<source.length;w++){
    const c=chartOf[w],[u,v]=project(source[w],charts[c].axis,1),[x,y]=best[c];
    uv[w*2]=(x+.5+(u-boxes[c].u0)*s)/size;uv[w*2+1]=(y+.5+(v-boxes[c].v0)*s)/size;
  }
  return {source:Uint32Array.from(source),uv,indices:out,charts:charts.length,density:s};
}

/** Texture coordinates travel as 16-bit fractions of the atlas side. */
export const quantiseUv=(uv:Float32Array)=>Uint16Array.from(uv,x=>Math.round(Math.min(1,Math.max(0,x))*65535));
export const restoreUv=(q:Uint16Array)=>Float32Array.from(q,x=>x/65535);

/**
 * Vertex normals over the closed surface: area-weighted face normals summed over every copy of a position,
 * so a chart border (split vertices) does not show. The bake and the browser both call this on the same
 * stored positions, so the normal map is decoded in exactly the frame it was baked in.
 */
export function weldedNormals(positions:Float32Array,indices:Uint32Array){
  const V=positions.length/3,group=new Int32Array(V),seen=new Map<string,number>();
  for(let v=0;v<V;v++){const key=`${positions[v*3]},${positions[v*3+1]},${positions[v*3+2]}`;let g=seen.get(key);if(g===undefined){g=v;seen.set(key,g);}group[v]=g;}
  const sum=new Float64Array(V*3);
  for(let t=0;t<indices.length;t+=3){
    const a=indices[t],b=indices[t+1],c=indices[t+2];
    const ux=positions[b*3]-positions[a*3],uy=positions[b*3+1]-positions[a*3+1],uz=positions[b*3+2]-positions[a*3+2];
    const vx=positions[c*3]-positions[a*3],vy=positions[c*3+1]-positions[a*3+1],vz=positions[c*3+2]-positions[a*3+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    for(const v of [a,b,c]){const g=group[v];sum[g*3]+=nx;sum[g*3+1]+=ny;sum[g*3+2]+=nz;}
  }
  const out=new Float32Array(V*3);
  for(let v=0;v<V;v++){const g=group[v],l=Math.hypot(sum[g*3],sum[g*3+1],sum[g*3+2])||1;out[v*3]=sum[g*3]/l;out[v*3+1]=sum[g*3+1]/l;out[v*3+2]=sum[g*3+2]/l;}
  return out;
}

/**
 * Per-vertex tangents (xyz, then the handedness w) from the texture coordinates, made perpendicular to
 * the normal. Shared by the bake and the browser, like weldedNormals.
 */
export function atlasTangents(positions:Float32Array,normals:Float32Array,uv:Float32Array,indices:Uint32Array){
  const V=positions.length/3,tan=new Float64Array(V*3),bit=new Float64Array(V*3);
  for(let t=0;t<indices.length;t+=3){
    const a=indices[t],b=indices[t+1],c=indices[t+2];
    const x1=positions[b*3]-positions[a*3],y1=positions[b*3+1]-positions[a*3+1],z1=positions[b*3+2]-positions[a*3+2];
    const x2=positions[c*3]-positions[a*3],y2=positions[c*3+1]-positions[a*3+1],z2=positions[c*3+2]-positions[a*3+2];
    const s1=uv[b*2]-uv[a*2],t1=uv[b*2+1]-uv[a*2+1],s2=uv[c*2]-uv[a*2],t2=uv[c*2+1]-uv[a*2+1],det=s1*t2-s2*t1;
    if(det===0)continue;const r=1/det;
    const sx=(t2*x1-t1*x2)*r,sy=(t2*y1-t1*y2)*r,sz=(t2*z1-t1*z2)*r,tx=(s1*x2-s2*x1)*r,ty=(s1*y2-s2*y1)*r,tz=(s1*z2-s2*z1)*r;
    for(const v of [a,b,c]){tan[v*3]+=sx;tan[v*3+1]+=sy;tan[v*3+2]+=sz;bit[v*3]+=tx;bit[v*3+1]+=ty;bit[v*3+2]+=tz;}
  }
  const out=new Float32Array(V*4);
  for(let v=0;v<V;v++){
    const nx=normals[v*3],ny=normals[v*3+1],nz=normals[v*3+2];
    let tx=tan[v*3],ty=tan[v*3+1],tz=tan[v*3+2];const d=nx*tx+ny*ty+nz*tz;tx-=nx*d;ty-=ny*d;tz-=nz*d;
    let l=Math.hypot(tx,ty,tz);
    if(l<1e-12){// No texture direction here: any line across the normal will do.
      if(Math.abs(nx)<.9){tx=0;ty=-nz;tz=ny;}else{tx=nz;ty=0;tz=-nx;}l=Math.hypot(tx,ty,tz);}
    tx/=l;ty/=l;tz/=l;
    const cx=ny*tz-nz*ty,cy=nz*tx-nx*tz,cz=nx*ty-ny*tx,w=cx*bit[v*3]+cy*bit[v*3+1]+cz*bit[v*3+2]<0?-1:1;
    out[v*4]=tx;out[v*4+1]=ty;out[v*4+2]=tz;out[v*4+3]=w;
  }
  return out;
}

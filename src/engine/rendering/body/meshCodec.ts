/**
 * 13.11 compact triangle mesh coding for the sculpted body asset. The release ships inside a response
 * Worker with a fixed compressed size budget, so the body has to be small on the wire:
 *  - triangles go in a depth-first walk over shared edges and vertices are numbered as first used;
 *  - each triangle names an edge of a recent triangle it shares (a small number into a list of the last
 *    EDGES open edges) and its third vertex, mostly "the next new one";
 *  - a new vertex's position is predicted from the triangle across that edge (the parallelogram
 *    rule) and only the small remainder is stored, in STEP units.
 * Everything is integer and the decoder replays the encoder exactly. The output streams are gzip'd
 * together with the rest of the asset.
 */
export const MESH_CODEC={edges:32,escape:255} as const;

export interface EncodedMesh {
  /** Vertex count; for each output vertex, its source index (so per-vertex data can follow the same order). */
  vertices:number;order:Uint32Array;
  /** Edge codes (one byte per triangle), vertex codes (varints) and position remainders (zigzag varints, x y z interleaved). */
  edges:Uint8Array;codes:Uint8Array;positions:Uint8Array;
}

const zig=(v:number)=>v<0?-v*2-1:v*2,unzig=(d:number)=>d&1?-(d+1)/2:d/2;
function pushVarint(out:number[],d:number){do{let b=d%128;d=Math.floor(d/128);if(d)b|=128;out.push(b);}while(d);}
function readVarint(bytes:Uint8Array,cursor:{at:number}){let d=0,shift=1,b:number;do{b=bytes[cursor.at++];d+=(b&127)*shift;shift*=128;}while(b&128);return d;}

/** Triangle order that walks across shared edges (keeps neighbours together). */
function triangleOrder(indices:Uint32Array,n:number){
  const T=indices.length/3,edge=new Map<number,number[]>(),key=(a:number,b:number)=>Math.min(a,b)*n+Math.max(a,b);
  for(let t=0;t<T;t++)for(let k=0;k<3;k++){const id=key(indices[t*3+k],indices[t*3+(k+1)%3]);let l=edge.get(id);if(!l)edge.set(id,l=[]);l.push(t);}
  const seen=new Uint8Array(T),order:number[]=[];
  // Depth first: the next triangle is a neighbour of the one just placed whenever it has one left,
  // so the edge it shares is still near the front of the recent-edge list.
  for(let s=0;s<T;s++){if(seen[s])continue;const stack=[s];
    while(stack.length){const t=stack.pop()!;if(seen[t])continue;seen[t]=1;order.push(t);
      for(let k=2;k>=0;k--)for(const u of edge.get(key(indices[t*3+k],indices[t*3+(k+1)%3]))!)if(!seen[u])stack.push(u);}}
  return order;
}

interface Edge {a:number;b:number;opposite:number}
/** Shared by encoder and decoder: the recent open edges, newest first. */
function remember(list:Edge[],a:number,b:number,opposite:number){list.unshift({a,b,opposite});if(list.length>MESH_CODEC.edges)list.length=MESH_CODEC.edges;}

/** Encodes `indices` over `positions` (already quantised to integers, 3 per vertex). */
export function encodeMesh(indices:Uint32Array,positions:Int32Array):EncodedMesh {
  const n=positions.length/3,order=triangleOrder(indices,n),label=new Int32Array(n).fill(-1),source:number[]=[];
  const edges:number[]=[],codes:number[]=[],predicted:number[]=[],recent:Edge[]=[];let next=0;
  const code=(v:number)=>{if(label[v]<0){label[v]=next++;source.push(v);pushVarint(codes,0);return label[v];}pushVarint(codes,next-label[v]);return label[v];};
  for(const t of order){
    const tri=[indices[t*3],indices[t*3+1],indices[t*3+2]];let found=-1,rot=0;
    // A shared edge runs the other way in the neighbour (consistent winding).
    search:for(let e=0;e<recent.length;e++)for(let r=0;r<3;r++){
      const x=tri[r],y=tri[(r+1)%3];if(label[x]===recent[e].b&&label[y]===recent[e].a){found=e;rot=r;break search;}}
    if(found>=0){
      const x=tri[rot],y=tri[(rot+1)%3],z=tri[(rot+2)%3],e=recent[found];edges.push(found);
      const fresh=label[z]<0,lz=code(z);if(fresh)predicted.push(lz,label[x],label[y],e.opposite);
      recent.splice(found,1);remember(recent,label[y],lz,label[x]);remember(recent,lz,label[x],label[y]);
    }else{
      edges.push(MESH_CODEC.escape);const l=tri.map(v=>{const fresh=label[v]<0,lv=code(v);if(fresh)predicted.push(lv,-1,-1,-1);return lv;});
      remember(recent,l[0],l[1],l[2]);remember(recent,l[1],l[2],l[0]);remember(recent,l[2],l[0],l[1]);
    }
  }
  // Positions in first-use order, each the remainder after its prediction.
  const at=(lv:number,a:number)=>positions[source[lv]*3+a],rest:number[]=[];
  for(let i=0;i<predicted.length;i+=4){
    const v=predicted[i],x=predicted[i+1],y=predicted[i+2],w=predicted[i+3];
    for(let a=0;a<3;a++){const guess=x<0?(v>0?at(v-1,a):0):at(x,a)+at(y,a)-at(w,a);pushVarint(rest,zig(at(v,a)-guess));}
  }
  return {vertices:next,order:Uint32Array.from(source),edges:Uint8Array.from(edges),codes:Uint8Array.from(codes),positions:Uint8Array.from(rest)};
}

/** Decodes a mesh: triangle indices and integer positions (first-use order, as `order` lists them). */
export function decodeMesh(triangles:number,vertices:number,edges:Uint8Array,codes:Uint8Array,positions:Uint8Array){
  const indices=new Uint32Array(triangles*3),recent:Edge[]=[],cursor={at:0},predicted:number[]=[];let next=0;
  const read=()=>{const d=readVarint(codes,cursor);if(d===0)return next++;return next-d;};
  for(let t=0;t<triangles;t++){
    const e=edges[t];
    if(e!==MESH_CODEC.escape){
      const edge=recent[e],x=edge.b,y=edge.a,before=next,z=read();if(z===before)predicted.push(z,x,y,edge.opposite);
      indices[t*3]=x;indices[t*3+1]=y;indices[t*3+2]=z;
      recent.splice(e,1);remember(recent,y,z,x);remember(recent,z,x,y);
    }else{
      for(let k=0;k<3;k++){const before=next,v=read();if(v===before)predicted.push(v,-1,-1,-1);indices[t*3+k]=v;}
      const a=indices[t*3],b=indices[t*3+1],c=indices[t*3+2];remember(recent,a,b,c);remember(recent,b,c,a);remember(recent,c,a,b);
    }
  }
  const out=new Int32Array(vertices*3),p={at:0};
  for(let i=0;i<predicted.length;i+=4){
    const v=predicted[i],x=predicted[i+1],y=predicted[i+2],w=predicted[i+3];
    for(let a=0;a<3;a++){const guess=x<0?(v>0?out[(v-1)*3+a]:0):out[x*3+a]+out[y*3+a]-out[w*3+a];out[v*3+a]=guess+unzig(readVarint(positions,p));}
  }
  return {indices,positions:out};
}

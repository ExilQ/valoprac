// VWE 4.2: orders a mesh's triangles so the GPU re-runs the vertex shader less often, and its vertices
// in the order the triangles first use them. The picture is the same: every triangle keeps its three
// corners in the same order (so the same facing), only the order in the buffers changes.
// Triangle order: Tom Forsyth's "Linear-speed vertex cache optimisation" (2006), with its usual
// constants and a 32-entry model cache. Vertex order: first use, so nearby triangles read nearby memory.

const CACHE=32,DECAY=1.5,LAST_TRI=.75,BOOST_SCALE=2,BOOST_POWER=.5;
const CACHE_SCORE=new Float64Array(CACHE).map((_,i)=>i<3?LAST_TRI:Math.pow(1-(i-3)/(CACHE-3),DECAY));

/** Average vertex-shader runs per triangle for a FIFO cache of `size` entries (lower is better; 0.5 is the floor). */
export function acmr(indices,size=16){
  if(!indices.length)return 0;
  const slot=new Map(),fifo=new Int32Array(size).fill(-1);let head=0,misses=0;
  for(let i=0;i<indices.length;i++){const v=indices[i];if(slot.has(v))continue;
    misses++;const old=fifo[head];if(old>=0)slot.delete(old);fifo[head]=v;slot.set(v,1);head=(head+1)%size;}
  return misses/(indices.length/3);
}

/** The new triangle order: entry k is the index of the original triangle drawn k-th. */
export function triangleOrder(indices,vertexCount){
  const triangles=indices.length/3,valence=new Int32Array(vertexCount+1);
  for(let i=0;i<indices.length;i++){const v=indices[i];if(v>=vertexCount)throw new Error(`index ${v} beyond ${vertexCount} vertices`);valence[v+1]++;}
  for(let v=0;v<vertexCount;v++)valence[v+1]+=valence[v];
  const start=valence.slice(),fill=valence.slice(0,vertexCount),adjacent=new Int32Array(indices.length);
  for(let t=0;t<triangles;t++)for(let c=0;c<3;c++)adjacent[fill[indices[t*3+c]]++]=t;
  const remaining=new Int32Array(vertexCount);for(let v=0;v<vertexCount;v++)remaining[v]=start[v+1]-start[v];
  const position=new Int32Array(vertexCount).fill(-1),score=new Float64Array(vertexCount),done=new Uint8Array(triangles);
  const vertexScore=v=>{const left=remaining[v];if(!left)return -1;
    const p=position[v];return (p<0?0:CACHE_SCORE[p])+BOOST_SCALE*Math.pow(left,-BOOST_POWER);};
  for(let v=0;v<vertexCount;v++)score[v]=vertexScore(v);
  const triScore=new Float64Array(triangles);
  for(let t=0;t<triangles;t++)triScore[t]=score[indices[t*3]]+score[indices[t*3+1]]+score[indices[t*3+2]];
  const order=new Int32Array(triangles);let cache=[],cursor=0,best=-1;
  for(let k=0;k<triangles;k++){
    if(best<0){while(done[cursor])cursor++;best=cursor;}
    const t=best;order[k]=t;done[t]=1;
    const corners=[indices[t*3],indices[t*3+1],indices[t*3+2]];
    for(const v of corners)remaining[v]--;
    const next=[];for(const v of corners)if(!next.includes(v))next.push(v);
    for(const v of cache)if(!next.includes(v))next.push(v);
    for(let i=0;i<next.length;i++)position[next[i]]=i<CACHE?i:-1;
    for(const v of next)score[v]=vertexScore(v);
    cache=next.slice(0,CACHE);best=-1;let bestScore=-Infinity;
    for(const v of next)for(let a=start[v];a<start[v+1];a++){const u=adjacent[a];if(done[u])continue;
      const s=score[indices[u*3]]+score[indices[u*3+1]]+score[indices[u*3+2]];triScore[u]=s;
      if(s>bestScore){bestScore=s;best=u;}}
  }
  return order;
}

/**
 * Reorders one indexed triangle list. Returns the new index list and `source`, where entry i is the
 * original vertex stored at new position i (vertices no triangle uses go last, in their old order).
 */
export function optimizeMesh(indices,vertexCount){
  const order=triangleOrder(indices,vertexCount),remap=new Int32Array(vertexCount).fill(-1),source=new Int32Array(vertexCount);
  const out=new Uint32Array(indices.length);let next=0;
  for(let k=0;k<order.length;k++)for(let c=0;c<3;c++){const v=indices[order[k]*3+c];
    if(remap[v]<0){remap[v]=next;source[next++]=v;}out[k*3+c]=remap[v];}
  for(let v=0;v<vertexCount;v++)if(remap[v]<0){remap[v]=next;source[next++]=v;}
  return {indices:out,source};
}

/**
 * VWE 2 §4.5: model files travel gzip-compressed.
 *
 * The build writes `<file>.glb.gz` beside every model (scripts/compress-models.mjs).
 * Cloudflare does not compress .glb responses, and gzip alone takes an HD gun to
 * about a third of its size, losslessly. The browser's own DecompressionStream
 * unpacks it, so no WebAssembly decoder (blocked by the site's script policy) and
 * no new dependency are needed. When the browser lacks DecompressionStream, the
 * .gz file is missing (dev server, tests) or anything about it looks wrong, the
 * plain .glb is fetched instead, so the result is always the same model bytes.
 */
const GLTF_MAGIC=0x46546c67,GZIP_MAGIC=0x8b1f;

const magic32=(data:ArrayBuffer)=>data.byteLength>=4?new DataView(data).getUint32(0,true):0;
const magic16=(data:ArrayBuffer)=>data.byteLength>=2?new DataView(data).getUint16(0,true):0;

async function gunzip(data:ArrayBuffer){
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

/** The model bytes from the compressed copy, or null to fall back to the plain file. */
async function fetchCompressed(url:string,fetcher:typeof fetch){
  if(typeof DecompressionStream!=='function')return null;
  try{
    const response=await fetcher(`${url}.gz`);if(!response.ok)return null;
    const data=await response.arrayBuffer();
    // A host that already decoded the gzip (Content-Encoding) hands back the GLB itself.
    if(magic32(data)===GLTF_MAGIC)return data;
    if(magic16(data)!==GZIP_MAGIC)return null;
    const glb=await gunzip(data);
    return magic32(glb)===GLTF_MAGIC?glb:null;
  }catch{return null;}
}

/** Fetches a .glb, preferring its gzip copy. Throws like fetch when neither copy loads. */
export async function fetchGlb(url:string,fetcher:typeof fetch=(...a)=>fetch(...a)):Promise<ArrayBuffer>{
  const compressed=await fetchCompressed(url,fetcher);if(compressed)return compressed;
  const response=await fetcher(url);if(!response.ok)throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

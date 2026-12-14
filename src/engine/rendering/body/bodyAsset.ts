import {BufferGeometry,Float32BufferAttribute,Uint8BufferAttribute,Uint16BufferAttribute,Uint32BufferAttribute} from 'three';
import {decodeMesh} from './meshCodec';

/**
 * 13.11 sculpted body asset (public/models/field-agent-body.bin, gzip). Header JSON, then each level of
 * detail's mesh (meshCodec.ts) and per-vertex finish and skin bytes. Written by bodyBake.ts; read here in the browser.
 */
export const BODY_ASSET_MAGIC='valoprac-body';
export const BODY_ASSET_VERSION=2;
export const BODY_ASSET_URL='/models/field-agent-body.bin';
/** Where a level's streams start in the data (meshCodec streams, then finish, bone and weight bytes in its vertex order). */
export interface BodyAssetLod {vertices:number;triangles:number;edges:number;codes:number;positions:number;finish:number;bones:number;weights:number;}
export interface BodyAssetHeader {
  magic:string;version:number;sourceHash:string;boneCount:number;
  /** Per finish: linear colour bytes r, g, b, then roughness and metalness bytes. */
  finishes:number[][];step:number;lods:BodyAssetLod[];
}
export interface BodyAsset {header:BodyAssetHeader;lods:BufferGeometry[];}
/** Finishes drawn with the head material (skin, lips, hair, brows, eyes); the rest is the outfit. */
export const HEAD_FINISHES:ReadonlySet<number>=new Set([0,1,2,3,4,5,6,7]);

/** Splits the (already decompressed) file into its header and data. */
export function readBodyHeader(bytes:Uint8Array){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(0,true)!==0x31425056)throw new Error('Not a VALOPRAC body asset');
  const length=view.getUint32(4,true),header=JSON.parse(new TextDecoder().decode(bytes.subarray(8,8+length))) as BodyAssetHeader;
  if(header.magic!==BODY_ASSET_MAGIC||header.version!==BODY_ASSET_VERSION)throw new Error('Unsupported body asset version');
  return {header,data:bytes.subarray(8+length)};
}

export function decodeBodyAsset(bytes:Uint8Array):BodyAsset {
  const {header,data}=readBodyHeader(bytes);
  const lods=header.lods.map(lod=>{
    const n=lod.vertices,mesh=decodeMesh(lod.triangles,n,data.subarray(lod.edges,lod.edges+lod.triangles),data.subarray(lod.codes),data.subarray(lod.positions));
    const positions=new Float32Array(n*3);for(let i=0;i<n*3;i++)positions[i]=mesh.positions[i]*header.step+(i%3===1?.93:0);
    const finish=data.slice(lod.finish,lod.finish+n),colors=new Uint8Array(n*3),response=new Uint8Array(n*2);
    for(let i=0;i<n;i++){const f=header.finishes[finish[i]];colors[i*3]=f[0];colors[i*3+1]=f[1];colors[i*3+2]=f[2];response[i*2]=f[3];response[i*2+1]=f[4];}
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new Uint8BufferAttribute(colors,3,true));
    geometry.setAttribute('characterFinish',new Uint8BufferAttribute(response,2,true));
    geometry.setAttribute('skinIndex',new Uint8BufferAttribute(data.slice(lod.bones,lod.bones+n*4),4));
    geometry.setAttribute('skinWeight',new Uint8BufferAttribute(data.slice(lod.weights,lod.weights+n*4),4,true));
    geometry.setIndex(n<65536?new Uint16BufferAttribute(mesh.indices,1):new Uint32BufferAttribute(mesh.indices,1));
    // Smooth normals from the level's own triangles (the surface is one closed sheet, so no seams).
    geometry.computeVertexNormals();geometry.computeBoundingSphere();
    geometry.userData.headVertex=finish.map(f=>HEAD_FINISHES.has(f)?1:0);
    return geometry;
  });
  return {header,lods};
}

/** Fetches and unpacks the body in the background; null when it cannot (old browser, offline, no file). */
export async function loadBodyAsset(url=BODY_ASSET_URL,signal?:AbortSignal):Promise<BodyAsset|null>{
  try{
    if(typeof DecompressionStream==='undefined')return null;
    const response=await fetch(url,{signal,credentials:'same-origin'});
    if(!response.ok||!response.body)return null;
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    return decodeBodyAsset(new Uint8Array(await new Response(stream).arrayBuffer()));
  }catch{return null;}
}

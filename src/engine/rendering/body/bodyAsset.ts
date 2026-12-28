import {BufferGeometry,Float32BufferAttribute,Uint8BufferAttribute,Uint16BufferAttribute,Uint32BufferAttribute} from 'three';
import {decodeMesh} from './meshCodec';
import {atlasTangents,restoreUv,weldedNormals} from './bodyAtlas';

/**
 * 13.11 sculpted body asset (public/models/field-agent-body.bin, gzip). Header JSON, then each level of
 * detail's mesh (meshCodec.ts) and per-vertex finish and skin bytes. Written by bodyBake.ts; read here in the browser.
 * 13.12: textured levels add 16-bit atlas coordinates and name their maps (PNG files beside the asset).
 */
export const BODY_ASSET_MAGIC='valoprac-body';
export const BODY_ASSET_VERSION=3;
/**
 * 13.57: one asset per look. The field agent and the training bot have their own shape (the bot's head is a
 * helmet and visor, not the agent's face painted grey), so each is baked from its own sculpt, with its own
 * maps and its own colours; a page loads only the look it shows.
 */
export type BodyLook='agent'|'trainingBot';
export const BODY_ASSETS:Record<BodyLook,{url:string;prefix:string;albedo:string}>={
  agent:{url:'/models/field-agent-body.bin',prefix:'field-agent-body',albedo:'agent'},
  trainingBot:{url:'/models/training-bot-body.bin',prefix:'training-bot-body',albedo:'bot'},
};
export const BODY_ASSET_URL=BODY_ASSETS.agent.url;
/** Maps of a textured level: tangent-space normal, occlusion/roughness/metalness, and the look's colour map. */
export interface BodyTextureFiles {normal:string;orm:string;albedo:string;}
export const bodyTextureFiles=(level:number,look:BodyLook='agent'):BodyTextureFiles=>{const {prefix,albedo}=BODY_ASSETS[look],name=(kind:string)=>`${prefix}-${level}-${kind}.png`;
  return {normal:name('normal'),orm:name('orm'),albedo:name(albedo)};};
/** Where a level's streams start in the data (meshCodec streams, then finish, bone and weight bytes in its vertex order). */
export interface BodyAssetLod {vertices:number;triangles:number;edges:number;codes:number;positions:number;finish:number;bones:number;weights:number;
  /** Textured levels: 16-bit u, v per vertex, and the level's maps (file names next to the asset, `size` texels square). */
  uv?:number;texture?:BodyTextureFiles&{size:number;colorSize?:number};}
export interface BodyAssetHeader {
  magic:string;version:number;sourceHash:string;boneCount:number;
  /** Per finish: linear colour bytes r, g, b, then roughness and metalness bytes. */
  finishes:number[][];step:number;lods:BodyAssetLod[];
}
export interface BodyAsset {header:BodyAssetHeader;lods:BufferGeometry[];}
/** Finishes drawn with the head material (skin, lips, hair, brows, eyes; 13.57 the bot helmet, mask, visor and glow); the rest is the outfit. */
export const HEAD_FINISHES:ReadonlySet<number>=new Set([0,1,2,3,4,5,6,7,23,24,25,26]);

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
    const indices=n<65536?new Uint16BufferAttribute(mesh.indices,1):new Uint32BufferAttribute(mesh.indices,1);geometry.setIndex(indices);
    // Normals averaged over every copy of a position, so atlas seams (split vertices) do not show; the
    // texture bake used this same function on these same positions, so the normal map lines up exactly.
    const triangles=Uint32Array.from(mesh.indices),normals=weldedNormals(positions,triangles);
    geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
    if(lod.uv!==undefined&&lod.texture){
      const uv=restoreUv(new Uint16Array(data.slice(lod.uv,lod.uv+n*4).buffer));
      geometry.setAttribute('bodyUv',new Float32BufferAttribute(uv,2));
      geometry.setAttribute('bodyTangent',new Float32BufferAttribute(atlasTangents(positions,normals,uv,triangles),4));
      geometry.userData.texture=lod.texture;
    }
    geometry.computeBoundingSphere();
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

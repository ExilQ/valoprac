#!/usr/bin/env node
// VWE 9.2: lighter FORM STUDY rifles for the Minimum and Low presets.
//
// For each rifle GLB this writes `<name>.lite.bin` beside it: one simplified index buffer per
// mesh of the Body node, over the GLB's own vertices (meshoptimizer only picks which existing
// vertices to keep, so texture seams and hard edges stay where they were). The game swaps these
// indices in on Minimum and Low (FormStudyModels), so no second model, texture or download of
// the 6 MB GLB is needed. Run after changing a rifle:  node scripts/form-study-lite.mjs
//
// File layout (little endian): 'VLOD', u32 version 1, u32 mesh count, then per mesh u32 vertex
// count, u32 full index count, u32 lite index count and the lite indices (u16 under 65536 vertices,
// else u32; each list padded to 4 bytes). parseFormStudyLite in FormStudyModels reads it.
import {readFileSync,writeFileSync} from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptSimplifier} from 'meshoptimizer';

/** Share of the triangles each mesh keeps, and the largest error allowed (relative to its size).
 * 'Permissive' lets edges collapse across texture seams and hard edges, weighed by the normals: most
 * of these meshes are machined parts whose every face has its own vertices, and without it they keep
 * nearly all their triangles. */
export const LITE_RATIO=.35,LITE_ERROR=.01,NORMAL_WEIGHT=1;
const FILES=['public/models/form-study/Ash.glb','public/models/form-study/Slate.glb'];

/** The GLB with its images dropped (node has no image decoder; only geometry is read here). */
function withoutImages(bytes){
  const jsonLength=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+jsonLength).toString());
  for(const m of json.materials??[]){delete m.normalTexture;delete m.occlusionTexture;delete m.emissiveTexture;
    if(m.pbrMetallicRoughness){delete m.pbrMetallicRoughness.baseColorTexture;delete m.pbrMetallicRoughness.metallicRoughnessTexture;}}
  delete json.images;delete json.textures;delete json.samplers;
  let text=Buffer.from(JSON.stringify(json));while(text.length%4)text=Buffer.concat([text,Buffer.from(' ')]);
  const rest=bytes.subarray(20+jsonLength),head=Buffer.alloc(20);head.write('glTF',0);head.writeUInt32LE(2,4);
  head.writeUInt32LE(20+text.length+rest.length,8);head.writeUInt32LE(text.length,12);head.write('JSON',16);
  const glb=Buffer.concat([head,text,rest]);return glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength);
}

export async function liteIndices(bytes,ratio=LITE_RATIO,error=LITE_ERROR){
  await MeshoptSimplifier.ready;
  const gltf=await new Promise((resolve,reject)=>new GLTFLoader().parse(withoutImages(bytes),'',resolve,reject));
  const body=gltf.scene.getObjectByName('Body');if(!body)throw new Error('no Body node');
  const out=[];
  body.traverse(o=>{if(!o.isMesh)return;
    const g=o.geometry,pos=g.getAttribute('position'),nor=g.getAttribute('normal'),n=pos.count;
    const positions=new Float32Array(n*3),normals=new Float32Array(n*3);
    for(let i=0;i<n;i++){positions.set([pos.getX(i),pos.getY(i),pos.getZ(i)],i*3);if(nor)normals.set([nor.getX(i),nor.getY(i),nor.getZ(i)],i*3);}
    const full=g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:n},(_,i)=>i);
    const target=Math.max(3,Math.floor(full.length*ratio/3)*3),w=nor?NORMAL_WEIGHT:0;
    const [lite]=MeshoptSimplifier.simplifyWithAttributes(full,positions,3,normals,3,[w,w,w],null,target,error,['Permissive']);
    out.push({vertices:n,full:full.length,lite});
  });
  return out;
}

export function encode(meshes){
  const listBytes=m=>Math.ceil(m.lite.length*(m.vertices>=65536?4:2)/4)*4;
  const b=Buffer.alloc(12+meshes.reduce((s,m)=>s+12+listBytes(m),0));
  b.write('VLOD',0);b.writeUInt32LE(1,4);b.writeUInt32LE(meshes.length,8);let o=12;
  for(const m of meshes){const wide=m.vertices>=65536;b.writeUInt32LE(m.vertices,o);b.writeUInt32LE(m.full,o+4);b.writeUInt32LE(m.lite.length,o+8);o+=12;
    m.lite.forEach((v,k)=>wide?b.writeUInt32LE(v,o+k*4):b.writeUInt16LE(v,o+k*2));o+=listBytes(m);}
  return b;
}

if(import.meta.url===`file://${process.argv[1]}`){
  for(const file of FILES){
    const meshes=await liteIndices(readFileSync(file)),before=meshes.reduce((s,m)=>s+m.full,0)/3,after=meshes.reduce((s,m)=>s+m.lite.length,0)/3;
    writeFileSync(file.replace(/\.glb$/,'.lite.bin'),encode(meshes));
    console.log(`${file}: ${meshes.length} meshes, ${before} -> ${after} triangles`);
  }
}

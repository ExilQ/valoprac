// VWE 4: stores the HD gun models' normals and wear frames as small integers in the build output.
// Normals and the two edge-wear frames (distances in metres, 0 to 1) become 16-bit integers;
// positions, UVs, occlusion and indices stay byte for byte the same. Decoded, a normal moves by under
// 0.00002 and a wear distance by under 0.008 mm (the worn band is 1.6 mm). The files get about 20%
// smaller to download and take about 20% less GPU memory. three's GLTFLoader reads them as they are
// (KHR_mesh_quantization), so the game needs no decoder. Every file is decoded again here and
// compared with the original before the build goes on. The models in public/ are not changed.
import {existsSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const COUNT={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const BYTES={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
const FLOAT=5126,SHORT=5122,USHORT=5123;
/** Attribute name → stored type: normals as 16-bit signed, wear frames (0 to 1 m) as 16-bit unsigned. */
export const QUANTIZED={NORMAL:{type:SHORT,stride:8},_WEARLO:{type:USHORT,stride:8},_WEARHI:{type:USHORT,stride:8}};
/** Largest change allowed per value when decoded (half a step, plus rounding slack). */
export const TOLERANCE={[SHORT]:.5/32767+1e-7,[USHORT]:.5/65535+1e-7};

const MAGIC=0x46546c67,JSON_CHUNK=0x4e4f534a,BIN_CHUNK=0x004e4942;
export function readGlb(buf){
  if(buf.readUInt32LE(0)!==MAGIC)throw new Error('not a GLB file');
  const jsonLength=buf.readUInt32LE(12),json=JSON.parse(buf.subarray(20,20+jsonLength).toString('utf8'));
  const binAt=20+jsonLength,bin=binAt<buf.length?buf.subarray(binAt+8,binAt+8+buf.readUInt32LE(binAt)):Buffer.alloc(0);
  return {json,bin};
}
export function writeGlb(json,bin){
  let text=Buffer.from(JSON.stringify(json),'utf8');text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,0x20)]);
  const body=Buffer.concat([bin,Buffer.alloc((4-bin.length%4)%4)]);
  const head=Buffer.alloc(20);head.writeUInt32LE(MAGIC,0);head.writeUInt32LE(2,4);head.writeUInt32LE(28+text.length+body.length,8);
  head.writeUInt32LE(text.length,12);head.writeUInt32LE(JSON_CHUNK,16);
  const binHead=Buffer.alloc(8);binHead.writeUInt32LE(body.length,0);binHead.writeUInt32LE(BIN_CHUNK,4);
  return Buffer.concat([head,text,binHead,body]);
}

/** Where each element of an accessor lives in the binary chunk. */
function layout(json,accessor){
  const view=json.bufferViews[accessor.bufferView],size=COUNT[accessor.type]*BYTES[accessor.componentType];
  return {view,size,stride:view.byteStride||size,base:(view.byteOffset??0)+(accessor.byteOffset??0)};
}
/** Reads one value of an accessor as the GPU would see it (normalized integers become -1..1 or 0..1). */
function decoder(json,bin,accessor){
  const {stride,base}=layout(json,accessor),data=new DataView(bin.buffer,bin.byteOffset,bin.byteLength),bytes=BYTES[accessor.componentType];
  const t=accessor.componentType,norm=accessor.normalized===true;
  return (e,c)=>{const at=base+e*stride+c*bytes;
    if(t===FLOAT)return data.getFloat32(at,true);
    if(t===SHORT)return norm?Math.max(data.getInt16(at,true)/32767,-1):data.getInt16(at,true);
    if(t===USHORT)return norm?data.getUint16(at,true)/65535:data.getUint16(at,true);
    if(t===5121)return norm?data.getUint8(at)/255:data.getUint8(at);if(t===5125)return data.getUint32(at,true);
    throw new Error(`component type ${t} not handled`);};
}

/** The quantized copy of a GLB. Accessors of any other attribute are copied unchanged, tightly packed. */
export function quantizeGlb(buf){
  const {json,bin}=readGlb(buf),target=new Map();
  for(const mesh of json.meshes??[])for(const primitive of mesh.primitives)for(const [name,index] of Object.entries(primitive.attributes)){
    const q=QUANTIZED[name],accessor=json.accessors[index];
    if(q&&accessor.componentType===FLOAT&&accessor.type==='VEC3'&&!accessor.sparse)target.set(index,q);
  }
  const chunks=[],views=[];let offset=0;
  const add=(bytes,extra)=>{const pad=(4-offset%4)%4;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad;}
    views.push({buffer:0,byteOffset:offset,byteLength:bytes.length,...extra});chunks.push(bytes);offset+=bytes.length;return views.length-1;};
  const copied=new Map();
  const accessors=json.accessors.map((accessor,index)=>{
    if(accessor.bufferView===undefined)return accessor;
    const {view,size,stride,base}=layout(json,accessor),q=target.get(index),out={...accessor};delete out.byteOffset;
    const extra=view.target===undefined?{}:{target:view.target};
    if(!q){const bytes=Buffer.alloc(accessor.count*size);
      for(let e=0;e<accessor.count;e++)bin.copy(bytes,e*size,base+e*stride,base+e*stride+size);
      out.bufferView=add(bytes,extra);return out;}
    const read=decoder(json,bin,accessor),bytes=Buffer.alloc(accessor.count*q.stride),dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    for(let e=0;e<accessor.count;e++)for(let c=0;c<3;c++){const v=read(e,c);
      if(!Number.isFinite(v))throw new Error(`accessor ${index}: value is not finite`);
      if(q.type===SHORT)dv.setInt16(e*q.stride+c*2,Math.round(Math.max(-1,Math.min(1,v))*32767),true);
      else{if(v<0||v>1)throw new Error(`accessor ${index}: wear value ${v} outside 0..1`);dv.setUint16(e*q.stride+c*2,Math.round(v*65535),true);}}
    out.bufferView=add(bytes,{byteStride:q.stride,target:34962});out.componentType=q.type;out.normalized=true;delete out.min;delete out.max;
    return out;
  });
  for(const image of json.images??[])if(image.bufferView!==undefined){
    if(!copied.has(image.bufferView)){const v=json.bufferViews[image.bufferView],at=v.byteOffset??0;copied.set(image.bufferView,add(Buffer.from(bin.subarray(at,at+v.byteLength)),{}));}
    image.bufferView=copied.get(image.bufferView);
  }
  const body=Buffer.concat(chunks);
  const out={...json,accessors,bufferViews:views,buffers:[{byteLength:body.length+(4-body.length%4)%4}]};
  if(target.size){
    out.extensionsUsed=[...new Set([...(json.extensionsUsed??[]),'KHR_mesh_quantization'])];
    out.extensionsRequired=[...new Set([...(json.extensionsRequired??[]),'KHR_mesh_quantization'])];
  }
  return writeGlb(out,body);
}

/** Throws unless `quantized` decodes to `original`: unchanged accessors exactly, quantized ones within TOLERANCE. */
export function verifyQuantized(original,quantized){
  const a=readGlb(original),b=readGlb(quantized);
  if(a.json.accessors.length!==b.json.accessors.length)throw new Error('accessor count changed');
  let worst=0;
  a.json.accessors.forEach((x,i)=>{
    const y=b.json.accessors[i];if(x.count!==y.count||x.type!==y.type)throw new Error(`accessor ${i}: shape changed`);
    if(x.bufferView===undefined)return;
    const ra=decoder(a.json,a.bin,x),rb=decoder(b.json,b.bin,y),n=COUNT[x.type],limit=y.componentType===x.componentType?0:TOLERANCE[y.componentType];
    if(limit===undefined)throw new Error(`accessor ${i}: unexpected type ${y.componentType}`);
    for(let e=0;e<x.count;e++)for(let c=0;c<n;c++){const d=Math.abs(ra(e,c)-rb(e,c));
      if(!(d<=limit))throw new Error(`accessor ${i}: value ${e}.${c} off by ${d}`);if(d>worst)worst=d;}
  });
  const strip=j=>JSON.stringify({...j,accessors:j.accessors.map(({bufferView,byteOffset,componentType,normalized,min,max,...rest})=>rest),
    images:j.images?.map(({bufferView,...rest})=>rest),bufferViews:undefined,buffers:undefined,extensionsUsed:undefined,extensionsRequired:undefined});
  if(strip(a.json)!==strip(b.json))throw new Error('scene, mesh or material data changed');
  return worst;
}

/** Quantizes every HD gun model under <root>/models/arsenal-hd and updates the manifest's byte sizes. */
export function quantizeModels(root){
  const dir=join(root,'models','arsenal-hd');if(!existsSync(dir))return {files:0,before:0,after:0};
  const manifestPath=join(dir,'manifest.json'),manifest=existsSync(manifestPath)?JSON.parse(readFileSync(manifestPath,'utf8')):null;
  let files=0,before=0,after=0;const sizes=new Map();
  for(const name of readdirSync(dir).filter(n=>n.endsWith('.glb')).sort()){
    const path=join(dir,name),glb=readFileSync(path),q=quantizeGlb(glb);verifyQuantized(glb,q);
    writeFileSync(path,q);files++;before+=glb.length;after+=q.length;sizes.set(name,q.length);
  }
  if(manifest?.guns){for(const gun of Object.values(manifest.guns))if(gun.files?.every(f=>sizes.has(f)))gun.bytes=gun.files.reduce((s,f)=>s+sizes.get(f),0);
    writeFileSync(manifestPath,JSON.stringify(manifest,null,1)+'\n');}
  return {files,before,after};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {files,before,after}=quantizeModels(process.argv[2]??'dist-client');
  console.log(`quantize-models: ${files} HD gun models, ${(before/1048576).toFixed(1)} MiB -> ${(after/1048576).toFixed(1)} MiB`);
}

// VWE 5.1: the FORM STUDY rifles (Ash and Slate) carry the same six 1024 px images inside each GLB,
// so the game downloaded 3.5 MB twice at startup and put the same images on the GPU twice.
// In the build output each image moves out of its GLB into models/form-study/textures/<hash>.<ext>,
// named after its bytes, and the GLB points at that file instead. Equal images become one file;
// the game's loader (src/engine/rendering/sharedTextures.ts) then fetches and uploads it once.
// The image bytes are copied unchanged, so nothing on screen changes. Every rewritten GLB is read
// back here and checked: the same JSON apart from the image fields, the same geometry bytes, and
// every image file holding the bytes that were inside. The models in public/ are not changed.
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readGlb,writeGlb} from './quantize-models.mjs';

const EXTENSION={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
export const TEXTURE_DIR='textures';
/** Extensions whose data lives in buffer views this script does not follow. */
const UNSUPPORTED=['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_meshopt_compression','EXT_mesh_gpu_instancing'];
/** Material slots holding colour (sRGB); every other slot holds plain data. */
const COLOUR_SLOTS=new Set(['baseColorTexture','emissiveTexture','diffuseTexture','specularGlossinessTexture']);

const viewBytes=(json,bin,index)=>{const v=json.bufferViews[index],at=v.byteOffset??0;return bin.subarray(at,at+v.byteLength);};
export const imageName=(bytes,mimeType)=>{
  const extension=EXTENSION[mimeType];if(!extension)throw new Error(`share-textures: unsupported image type ${mimeType}`);
  return `${createHash('sha256').update(bytes).digest('hex').slice(0,24)}.${extension}`;
};

/** For each image index, whether materials use it as colour, as data, or both. */
function imageRoles(json){
  const roles=new Map(),note=(info,slot)=>{if(!info||info.index===undefined)return;const source=json.textures?.[info.index]?.source;if(source===undefined)return;
    const set=roles.get(source)??new Set();set.add(COLOUR_SLOTS.has(slot)?'colour':'data');roles.set(source,set);};
  const visit=(object,slot)=>{if(!object||typeof object!=='object')return;
    if(Array.isArray(object)){for(const item of object)visit(item,slot);return;}
    for(const [key,value] of Object.entries(object)){if(key.endsWith('Texture'))note(value,key);visit(value,key);}};
  for(const material of json.materials??[])visit(material,'');
  return roles;
}

/** Moves every embedded image out of a GLB. Returns the new GLB, its images and each image's role. */
export function externalizeImages(buf){
  const {json,bin}=readGlb(buf);
  const embedded=(json.images??[]).map((image,i)=>({image,i})).filter(({image})=>image.bufferView!==undefined);
  if(!embedded.length)return {glb:buf,images:[]};
  for(const name of UNSUPPORTED)if(json.extensionsUsed?.includes(name))throw new Error(`share-textures: ${name} is not supported`);
  const roles=imageRoles(json),dropped=new Set(),images=[];
  for(const {image,i} of embedded){
    const bytes=Buffer.from(viewBytes(json,bin,image.bufferView)),name=imageName(bytes,image.mimeType);
    dropped.add(image.bufferView);delete image.bufferView;image.uri=`${TEXTURE_DIR}/${name}`;
    images.push({name,bytes,roles:[...(roles.get(i)??[])]});
  }
  for(const accessor of json.accessors??[])
    for(const view of [accessor.bufferView,accessor.sparse?.indices?.bufferView,accessor.sparse?.values?.bufferView])
      if(view!==undefined&&dropped.has(view))throw new Error('share-textures: an image buffer view is also used by an accessor');
  // Copy the remaining views in order, 4-byte aligned, and renumber every reference.
  const renumber=new Map(),views=[],parts=[];let at=0;
  json.bufferViews.forEach((view,i)=>{
    if(dropped.has(i))return;
    const pad=(4-at%4)%4;if(pad){parts.push(Buffer.alloc(pad));at+=pad;}
    parts.push(viewBytes(json,bin,i));renumber.set(i,views.length);views.push({...view,byteOffset:at});at+=view.byteLength;
  });
  json.bufferViews=views;
  for(const accessor of json.accessors??[]){
    if(accessor.bufferView!==undefined)accessor.bufferView=renumber.get(accessor.bufferView);
    if(accessor.sparse){accessor.sparse.indices.bufferView=renumber.get(accessor.sparse.indices.bufferView);accessor.sparse.values.bufferView=renumber.get(accessor.sparse.values.bufferView);}
  }
  const out=Buffer.concat(parts);json.buffers[0].byteLength=out.length;
  return {glb:writeGlb(json,out),images};
}

/** Reads a rewritten GLB back: same JSON apart from images and views, same accessor bytes, image files intact. */
export function verifyExternalized(original,shared,files){
  const a=readGlb(original),b=readGlb(shared);
  const unviewed=accessor=>({...accessor,bufferView:undefined,sparse:accessor.sparse&&{...accessor.sparse,
    indices:{...accessor.sparse.indices,bufferView:undefined},values:{...accessor.sparse.values,bufferView:undefined}}});
  const strip=json=>JSON.stringify({...json,images:undefined,bufferViews:undefined,buffers:undefined,accessors:json.accessors?.map(unviewed)});
  if(strip(a.json)!==strip(b.json))throw new Error('share-textures: the GLB changed beyond its images');
  (a.json.accessors??[]).forEach((accessor,i)=>{
    if(accessor.bufferView===undefined)return;
    const left=viewBytes(a.json,a.bin,accessor.bufferView),right=viewBytes(b.json,b.bin,b.json.accessors[i].bufferView);
    if(!left.equals(right))throw new Error(`share-textures: accessor ${i} changed`);
  });
  (a.json.images??[]).forEach((image,i)=>{
    const after=b.json.images[i];
    if(image.bufferView===undefined){if(JSON.stringify(image)!==JSON.stringify(after))throw new Error(`share-textures: image ${i} changed`);return;}
    const bytes=viewBytes(a.json,a.bin,image.bufferView),file=files.get(after.uri);
    if(!file||!file.equals(bytes)||after.mimeType!==image.mimeType)throw new Error(`share-textures: image ${i} does not match ${after.uri}`);
  });
}

/** Rewrites every GLB under <root>/models/form-study. One image is never used as colour in one model and data in another. */
export function shareTextures(root){
  const dir=join(root,'models','form-study');if(!existsSync(dir))return {files:0,images:0,before:0,after:0};
  const names=readdirSync(dir).filter(n=>n.endsWith('.glb')).sort(),files=new Map(),roles=new Map();
  let before=0,after=0,embedded=0;
  const results=names.map(name=>{
    const path=join(dir,name),glb=readFileSync(path),result=externalizeImages(glb);
    for(const image of result.images){
      embedded+=image.bytes.length;files.set(`${TEXTURE_DIR}/${image.name}`,image.bytes);
      const set=roles.get(image.name)??new Set();for(const role of image.roles)set.add(role);roles.set(image.name,set);
    }
    return {path,glb,result};
  });
  for(const [name,set] of roles)if(set.size>1)throw new Error(`share-textures: ${name} is used as colour and as data`);
  if(files.size)mkdirSync(join(dir,TEXTURE_DIR),{recursive:true});
  for(const [uri,bytes] of files){writeFileSync(join(dir,uri),bytes);after+=bytes.length;}
  for(const {path,glb,result} of results){
    verifyExternalized(glb,result.glb,files);writeFileSync(path,result.glb);
    before+=glb.length;after+=result.glb.length;
  }
  return {files:names.length,images:files.size,embedded,before,after};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {files,images,embedded,before,after}=shareTextures(process.argv[2]??'dist-client');
  const mb=n=>(n/1048576).toFixed(2);
  console.log(`share-textures: ${files} models, ${images} shared images (${mb(embedded)} MiB embedded), ${mb(before)} MiB -> ${mb(after)} MiB`);
}

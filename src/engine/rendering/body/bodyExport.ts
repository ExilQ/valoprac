import {Matrix4,Quaternion,Vector3,type BufferGeometry} from 'three';
import {BODY_BONES} from './bodyRig';

/**
 * 13.12 the close-up body as a binary glTF (.glb) for the Unreal Engine build: the skinned mesh with its
 * atlas coordinates and tangents, the rest skeleton (22 joints under one root, metres, +Y up, as glTF
 * expects) and a PBR material with the baked colour, normal and occlusion/roughness/metalness maps.
 * Unreal's glTF import (Interchange) reads all of it; the maps follow glTF's own conventions, so it
 * converts the normal map to its own green-down layout by itself. Written by the bake next to the
 * Unreal project's source assets; nothing here ships to the browser.
 */
export interface BodyGlbMaps {
  /** PNG files: colour (sRGB), tangent-space normal in glTF layout (see gltfNormalMap), and occlusion/roughness/metalness. */
  albedo:Uint8Array;normal:Uint8Array;orm:Uint8Array;
}

/** The game's normal maps point green along +v (down the image); glTF's along -v. Flips green in place. */
export function gltfNormalMap(rgb:Uint8Array){for(let i=1;i<rgb.length;i+=3)rgb[i]=255-rgb[i];return rgb;}

export function encodeBodyGlb(geometry:BufferGeometry,rest:readonly Matrix4[],maps:BodyGlbMaps):Uint8Array {
  const position=geometry.getAttribute('position').array as Float32Array,n=position.length/3;
  const normal=geometry.getAttribute('normal').array as Float32Array,uv=geometry.getAttribute('bodyUv').array as Float32Array;
  // With green flipped the bitangent turns round too, so the handedness flips.
  const tangent=Float32Array.from(geometry.getAttribute('bodyTangent').array as Float32Array,(v,i)=>i%4===3?-v:v);
  const joints=geometry.getAttribute('skinIndex').array as Uint8Array,weights=geometry.getAttribute('skinWeight').array as Uint8Array;
  const indices=Uint32Array.from(geometry.index!.array);
  const chunks:Uint8Array[]=[];let length=0;
  const views:Record<string,unknown>[]=[];
  const view=(bytes:Uint8Array,target?:number)=>{
    const pad=(4-length%4)%4;if(pad){chunks.push(new Uint8Array(pad));length+=pad;}
    views.push({buffer:0,byteOffset:length,byteLength:bytes.byteLength,...(target?{target}:{})});chunks.push(bytes);length+=bytes.byteLength;return views.length-1;
  };
  const bytes=(a:ArrayBufferView)=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
  const accessors:Record<string,unknown>[]=[];
  const accessor=(data:ArrayBufferView,componentType:number,count:number,type:string,extra:Record<string,unknown>={},target?:number)=>{
    accessors.push({bufferView:view(bytes(data),target),componentType,count,type,...extra});return accessors.length-1;
  };
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<n;i++)for(let k=0;k<3;k++){min[k]=Math.min(min[k],position[i*3+k]);max[k]=Math.max(max[k],position[i*3+k]);}
  const FLOAT=5126,UBYTE=5121,UINT=5125,ARRAY=34962,ELEMENTS=34963;
  const attributes={
    POSITION:accessor(position,FLOAT,n,'VEC3',{min,max},ARRAY),NORMAL:accessor(normal,FLOAT,n,'VEC3',{},ARRAY),
    TANGENT:accessor(tangent,FLOAT,n,'VEC4',{},ARRAY),TEXCOORD_0:accessor(uv,FLOAT,n,'VEC2',{},ARRAY),
    JOINTS_0:accessor(joints,UBYTE,n,'VEC4',{},ARRAY),WEIGHTS_0:accessor(weights,UBYTE,n,'VEC4',{normalized:true},ARRAY),
  };
  const index=accessor(indices,UINT,indices.length,'SCALAR',{},ELEMENTS);
  const inverse=new Float32Array(rest.length*16);rest.forEach((m,i)=>inverse.set(m.clone().invert().elements,i*16));
  const inverseBind=accessor(inverse,FLOAT,rest.length,'MAT4');
  const images=[maps.albedo,maps.normal,maps.orm].map((png,i)=>({name:['albedo','normal','orm'][i],mimeType:'image/png',bufferView:view(png)}));
  const t=new Vector3(),q=new Quaternion(),s=new Vector3();
  const jointNodes=rest.map((m,i)=>{m.decompose(t,q,s);
    return {name:BODY_BONES[i],translation:t.toArray(),rotation:q.toArray(),scale:s.toArray()};});
  const root=1+rest.length;
  const json={
    asset:{version:'2.0',generator:'VALOPRAC body bake'},scene:0,scenes:[{name:'FieldAgent',nodes:[0,root]}],
    nodes:[{name:'FieldAgentBody',mesh:0,skin:0},...jointNodes,{name:'FieldAgentRoot',children:rest.map((_,i)=>1+i)}],
    meshes:[{name:'FieldAgentBody',primitives:[{attributes,indices:index,material:0,mode:4}]}],
    skins:[{name:'FieldAgentSkeleton',inverseBindMatrices:inverseBind,joints:rest.map((_,i)=>1+i),skeleton:root}],
    materials:[{name:'FieldAgent',pbrMetallicRoughness:{baseColorTexture:{index:0},metallicRoughnessTexture:{index:2},metallicFactor:1,roughnessFactor:1},
      normalTexture:{index:1},occlusionTexture:{index:2}}],
    samplers:[{magFilter:9729,minFilter:9987,wrapS:33071,wrapT:33071}],
    textures:[0,1,2].map(source=>({sampler:0,source})),images,
    accessors,bufferViews:views,buffers:[{byteLength:0}],
  };
  const pad=(4-length%4)%4;if(pad){chunks.push(new Uint8Array(pad));length+=pad;}
  json.buffers[0].byteLength=length;
  let text=new TextEncoder().encode(JSON.stringify(json));
  const textPad=(4-text.byteLength%4)%4;if(textPad){const padded=new Uint8Array(text.byteLength+textPad).fill(0x20);padded.set(text);text=padded;}
  const out=new Uint8Array(12+8+text.byteLength+8+length),dv=new DataView(out.buffer);
  dv.setUint32(0,0x46546c67,true);dv.setUint32(4,2,true);dv.setUint32(8,out.byteLength,true);
  dv.setUint32(12,text.byteLength,true);dv.setUint32(16,0x4e4f534a,true);out.set(text,20);
  let at=20+text.byteLength;dv.setUint32(at,length,true);dv.setUint32(at+4,0x004e4942,true);at+=8;
  for(const c of chunks){out.set(c,at);at+=c.byteLength;}
  return out;
}

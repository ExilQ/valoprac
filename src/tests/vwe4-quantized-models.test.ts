import {describe,expect,it} from 'vitest';
import {shipped} from './liteAssets';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {mkdtempSync,mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareHdGun} from '../engine/rendering/HdGunModels';
// @ts-expect-error plain build script without type declarations
import {quantizeGlb,quantizeModels,readGlb,verifyQuantized} from '../../scripts/quantize-models.mjs';
// @ts-expect-error plain build script without type declarations
import {acmr,optimizeMesh} from '../../scripts/vertex-order.mjs';

// VWE 4: the build stores HD gun normals and wear frames as 16-bit integers (KHR_mesh_quantization).
const DIR='public/models/arsenal-hd/';
const SHIPPED=shipped(DIR+'classic.glb');
const source=SHIPPED?readFileSync(DIR+'classic.glb'):Buffer.alloc(0);
const parse=(b:Buffer)=>new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer,'');
const parts=(gltf:{scene:T.Object3D})=>{const out=new Map<string,T.BufferGeometry>();gltf.scene.traverse(o=>{if((o as T.Mesh).isMesh)out.set(o.name,(o as T.Mesh).geometry);});return out;};
type Attr=T.BufferAttribute|T.InterleavedBufferAttribute;
const pairings=new WeakMap<T.BufferGeometry,Int32Array>();
/** For each triangle of `q`, the triangle of `g` with the same corner positions in the same order. */
const pairing=(g:T.BufferGeometry,q:T.BufferGeometry)=>{
  let out=pairings.get(q);if(out)return out;
  const key=(x:T.BufferGeometry,t:number)=>{const p=x.getAttribute('position'),i=x.index!;let k='';
    for(let c=0;c<3;c++){const v=i.getX(t*3+c);k+=p.getX(v)+','+p.getY(v)+','+p.getZ(v)+';';}return k;};
  const open=new Map<string,number[]>();
  for(let t=0;t<g.index!.count/3;t++){const k=key(g,t),list=open.get(k);if(list)list.push(t);else open.set(k,[t]);}
  out=new Int32Array(q.index!.count/3).fill(-1);
  for(let t=0;t<out.length;t++){const list=open.get(key(q,t));if(list?.length)out[t]=list.pop()!;}
  pairings.set(q,out);return out;
};
/** Largest difference of attribute `key` over matching triangles (Infinity when a triangle has no match). */
const largest=(g:T.BufferGeometry,q:T.BufferGeometry,key:string)=>{
  const pair=pairing(g,q),a=g.getAttribute(key) as Attr,b=q.getAttribute(key) as Attr;let worst=0;
  for(let t=0;t<pair.length;t++){const o=pair[t];if(o<0)return Infinity;
    for(let c=0;c<3;c++){const va=g.index!.getX(o*3+c),vb=q.index!.getX(t*3+c);
      for(let e=0;e<a.itemSize;e++){const d=Math.abs(a.getComponent(va,e)-b.getComponent(vb,e));if(d>worst)worst=d;}}}
  return worst;
};

describe.skipIf(!SHIPPED)('VWE 4 quantized HD gun models',{timeout:60000},()=>{
  const quantized:Buffer=SHIPPED?quantizeGlb(source):Buffer.alloc(0);
  it('is smaller and decodes within half a 16-bit step of the original',()=>{
    expect(quantized.length).toBeLessThan(source.length*.9);
    const worst=verifyQuantized(source,quantized);expect(worst).toBeGreaterThan(0);expect(worst).toBeLessThanOrEqual(.5/32767+1e-7);
    const {json}=readGlb(quantized);expect(json.extensionsRequired).toContain('KHR_mesh_quantization');
  });
  it('three loads it: the same triangles, positions and UVs exact, the rest within half a 16-bit step',async()=>{
    const [a,b]=await Promise.all([parse(source),parse(quantized)]),pa=parts(a),pb=parts(b);
    expect([...pb.keys()]).toEqual([...pa.keys()]);
    for(const [name,g] of pa){const q=pb.get(name)!;
      expect(q.index!.count).toBe(g.index!.count);expect(q.getAttribute('position').count).toBe(g.getAttribute('position').count);
      for(const key of ['position','uv'])expect(largest(g,q,key),`${name} ${key}`).toBe(0);
      expect(q.getAttribute('normal').normalized).toBe(true);
      for(const key of ['normal','_occlusion'])expect(largest(g,q,key),`${name} ${key}`).toBeLessThanOrEqual(.5/32767+1e-7);
      for(const key of ['_wearlo','_wearhi'])expect(largest(g,q,key),`${name} ${key}`).toBeLessThanOrEqual(.5/65535+1e-7);
      // VWE 4.2: occlusion shares the normals' GPU buffer.
      expect((q.getAttribute('_occlusion') as T.InterleavedBufferAttribute).data).toBe((q.getAttribute('normal') as T.InterleavedBufferAttribute).data);
    }
  });
  it('VWE 4.2: triangles come in GPU-cache order and vertices in the order they are first used',()=>{
    const {json,bin}=readGlb(source),p=json.meshes[0].primitives[0],x=json.accessors[p.indices],v=json.bufferViews[x.bufferView];
    const at=bin.byteOffset+(v.byteOffset??0)+(x.byteOffset??0),Kind=x.componentType===5123?Uint16Array:Uint32Array;
    const indices=new Kind(bin.buffer.slice(at,at+x.count*Kind.BYTES_PER_ELEMENT)),r=optimizeMesh(indices,json.accessors[p.attributes.POSITION].count);
    expect(acmr(r.indices)).toBeLessThan(acmr(indices));
    let seen=-1;for(const i of r.indices){expect(i).toBeLessThanOrEqual(seen+1);seen=Math.max(seen,i);}
    const tri=(list:ArrayLike<number>,src:ArrayLike<number>|null,t:number)=>[0,1,2].map(c=>src?src[list[t*3+c]]:list[t*3+c]).join();
    const before=new Set(Array.from({length:indices.length/3},(_,t)=>tri(indices,null,t)));
    for(let t=0;t<r.indices.length/3;t++)expect(before.has(tri(r.indices,r.source,t))).toBe(true);
  });
  it('the game takes the quantized model like the original',async()=>{
    const a=prepareHdGun('classic',[await parse(source)])!,b=prepareHdGun('classic',[await parse(quantized)])!;
    expect(b.total).toBe(a.total);expect(b.triangles).toBe(a.triangles);expect([...b.parts.keys()]).toEqual([...a.parts.keys()]);
    for(const [i,g] of b.parts){expect(g.getAttribute('wearLo')).toBeTruthy();expect(g.getAttribute('hdAo')).toBeTruthy();
      expect(largest(a.parts.get(i)!,g,'wearHi')).toBeLessThanOrEqual(.5/65535+1e-7);expect(largest(a.parts.get(i)!,g,'hdAo')).toBeLessThanOrEqual(.5/32767+1e-7);}
  });
  it('a second pass changes nothing, and embedded pictures pass through byte for byte',()=>{
    expect(verifyQuantized(quantized,quantizeGlb(quantized))).toBe(0);
    const ash=readFileSync('public/models/form-study/Ash.glb'),copy:Buffer=quantizeGlb(ash),a=readGlb(ash),b=readGlb(copy);
    expect(verifyQuantized(ash,copy)).toBeLessThanOrEqual(.5/32767+1e-7);
    const pictures=(g:{json:{images?:{bufferView:number}[];bufferViews:{byteOffset?:number;byteLength:number}[]};bin:Buffer})=>(g.json.images??[])
      .map(i=>{const v=g.json.bufferViews[i.bufferView],at=v.byteOffset??0;return g.bin.subarray(at,at+v.byteLength).toString('base64');});
    expect(pictures(a).length).toBeGreaterThan(0);expect(pictures(b)).toEqual(pictures(a));
  });
  it('rejects a copy that drifted',()=>{
    const bad=Buffer.from(quantized),{json}=readGlb(bad),normal=json.meshes[0].primitives[0].attributes.NORMAL;
    const view=json.bufferViews[json.accessors[normal].bufferView],at=20+bad.readUInt32LE(12)+8+view.byteOffset;
    bad.writeInt16LE(bad.readInt16LE(at)>0?-32767:32767,at);
    expect(()=>verifyQuantized(source,bad)).toThrow(/off by/);
  });
  it('the build step quantizes the build output only and keeps the manifest sizes true',()=>{
    const root=mkdtempSync(join(tmpdir(),'quantize-')),dir=join(root,'models','arsenal-hd');mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'classic.glb'),source);
    writeFileSync(join(dir,'manifest.json'),JSON.stringify({guns:{classic:{files:['classic.glb'],bytes:source.length,parts:11,triangles:1}}}));
    const result=quantizeModels(root);expect(result.files).toBe(1);
    const written=statSync(join(dir,'classic.glb')).size,manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
    expect(written).toBe(quantized.length);expect(manifest.guns.classic.bytes).toBe(written);
    expect(readFileSync(DIR+'classic.glb').equals(source)).toBe(true);
  });
});

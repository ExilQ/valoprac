import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {mkdtempSync,mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareHdGun} from '../engine/rendering/HdGunModels';
// @ts-expect-error plain build script without type declarations
import {quantizeGlb,quantizeModels,readGlb,verifyQuantized} from '../../scripts/quantize-models.mjs';

// VWE 4: the build stores HD gun normals and wear frames as 16-bit integers (KHR_mesh_quantization).
const DIR='public/models/arsenal-hd/';
const source=readFileSync(DIR+'classic.glb');
const parse=(b:Buffer)=>new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer,'');
const parts=(gltf:{scene:T.Object3D})=>{const out=new Map<string,T.BufferGeometry>();gltf.scene.traverse(o=>{if((o as T.Mesh).isMesh)out.set(o.name,(o as T.Mesh).geometry);});return out;};
const largest=(a:T.BufferAttribute|T.InterleavedBufferAttribute,b:T.BufferAttribute|T.InterleavedBufferAttribute)=>{
  let worst=0;for(let i=0;i<a.count;i++)for(let c=0;c<a.itemSize;c++)worst=Math.max(worst,Math.abs(a.getComponent(i,c)-b.getComponent(i,c)));return worst;};

describe('VWE 4 quantized HD gun models',()=>{
  const quantized:Buffer=quantizeGlb(source);
  it('is smaller and decodes within half a 16-bit step of the original',()=>{
    expect(quantized.length).toBeLessThan(source.length*.9);
    const worst=verifyQuantized(source,quantized);expect(worst).toBeGreaterThan(0);expect(worst).toBeLessThanOrEqual(.5/32767+1e-7);
    const {json}=readGlb(quantized);expect(json.extensionsRequired).toContain('KHR_mesh_quantization');
  });
  it('three loads it: positions, UVs, occlusion and indices exact, normals and wear frames within tolerance',async()=>{
    const [a,b]=await Promise.all([parse(source),parse(quantized)]),pa=parts(a),pb=parts(b);
    expect([...pb.keys()]).toEqual([...pa.keys()]);
    for(const [name,g] of pa){const q=pb.get(name)!;
      expect(Array.from(q.index!.array)).toEqual(Array.from(g.index!.array));
      for(const key of ['position','uv','_occlusion'])expect(largest(g.getAttribute(key),q.getAttribute(key)),`${name} ${key}`).toBe(0);
      expect(q.getAttribute('normal').normalized).toBe(true);
      expect(largest(g.getAttribute('normal'),q.getAttribute('normal'))).toBeLessThanOrEqual(.5/32767+1e-7);
      for(const key of ['_wearlo','_wearhi'])expect(largest(g.getAttribute(key),q.getAttribute(key)),`${name} ${key}`).toBeLessThanOrEqual(.5/65535+1e-7);
    }
  });
  it('the game takes the quantized model like the original',async()=>{
    const a=prepareHdGun('classic',[await parse(source)])!,b=prepareHdGun('classic',[await parse(quantized)])!;
    expect(b.total).toBe(a.total);expect(b.triangles).toBe(a.triangles);expect([...b.parts.keys()]).toEqual([...a.parts.keys()]);
    for(const [i,g] of b.parts){expect(g.getAttribute('wearLo')).toBeTruthy();expect(g.getAttribute('hdAo')).toBeTruthy();
      expect(largest(a.parts.get(i)!.getAttribute('wearHi'),g.getAttribute('wearHi'))).toBeLessThanOrEqual(.5/65535+1e-7);}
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

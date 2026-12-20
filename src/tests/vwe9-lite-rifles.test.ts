import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {readFileSync} from 'node:fs';
import {shipped} from './liteAssets';
import {FORM_STUDY,FORM_STUDY_LITE_WAIT_MS,clearFormStudy,createFormStudyVisual,loadFormStudy,parseFormStudyLite,prepareFormStudy} from '../engine/rendering/FormStudyModels';
import type {FormStudyId,FormStudyTemplate} from '../engine/rendering/FormStudyModels';

/** VWE 9.2: the lighter FORM STUDY rifles (scripts/form-study-lite.mjs) that Minimum and Low draw. */
const glbPath=(id:FormStudyId)=>`public/${FORM_STUDY[id].file}`,litePath=(id:FormStudyId)=>glbPath(id).replace(/\.glb$/,'.lite.bin');
const arrayBuffer=(b:Buffer)=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;

/** The shipped GLB with its images left out (no image decoder here). */
function stripped(id:FormStudyId){
  const bytes=readFileSync(glbPath(id)),jsonLength=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+jsonLength).toString());
  for(const m of json.materials??[]){delete m.normalTexture;delete m.occlusionTexture;delete m.emissiveTexture;
    if(m.pbrMetallicRoughness){delete m.pbrMetallicRoughness.baseColorTexture;delete m.pbrMetallicRoughness.metallicRoughnessTexture;}}
  delete json.images;delete json.textures;delete json.samplers;
  let text=Buffer.from(JSON.stringify(json));while(text.length%4)text=Buffer.concat([text,Buffer.from(' ')]);
  const rest=bytes.subarray(20+jsonLength),head=Buffer.alloc(20);head.write('glTF',0);head.writeUInt32LE(2,4);head.writeUInt32LE(20+text.length+rest.length,8);
  head.writeUInt32LE(text.length,12);head.write('JSON',16);
  return arrayBuffer(Buffer.concat([head,text,rest]));
}
const parse=(id:FormStudyId)=>new Promise<{scene:T.Object3D;animations:T.AnimationClip[]}>((resolve,reject)=>new GLTFLoader().parse(stripped(id),'',resolve as never,reject));
const triangles=(parts:{geometry:T.BufferGeometry}[])=>parts.reduce((s,p)=>s+p.geometry.index!.count/3,0);
const box=(parts:{geometry:T.BufferGeometry}[])=>{const b=new T.Box3();for(const p of parts){p.geometry.computeBoundingBox();b.union(p.geometry.boundingBox!);}return b;};

describe('lite rifle file',()=>{
  const file=(meshes:{vertices:number;full:number;lite:number[]}[])=>{
    const bytes:number[]=[...'VLOD'].map(c=>c.charCodeAt(0));
    const u32=(v:number)=>bytes.push(v&255,v>>8&255,v>>16&255,v>>>24);u32(1);u32(meshes.length);
    for(const m of meshes){u32(m.vertices);u32(m.full);u32(m.lite.length);for(const i of m.lite)bytes.push(i&255,i>>8&255);
      while(bytes.length%4)bytes.push(0);}return new Uint8Array(bytes).buffer;};
  it('reads u16 lists padded to 4 bytes',()=>{
    const out=parseFormStudyLite(file([{vertices:4,full:6,lite:[0,1,2]},{vertices:3,full:3,lite:[0,1,2]}]));
    expect(out?.map(m=>[...m.indices])).toEqual([[0,1,2],[0,1,2]]);expect(out?.[0].fullIndices).toBe(6);
  });
  it('rejects a wrong tag, an index past the vertices or a cut file',()=>{
    const good=file([{vertices:4,full:6,lite:[0,1,2]}]);
    const tag=new Uint8Array(good.slice(0));tag[0]=88;expect(parseFormStudyLite(tag.buffer)).toBeNull();
    expect(parseFormStudyLite(file([{vertices:2,full:6,lite:[0,1,2]}]))).toBeNull();
    expect(parseFormStudyLite(good.slice(0,good.byteLength-4))).toBeNull();
  });
});

const SHIPPED=shipped(glbPath('rifleA'))&&shipped(litePath('rifleA'));
const full={} as Record<FormStudyId,FormStudyTemplate>,lite={} as Record<FormStudyId,FormStudyTemplate>;
beforeAll(async()=>{if(!SHIPPED)return;for(const id of ['rifleA','rifleB'] as const){
  full[id]=prepareFormStudy(id,await parse(id));
  lite[id]=prepareFormStudy(id,await parse(id),parseFormStudyLite(arrayBuffer(readFileSync(litePath(id)))));}},60000);
afterAll(()=>clearFormStudy());

describe.skipIf(!SHIPPED)('lighter FORM STUDY rifles (Minimum and Low)',()=>{
  it('keep about a third of the triangles, every surface and the magazine',()=>{
    for(const id of ['rifleA','rifleB'] as const){const t=lite[id],parts=t.liteParts!;
      expect(full[id].liteParts).toBeUndefined();expect(parts).toBeDefined();
      const ratio=triangles(parts)/triangles(t.parts);expect(ratio).toBeGreaterThan(.25);expect(ratio).toBeLessThan(.4);
      expect(new Set(parts.map(p=>p.material.name))).toEqual(new Set(t.parts.map(p=>p.material.name)));
      expect(parts.some(p=>p.magazine)).toBe(true);
      expect(box(parts.filter(p=>p.magazine)).distanceToPoint(box(t.parts.filter(p=>p.magazine)).getCenter(new T.Vector3()))).toBe(0);}
  });
  it('keep the outline within 3 mm and the faces pointing outward',()=>{
    for(const id of ['rifleA','rifleB'] as const){const a=box(lite[id].parts),b=box(lite[id].liteParts!);
      for(const k of ['x','y','z'] as const){expect(Math.abs(a.min[k]-b.min[k])).toBeLessThan(.003);expect(Math.abs(a.max[k]-b.max[k])).toBeLessThan(.003);}
      for(const p of lite[id].liteParts!){const g=p.geometry,pos=g.getAttribute('position'),n=g.getAttribute('normal'),idx=g.getIndex()!;let agree=0,total=0;
        const v=[0,1,2].map(()=>new T.Vector3()),face=new T.Vector3(),vn=new T.Vector3();
        for(let i=0;i<idx.count;i+=3){v.forEach((x,k)=>x.fromBufferAttribute(pos,idx.getX(i+k)));face.subVectors(v[1],v[0]).cross(v[2].clone().sub(v[0]));
          if(face.lengthSq()<1e-14)continue;vn.set(0,0,0);for(let k=0;k<3;k++)vn.add(new T.Vector3().fromBufferAttribute(n,idx.getX(i+k)));total++;if(face.dot(vn)>0)agree++;}
        expect(agree/total,p.name).toBeGreaterThan(.93);}}
  });
  it('ignore a lite file made from another model',async()=>{
    const wrong=parseFormStudyLite(arrayBuffer(readFileSync(litePath('rifleB'))));
    expect(prepareFormStudy('rifleA',await parse('rifleA'),wrong).liteParts).toBeUndefined();
    expect(wrong).not.toBeNull();
  });
  it('swap between the full and the lite body in the view',()=>{
    const view=createFormStudyVisual(lite.rifleA,g=>g,m=>m),visible=()=>{let n=0;view.root.traverse(o=>{let q:T.Object3D|null=o;
      while(q){if(!q.visible)return;q=q.parent;}if((o as T.Mesh).isMesh&&o.name.startsWith('Ash'))n+=(o as T.Mesh).geometry.index!.count/3;});return n;};
    const before=visible();view.lite!(true);const after=visible();view.lite!(false);
    expect(after/before).toBeLessThan(.4);expect(visible()).toBe(before);
    expect(createFormStudyVisual(full.rifleA,g=>g,m=>m).lite).toBeUndefined();
  });
  it('do not hold the full rifle back while the lite file is slow',async()=>{
    clearFormStudy();const glb=stripped('rifleA');
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.endsWith('.lite.bin')?new Promise<Response>(()=>{}):
      url.endsWith('.glb')?new Response(glb.slice(0)):new Response(null,{status:404})));
    try{const start=Date.now(),t=await loadFormStudy('rifleA','/');
      expect(t?.parts.length).toBeGreaterThan(0);expect(t?.liteParts).toBeUndefined();expect(Date.now()-start).toBeLessThan(FORM_STUDY_LITE_WAIT_MS+4000);}
    finally{vi.unstubAllGlobals();clearFormStudy();}
  },15000);
});

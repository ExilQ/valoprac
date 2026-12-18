import {describe,expect,it,vi} from 'vitest';
import {shipped} from './liteAssets';
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Texture} from 'three';
import type {GLTFParser} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {sharedTextures,type SharedTextureCache} from '../engine/rendering/sharedTextures';
// @ts-expect-error plain build script without type declarations
import {externalizeImages,shareTextures,verifyExternalized} from '../../scripts/share-textures.mjs';
// @ts-expect-error plain build script without type declarations
import {readGlb} from '../../scripts/quantize-models.mjs';

// VWE 5.1: Ash and Slate keep their images in shared files, and the game loads each one once.
const DIR='public/models/form-study/';
const SHIPPED=shipped(DIR+'Ash.glb');
const ash=SHIPPED?readFileSync(DIR+'Ash.glb'):Buffer.alloc(0),slate=SHIPPED?readFileSync(DIR+'Slate.glb'):Buffer.alloc(0);
type Image={name:string;bytes:Buffer;roles:string[]};

describe.skipIf(!SHIPPED)('VWE 5.1 shared FORM STUDY textures',{timeout:60000},()=>{
  it('moves every image out of the GLB without changing anything else',()=>{
    for(const glb of [ash,slate]){
      const {glb:out,images}=externalizeImages(glb) as {glb:Buffer;images:Image[]};
      const files=new Map(images.map(i=>[`textures/${i.name}`,i.bytes]));
      expect(()=>verifyExternalized(glb,out,files)).not.toThrow();
      const {json}=readGlb(out);
      expect(json.images.every((i:{uri?:string;bufferView?:number})=>i.uri?.startsWith('textures/')&&i.bufferView===undefined)).toBe(true);
      for(const image of images)expect(image.roles.length).toBe(1);
      expect(out.length).toBeLessThan(glb.length-3_000_000);
    }
  });

  it('writes Slate\'s six images once, as the same files Ash uses',()=>{
    const root=mkdtempSync(join(tmpdir(),'vwe5-')),dir=join(root,'models','form-study');mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'Ash.glb'),ash);writeFileSync(join(dir,'Slate.glb'),slate);
    const result=shareTextures(root);
    expect(result).toMatchObject({files:2,images:8});
    expect(readdirSync(join(dir,'textures')).length).toBe(8);
    const uris=(name:string)=>new Set(readGlb(readFileSync(join(dir,name))).json.images.map((i:{uri:string})=>i.uri));
    const a=uris('Ash.glb'),s=uris('Slate.glb');
    expect(s.size).toBe(6);for(const uri of s)expect(a.has(uri)).toBe(true);
    // About 3.4 MB less to download at startup.
    expect(result.before-result.after).toBeGreaterThan(3_300_000);
  });

  it('refuses an image used as colour in one model and as data in another',()=>{
    const root=mkdtempSync(join(tmpdir(),'vwe5-')),dir=join(root,'models','form-study');mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'Ash.glb'),ash);
    // A copy of Ash whose materials use the colour images as normal maps and the other way round.
    const {json,bin}=readGlb(ash);
    for(const material of json.materials){const base=material.pbrMetallicRoughness?.baseColorTexture,normal=material.normalTexture;
      if(base&&normal){const b=base.index;base.index=normal.index;normal.index=b;}}
    const text=Buffer.from(JSON.stringify(json));const pad=Buffer.alloc((4-text.length%4)%4,0x20);
    const head=Buffer.alloc(20);head.writeUInt32LE(0x46546c67,0);head.writeUInt32LE(2,4);head.writeUInt32LE(28+text.length+pad.length+bin.length,8);
    head.writeUInt32LE(text.length+pad.length,12);head.writeUInt32LE(0x4e4f534a,16);
    const binHead=Buffer.alloc(8);binHead.writeUInt32LE(bin.length,0);binHead.writeUInt32LE(0x004e4942,4);
    writeFileSync(join(dir,'Swapped.glb'),Buffer.concat([head,text,pad,binHead,bin]));
    expect(()=>shareTextures(root)).toThrow(/colour and as data/);
  });

  it('loads one texture for the same image address in two models',async()=>{
    const cache:SharedTextureCache=new Map(),texture=new Texture();
    const parser=(path:string)=>{
      const loadTextureImage=vi.fn(async()=>texture);
      return {json:{images:[{uri:'textures/a.jpg'}],textures:[{source:0,sampler:0}],samplers:[{magFilter:9729}]},
        options:{path},textureLoader:{},loadTextureImage} as unknown as GLTFParser&{loadTextureImage:ReturnType<typeof vi.fn>};
    };
    const first=parser('/models/form-study/'),second=parser('/models/form-study/'),elsewhere=parser('/models/other/');
    const [a,b,c]=await Promise.all([first,second,elsewhere].map(p=>sharedTextures(cache)(p).loadTexture!(0)));
    expect(a).toBe(texture);expect(b).toBe(texture);expect(c).toBe(texture);
    expect(first.loadTextureImage).toHaveBeenCalledTimes(1);
    expect(second.loadTextureImage).not.toHaveBeenCalled();
    // Another folder is another address, so it loads its own.
    expect(elsewhere.loadTextureImage).toHaveBeenCalledTimes(1);
    expect(cache.size).toBe(2);
  });

  it('leaves embedded images to GLTFLoader and retries a failed image',async()=>{
    const cache:SharedTextureCache=new Map();
    const embedded={json:{images:[{bufferView:3,mimeType:'image/jpeg'}],textures:[{source:0}]},options:{path:'/'}} as unknown as GLTFParser;
    expect(sharedTextures(cache)(embedded).loadTexture!(0)).toBeNull();
    let calls=0;
    const failing={json:{images:[{uri:'t/x.jpg'}],textures:[{source:0}]},options:{path:'/'},textureLoader:{},
      loadTextureImage:async()=>{calls++;return null;}} as unknown as GLTFParser;
    await sharedTextures(cache)(failing).loadTexture!(0);await Promise.resolve();
    await sharedTextures(cache)(failing).loadTexture!(0);
    expect(calls).toBe(2);
  });
});

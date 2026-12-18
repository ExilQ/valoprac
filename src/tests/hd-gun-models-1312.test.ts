import {describe,expect,it} from 'vitest';
import {shipped} from './liteAssets';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {GUN_FINISHES,type GunFinishId} from '../config/gunFinishes';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {gunDetail,withGunDetail} from '../engine/rendering/GunDetail';
import {HD_GUN_IDS,buildGunView,tessellate,weld} from '../engine/rendering/HdGunExport';
import {HdFinishTextures,HdGunLibrary,applyHdGun,gunParts,hdMaterial,hdTextureSize,prepareHdGun,
  type HdFinishManifest,type HdGunManifest} from '../engine/rendering/HdGunModels';
import {SurfaceMaterialLibrary} from '../engine/rendering/SurfaceMaterials';

// 13.12: every gun but eXiL's two FORM STUDY rifles gets a large HD model, like the Vandal file eXiL sent.
const DIR='public/models/arsenal-hd/';
const SHIPPED=shipped(DIR+'manifest.json');
const guns=(SHIPPED?JSON.parse(readFileSync(DIR+'manifest.json','utf8')):{guns:{}}) as HdGunManifest;
const finishes=(SHIPPED?JSON.parse(readFileSync(DIR+'finishes/manifest.json','utf8')):{sizes:[],finishes:{}}) as HdFinishManifest;
const triangles=(g:T.BufferGeometry)=>(g.index?g.index.count:g.getAttribute('position').count)/3;
const glbJson=(file:string)=>{const b=readFileSync(DIR+file);return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());};
const parse=(file:string)=>{const b=readFileSync(DIR+file),ab=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
  return new GLTFLoader().parseAsync(ab,'');};

describe('13.12 HD gun models',()=>{
  it('the game models are unchanged: HD detail only applies inside withGunDetail',()=>{
    const before=gunParts(buildGunView('bucky','game')).map(p=>triangles(p.mesh.geometry));
    const hd=gunParts(buildGunView('bucky','hd')).map(p=>triangles(p.mesh.geometry));
    expect(gunDetail()).toBe('game');
    expect(gunParts(createArsenalView('bucky',g=>g,m=>m)).map(p=>triangles(p.mesh.geometry))).toEqual(before);
    expect(hd.reduce((a,b)=>a+b,0)).toBeGreaterThan(before.reduce((a,b)=>a+b,0)*8);
    expect(()=>withGunDetail('hd',()=>{throw new Error('x');})).toThrow('x');expect(gunDetail()).toBe('game');
  });
  it('HD builds have the same parts, in the same order and finishes, as the game builds',()=>{
    for(const id of HD_GUN_IDS){
      const game=gunParts(buildGunView(id,'game')),hd=gunParts(buildGunView(id,'hd'));
      expect(hd.length,id).toBe(game.length);
      hd.forEach((p,i)=>{expect((p.mesh.material as T.Material).userData.gunFinish,`${id} ${i}`).toBe((game[i].mesh.material as T.Material).userData.gunFinish);
        expect(p.replace).toBe(game[i].replace);});
    }
  },120_000);
  it.skipIf(!SHIPPED)('every gun has its model: large, dense, under the 25 MiB file limit, matching the game parts',()=>{
    let total=0;
    for(const id of HD_GUN_IDS){
      const entry=guns.guns[id];expect(entry,id).toBeDefined();
      const parts=gunParts(buildGunView(id,'game'));let named=0;
      for(const file of entry.files){
        const size=statSync(DIR+file).size;total+=size;expect(size,file).toBeLessThan(25*1048576);
        const json=glbJson(file);expect(json.scenes[0].extras).toMatchObject({gun:id,parts:parts.length});
        for(const node of json.nodes){const index=Number(/^part-(\d+)$/.exec(node.name)![1]);expect(parts[index].replace,`${id} ${node.name}`).toBe(true);named++;}
      }
      expect(named,id).toBe(parts.filter(p=>p.replace).length);
      expect(entry.triangles,id).toBeGreaterThan(80_000);
    }
    expect(total).toBeGreaterThan(150*1048576);
  },60_000);
  it.skipIf(!SHIPPED)('a loaded model swaps into a game gun in place, with baked occlusion and wear frames',async()=>{
    const template=prepareHdGun('sheriff',await Promise.all(guns.guns.sheriff.files.map(parse)))!;
    expect(template.triangles).toBe(guns.guns.sheriff.triangles);
    const surfaces=new SurfaceMaterialLibrary({quality:'high'});
    const view=buildGunView('sheriff','game'),groups=new Map<T.Mesh,T.Object3D|null>();
    for(const {mesh} of gunParts(view))groups.set(mesh,mesh.parent);
    const made:T.Material[]=[];
    const old=applyHdGun(view,template,game=>{const m=game.clone();made.push(m);return m;})!;
    expect(old.length).toBe(template.parts.size);
    expect(applyHdGun(view,template,m=>m)).toBeNull();
    for(const {mesh,replace} of gunParts(view)){
      expect(mesh.parent).toBe(groups.get(mesh));if(!replace)continue;
      const g=mesh.geometry,ao=g.getAttribute('hdAo');
      expect(g.getAttribute('wearLo')).toBeDefined();expect(g.getAttribute('wearHi')).toBeDefined();
      let low=1;for(let i=0;i<ao.count;i++){expect(ao.getX(i)).toBeGreaterThanOrEqual(0);expect(ao.getX(i)).toBeLessThanOrEqual(1);low=Math.min(low,ao.getX(i));}
      expect(low).toBeLessThan(.9);
    }
    surfaces.dispose();
  },60_000);
  it.skipIf(!SHIPPED)('a model made for another build of the gun is refused',async()=>{
    const template=prepareHdGun('sheriff',await Promise.all(guns.guns.sheriff.files.map(parse)))!;
    expect(applyHdGun(buildGunView('classic','game'),template,m=>m)).toBeNull();
  });
  it.skipIf(!SHIPPED)('finish maps exist for every finish at both sizes, with their means',()=>{
    for(const id of Object.keys(GUN_FINISHES) as GunFinishId[]){
      const stats=finishes.finishes[id]!;expect(stats,id).toBeDefined();
      expect(stats.roughnessMean).toBeGreaterThan(.5);stats.albedoMean.forEach(v=>expect(v).toBeGreaterThan(.5));
      for(const size of [1024,2048])for(const kind of ['albedo','normal','rough'])expect(existsSync(`${DIR}finishes/${id}-${kind}-${size}.jpg`),`${id} ${kind}`).toBe(true);
    }
  });
  it('HD materials keep the finish, its worn edges and colour, and add the baked occlusion',()=>{
    const surfaces=new SurfaceMaterialLibrary({quality:'high'});
    const game=gunParts(createArsenalView('bucky',g=>g,m=>m,surfaces)).map(p=>p.mesh.material as T.MeshStandardMaterial)
      .find(m=>m.userData.gunFinish==='walnut')!;
    const urls:string[]=[];const textures=new HdFinishTextures(f=>f,2048,4,u=>{urls.push(u);return new T.Texture();});
    const m=hdMaterial(game,textures,finishes);
    expect(urls).toEqual(['finishes/walnut-albedo-2048.jpg','finishes/walnut-normal-2048.jpg','finishes/walnut-rough-2048.jpg']);
    expect(m.map!.colorSpace).toBe(T.SRGBColorSpace);expect(m.normalMap!.colorSpace).toBe(T.NoColorSpace);
    expect((m as T.MeshPhysicalMaterial).clearcoat).toBe((game as T.MeshPhysicalMaterial).clearcoat);
    expect(m.userData.edgeWear).toEqual(game.userData.edgeWear);expect(m.userData.surfaceMaterialManaged).toBe(false);
    expect(m.customProgramCacheKey()).toContain('hd-gun-ao');expect(m.customProgramCacheKey()).toContain('edge-wear');
    const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>\n#include <metalnessmap_fragment>\n#include <aomap_fragment>',uniforms:{}};
    m.onBeforeCompile(shader as never,undefined as never);
    expect(shader.vertexShader).toContain('vHdAo=hdAo');expect(shader.vertexShader).toContain('wearLo');
    expect(shader.fragmentShader).toContain('indirectDiffuse*=vHdAo');expect(shader.fragmentShader).toContain('vWearLo');
    expect(m.color.r).toBeGreaterThan(0);expect(m.color.r).toBeLessThanOrEqual(1);
    surfaces.dispose();
  });
  it.skipIf(!SHIPPED)('texture quality picks the maps: Low keeps the game guns',async()=>{
    expect([hdTextureSize('low'),hdTextureSize('medium'),hdTextureSize('high'),hdTextureSize('ultra')]).toEqual([0,1024,2048,2048]);
    const fetcher=(async(url:string)=>{const path=url.replace('/base/','public/');
      return existsSync(path)?new Response(readFileSync(path)):new Response('',{status:404});}) as typeof fetch;
    const library=(q:'low'|'medium')=>new HdGunLibrary('/base/',q,1,async data=>new GLTFLoader().parseAsync(data,''),fetcher);
    expect(await library('low').load('sheriff')).toBeNull();
    const medium=library('medium');expect((await medium.load('sheriff'))?.id).toBe('sheriff');
    expect(await medium.load('rifleA')).toBeNull();
    medium.dispose();
  });
  it('tessellation keeps the surface and welds back to shared vertices',()=>{
    const g=new T.PlaneGeometry(.05,.01).toNonIndexed();
    const soup={count:6,data:{position:Array.from(g.getAttribute('position').array),normal:Array.from(g.getAttribute('normal').array),
      uv:Array.from(g.getAttribute('uv').array),wearLo:new Array(18).fill(0),wearHi:new Array(18).fill(0)}};
    const dense=tessellate(soup,.0035);let area=0;const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
    for(let i=0;i<dense.count;i+=3){a.fromArray(dense.data.position,i*3);b.fromArray(dense.data.position,i*3+3);c.fromArray(dense.data.position,i*3+6);
      area+=b.clone().sub(a).cross(c.clone().sub(a)).length()/2;
      expect(Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))).toBeLessThanOrEqual(.0035*8+1e-9);}
    expect(area).toBeCloseTo(.0005,8);expect(dense.count).toBeGreaterThan(60);
    const out=new T.BufferGeometry();out.setAttribute('position',new T.Float32BufferAttribute(dense.data.position,3));
    expect(weld(out).getAttribute('position').count).toBeLessThan(dense.count/2);
  });
});

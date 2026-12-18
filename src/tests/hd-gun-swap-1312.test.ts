import {describe,expect,it,vi} from 'vitest';
import {shipped} from './liteAssets';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {existsSync,readFileSync} from 'node:fs';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {HdFinishTextures,HdGunLibrary,gunParts} from '../engine/rendering/HdGunModels';
import {RangeRenderer} from '../engine/rendering/RangeRenderer';

// 13.0.12: an HD gun model that arrived after shader preparation (the Classic on its first draw) bumped the material
// revision, the preparation no longer matched, and the game stopped drawing: a frozen picture in the middle of a 1v1.
const fetcher=(async(url:string)=>{const path=url.replace('/base/','public/');
  return existsSync(path)?new Response(readFileSync(path)):new Response('',{status:404});}) as typeof fetch;

describe('13.0.12 HD guns swap in without stopping the game',()=>{
  it.skipIf(!shipped('public/models/arsenal-hd/classic.glb'))('preview names the parts and materials upgrade then puts on, and leaves the gun as it was',async()=>{
    const library=new HdGunLibrary('/base/','medium',1,async data=>new GLTFLoader().parseAsync(data,''),fetcher);
    expect((await library.load('classic'))?.id).toBe('classic');
    (library as unknown as {textures:HdFinishTextures}).textures=new HdFinishTextures(f=>f,1024,1,()=>new T.Texture());
    const view=createArsenalView('classic',g=>g,m=>m),before=gunParts(view).map(p=>[p.mesh.geometry,p.mesh.material]);
    const preview=library.preview('classic',view)!;expect(preview.length).toBeGreaterThan(0);
    expect(gunParts(view).map(p=>[p.mesh.geometry,p.mesh.material])).toEqual(before);
    expect(library.upgrade('classic',view)).not.toBeNull();
    for(const {mesh,geometry,material} of preview){expect(mesh.geometry).toBe(geometry);expect(mesh.material).toBe(material);}
    expect(library.preview('classic',view)).toBeNull();
    library.dispose();
  },60_000);
  it('a model that arrives during play is compiled and uploaded first, then swapped in with drawing going on',async()=>{
    const r=Object.create(RangeRenderer.prototype) as Record<string,any>;
    const material=new T.MeshStandardMaterial(),texture=new T.Texture(),getUniforms=vi.fn(),old=new T.BoxGeometry();
    const upgrade=vi.fn(()=>[old]),view={root:new T.Group()};
    Object.assign(r,{mounted:true,materialRevision:4,preparedRevision:4,needsDraw:false,visuals:{classic:view},geometries:new Set([old]),
      simpleViewmodel:{active:false},hdWarming:new Set(),weaponCamera:new T.PerspectiveCamera(),weaponScene:new T.Scene(),
      hdGuns:{upgrade,preview:()=>[{mesh:new T.Mesh(),geometry:new T.BoxGeometry(),material}],loadedTextures:async()=>[texture]},
      renderer:{compile:vi.fn(()=>new Set([material])),properties:{get:()=>({currentProgram:{isReady:()=>true,getUniforms}})},initTexture:vi.fn()}});
    expect(r.preparationReady).toBe(true);
    r.useHdGun('classic');
    expect(upgrade).not.toHaveBeenCalled();expect(r.preparationReady).toBe(true);
    await vi.waitFor(()=>expect(upgrade).toHaveBeenCalledOnce());
    expect(r.renderer.compile).toHaveBeenCalledOnce();expect(getUniforms).toHaveBeenCalled();
    expect(r.renderer.initTexture).toHaveBeenCalledWith(texture);
    expect(r.preparationReady).toBe(true);expect(r.materialRevision).toBe(5);expect(r.needsDraw).toBe(true);
    expect(r.geometries.has(old)).toBe(false);
  });
  it('before preparation finishes, the model swaps in at once and is prepared with everything else',()=>{
    const r=Object.create(RangeRenderer.prototype) as Record<string,any>,upgrade=vi.fn(()=>[]);
    Object.assign(r,{mounted:true,materialRevision:2,preparedRevision:-1,needsDraw:false,visuals:{classic:{root:new T.Group()}},geometries:new Set(),
      simpleViewmodel:{active:false},hdWarming:new Set(),hdGuns:{upgrade}});
    r.useHdGun('classic');
    expect(upgrade).toHaveBeenCalledOnce();expect(r.materialRevision).toBe(3);expect(r.preparationReady).toBe(false);
  });
  it('the primary and sidearm are built ahead, so the first switch builds nothing in the middle of play',()=>{
    const r=Object.create(RangeRenderer.prototype) as Record<string,any>,built:string[]=[];
    Object.assign(r,{mounted:true,materialRevision:1,preparedRevision:1,visuals:{},weaponCamera:new T.PerspectiveCamera(),weaponScene:new T.Scene(),
      renderer:{compile:vi.fn()},buildArsenalVisual(id:string){built.push(id);r.visuals[id]={root:new T.Group()};}});
    r.prebuildWeapons(['classic','knife','classic']);
    expect(built).toEqual(['classic']);expect(r.renderer.compile).toHaveBeenCalledOnce();
    r.prebuildWeapons(['classic']);expect(built).toEqual(['classic']);
  });
});

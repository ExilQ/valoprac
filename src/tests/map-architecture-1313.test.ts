import {describe,it,expect} from 'vitest';
import {shipped} from './liteAssets';
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import * as T from 'three';
import {TACTICAL_COURSES} from '../config/mapCourses';
import {DEFAULT_SETTINGS} from '../config/settings';
import {VISUAL_MATERIAL_IDS} from '../config/materials';
import {emptyInput} from '../engine/types';
import {levelFor} from '../engine/tactical/levels';
import {Simulation} from '../engine/simulation/Simulation';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {SurfaceMaterialLibrary} from '../engine/rendering/SurfaceMaterials';
import {BAKED_SURFACE_GPU_BUDGET,isBakedSurfaceManifest,pickBakedSet,type BakedSurfaceManifest} from '../engine/rendering/BakedSurfaces';

const SURFACES=join(process.cwd(),'public/models/surfaces');
const SHIPPED=shipped(join(SURFACES,'manifest.json'));
const manifest=(SHIPPED?JSON.parse(readFileSync(join(SURFACES,'manifest.json'),'utf8')):{sets:[]}) as BakedSurfaceManifest;

async function record(sim:Simulation){
  const recorder=new ReplayRecorder(sim);sim.running=true;
  for(let i=0;i<60;i++)sim.step(1/120,{...emptyInput(),forward:1});
  return recorder.finish()!;
}

describe('13.13 course architecture',()=>{
  it('keeps grid-1 collision for historical sessions and builds richer architecture-2 courses',()=>{
    for(const course of TACTICAL_COURSES){
      const legacy=levelFor(course.id,'grid-1')!,current=levelFor(course.id)!;
      expect(current.geometry).toBe('architecture-2');expect(current.architecture).toBeDefined();expect(legacy.architecture).toBeUndefined();
      expect(legacy.obstacles.some(o=>o.art)).toBe(false);
      expect(current.obstacles.length).toBeGreaterThan(legacy.obstacles.length*3);
      const kinds=new Set(current.obstacles.map(o=>o.art?.type));
      for(const kind of ['mass','cover','prop'])expect(kinds,course.id).toContain(kind);
      // Buildings rise to several heights instead of one flat wall height.
      expect(new Set(current.obstacles.filter(o=>o.art?.type==='mass').map(o=>o.box.max.y.toFixed(1))).size,course.id).toBeGreaterThan(1);
    }
  });
  it('builds the same architecture every time',()=>{
    const a=levelFor('split')!.obstacles.map(o=>[o.box.min.toArray(),o.box.max.toArray(),o.art?.seed]);
    const sim=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,practiceMap:'split'});
    expect(sim.mapGeometry).toBe('architecture-2');
    expect(sim.obstacles.map(o=>[o.box.min.toArray(),o.box.max.toArray(),o.art?.seed])).toEqual(a);
  });
  it('verifies replays on both geometries and binds the geometry into the replay identity',async()=>{
    const settings={...DEFAULT_SETTINGS,practiceMap:'bind' as const};
    const legacy=await record(new Simulation('free','rifleA',settings,{},undefined,undefined,undefined,'grid-1'));
    expect(legacy.header.mapGeometryVersion).toBeUndefined();
    expect((await new ReplayPlayer(legacy).verify()).passed).toBe(true);
    const current=await record(new Simulation('free','rifleA',settings));
    expect(current.header.mapGeometryVersion).toBe('architecture-2');
    expect((await new ReplayPlayer(current).verify()).passed).toBe(true);
    const stripped={...current,header:{...current.header}};delete stripped.header.mapGeometryVersion;
    // Without its geometry field the replay claims grid-1 and no longer matches its fingerprint.
    const rejected=await (async()=>{try{return !(await new ReplayPlayer(stripped).verify()).passed;}catch{return true;}})();
    expect(rejected).toBe(true);
  });
});

describe.skipIf(!SHIPPED)('13.13 baked surface maps',()=>{
  it('ships every family at 1024 and 2048 within the map asset budget',()=>{
    expect(isBakedSurfaceManifest(manifest)).toBe(true);
    for(const id of VISUAL_MATERIAL_IDS)for(const size of [1024,2048])
      expect(manifest.sets.some(s=>s.family===id&&s.pattern===null&&s.size===size),`${id} ${size}`).toBe(true);
    const files=readdirSync(SURFACES);let total=0;
    for(const set of manifest.sets)for(const f of [set.base,set.normal,set.rough])expect(existsSync(join(SURFACES,f)),f).toBe(true);
    for(const f of files){const bytes=statSync(join(SURFACES,f)).size;total+=bytes;expect(bytes,f).toBeLessThan(25*1024*1024);}
    expect(files.length).toBe(manifest.sets.length*3+1);
    expect(total).toBeLessThan(100*1024*1024);
  });
  it('picks 2048 on Ultra, 1024 on High and for patterns, and nothing below High',()=>{
    expect(pickBakedSet(manifest,'brick',undefined,'ultra')?.size).toBe(2048);
    expect(pickBakedSet(manifest,'brick',undefined,'high')?.size).toBe(1024);
    expect(pickBakedSet(manifest,'brick','industrial','ultra')?.size).toBe(1024);
    expect(pickBakedSet(manifest,'wood','industrial','ultra')).toBeUndefined();
    expect(pickBakedSet(manifest,'brick',undefined,'medium')).toBeUndefined();
  });
  it('swaps loaded sets in, keeps the procedural fallback, respects the budget and frees sets on quality change',async()=>{
    const loaded:T.Texture[]=[],urls:string[]=[];
    const load=async(url:string)=>{const t=new T.Texture();urls.push(url);loaded.push(t);return t;};
    const failing=async()=>{throw new Error('offline');};
    const lib=new SurfaceMaterialLibrary({quality:'high'}),brick=lib.material('brick'),wood=lib.material('wood');
    const procedural=brick.map;expect(procedural).toBeInstanceOf(T.DataTexture);
    lib.useBakedSurfaces(manifest,failing);await new Promise(r=>setTimeout(r,0));
    expect(brick.map).toBe(procedural);
    const ok=new SurfaceMaterialLibrary({quality:'high'}),b=ok.material('brick'),w=ok.material('wood'),painted=ok.material('stone',{surfacePattern:'squares'});
    ok.useBakedSurfaces(manifest,load,'/m/');await new Promise(r=>setTimeout(r,0));
    expect(b.map?.name).toMatch(/^VALOPRAC baked brick base 1024/);
    expect(b.map?.flipY).toBe(false);expect(b.map?.colorSpace).toBe(T.SRGBColorSpace);
    expect(b.normalMap?.colorSpace).toBe(T.NoColorSpace);expect(b.roughnessMap?.wrapS).toBe(T.RepeatWrapping);
    expect(w.map?.name).toMatch(/baked wood/);expect(painted.map?.name).toMatch(/baked stone:squares/);
    expect(ok.stats().bakedTextureBytes).toBeLessThanOrEqual(BAKED_SURFACE_GPU_BUDGET.high);
    expect(urls.every(u=>u.startsWith('/m/')&&u.includes('.webp?v='))).toBe(true);
    let disposed=0;for(const t of loaded)t.addEventListener('dispose',()=>disposed++);
    ok.setQuality('low');
    expect(b.map?.name).not.toMatch(/baked/);expect(ok.stats().bakedTextureSets).toBe(0);expect(disposed).toBe(loaded.length);
    ok.dispose();lib.dispose();void wood;
  });
  it('never loads more than the quality budget allows',async()=>{
    let requested=0;
    const load=async()=>{requested++;return new T.Texture();};
    const lib=new SurfaceMaterialLibrary({quality:'ultra'});
    for(const id of VISUAL_MATERIAL_IDS)lib.material(id);
    lib.useBakedSurfaces(manifest,load);await new Promise(r=>setTimeout(r,0));
    expect(lib.stats().bakedTextureBytes).toBeLessThanOrEqual(BAKED_SURFACE_GPU_BUDGET.ultra);
    expect(requested/3).toBe(lib.stats().bakedTextureSets);
    // Every family still gets a baked set: past the budget for 2048, the rest take 1024.
    expect(lib.stats().bakedTextureSets).toBe(VISUAL_MATERIAL_IDS.length);
    expect(lib.stats().bakedTextureBytes).toBeGreaterThan(BAKED_SURFACE_GPU_BUDGET.ultra/2);
    lib.dispose();
  });
  it('keeps only the sets that fit the lower budget when quality drops',async()=>{
    const loaded:T.Texture[]=[];
    const load=async()=>{const t=new T.Texture();loaded.push(t);return t;};
    const lib=new SurfaceMaterialLibrary({quality:'ultra'});
    for(const id of VISUAL_MATERIAL_IDS)lib.material(id);
    lib.useBakedSurfaces(manifest,load);await new Promise(r=>setTimeout(r,0));
    let disposed=0;for(const t of loaded)t.addEventListener('dispose',()=>disposed++);
    lib.setQuality('high');await new Promise(r=>setTimeout(r,0));
    expect(lib.stats().bakedTextureSets).toBeGreaterThan(0);
    expect(lib.stats().bakedTextureBytes).toBeLessThanOrEqual(BAKED_SURFACE_GPU_BUDGET.high);
    expect(disposed).toBeGreaterThan(0);
    lib.dispose();
  });
  it('moves a set kept from High up to 2048 on Ultra and frees the 1024 set once it loads',async()=>{
    const loaded:T.Texture[]=[];
    const load=async()=>{const t=new T.Texture();loaded.push(t);return t;};
    const lib=new SurfaceMaterialLibrary({quality:'high'}),brick=lib.material('brick');
    lib.useBakedSurfaces(manifest,load);await new Promise(r=>setTimeout(r,0));
    expect(brick.map?.name).toMatch(/^VALOPRAC baked brick base 1024/);
    const small=[...loaded];let disposed=0;for(const t of small)t.addEventListener('dispose',()=>disposed++);
    lib.setQuality('ultra');
    expect(brick.map?.name).toMatch(/^VALOPRAC baked brick base 1024/);
    await new Promise(r=>setTimeout(r,0));
    expect(brick.map?.name).toMatch(/^VALOPRAC baked brick base 2048/);
    expect(disposed).toBe(small.length);
    expect(lib.stats().bakedTextureSets).toBe(1);
    lib.dispose();
  });
});

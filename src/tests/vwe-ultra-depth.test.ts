import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {GRAPHICS_PRESETS,GRAPHICS_PRESETS_VWE83,upgradeUltraDepth,DEFAULT_SETTINGS} from '../config/settings';
import {SurfaceMaterialLibrary} from '../engine/rendering/SurfaceMaterials';
import type {BakedSurfaceManifest} from '../engine/rendering/BakedSurfaces';
import {PARALLAX_DEPTH_METRES,installParallaxChunks,parallaxDefine} from '../engine/rendering/ParallaxSurfaces';

const set=(family:string,size:number,height:boolean)=>({family,pattern:null,size,base:`${family}-${size}-base.webp`,normal:`${family}-${size}-normal.webp`,
  rough:`${family}-${size}-rough.webp`,...(height?{height:true}:{})});
const manifest:BakedSurfaceManifest={version:1,bytes:1,sets:[set('brick',2048,true),set('brick',1024,true),set('wood',2048,false),set('wood',1024,false)]};
const load=async()=>new T.Texture();
const pom=(m:T.Material)=>(m as T.Material&{defines?:Record<string,unknown>}).defines?.VALOPRAC_POM;

describe('VWE 8.4 Ultra depth tier',()=>{
  it('turns on ground-truth ambient occlusion on Ultra only, and moves untouched Ultra profiles once',()=>{
    expect(GRAPHICS_PRESETS.ultra.ambientOcclusion).toBe(true);
    for(const preset of ['minimum','low','medium','high'] as const)expect(GRAPHICS_PRESETS[preset].ambientOcclusion).toBe(false);
    const old={...DEFAULT_SETTINGS,...GRAPHICS_PRESETS_VWE83.ultra};
    expect(upgradeUltraDepth(old).ambientOcclusion).toBe(true);
    const custom={...old,renderScale:.8};expect(upgradeUltraDepth(custom)).toBe(custom);
    const high={...DEFAULT_SETTINGS,...GRAPHICS_PRESETS.high};expect(upgradeUltraDepth(high)).toBe(high);
  });
  it('gives parallax depth in texture units for masonry, concrete and plaster only',()=>{
    expect(parallaxDefine('brick',1.2)).toBe((PARALLAX_DEPTH_METRES.brick!/1.2).toFixed(5));
    expect(parallaxDefine('wood',1.1)).toBeNull();expect(parallaxDefine('brick',0)).toBeNull();
  });
  it('marches the baked height on Ultra when the set carries it, and nowhere else',async()=>{
    const ultra=new SurfaceMaterialLibrary({quality:'ultra'}),brick=ultra.material('brick'),wood=ultra.material('wood');
    expect(pom(brick)).toBeUndefined();
    ultra.useBakedSurfaces(manifest,load,'/m/');await new Promise(r=>setTimeout(r,0));
    expect(brick.map?.name).toMatch(/baked brick base 2048/);expect(pom(brick)).toBe(parallaxDefine('brick',1.2));
    expect(wood.map?.name).toMatch(/baked wood/);expect(pom(wood)).toBeUndefined();
    ultra.setQuality('high');await new Promise(r=>setTimeout(r,0));
    expect(brick.map?.name).toMatch(/baked brick base 1024/);expect(pom(brick)).toBeUndefined();
    ultra.dispose();
  });
  it('patches the shared chunks once, leaving shaders without the define as they were',()=>{
    installParallaxChunks();const once=T.ShaderChunk.map_fragment;installParallaxChunks();
    expect(T.ShaderChunk.map_fragment).toBe(once);
    expect(once).toContain('#ifdef VALOPRAC_POM');expect(once).toContain('texture2D( map, VALOPRAC_UV_vMapUv )');
    expect(T.ShaderChunk.normal_fragment_maps).not.toContain('texture2D( normalMap, vNormalMapUv )');
    expect(T.ShaderChunk.roughnessmap_fragment).toContain('VALOPRAC_UV_vRoughnessMapUv');
    // Without the define every macro is the plain varying.
    expect(once).toMatch(/#else\s+#define VALOPRAC_UV_vMapUv vMapUv/);
  });
});

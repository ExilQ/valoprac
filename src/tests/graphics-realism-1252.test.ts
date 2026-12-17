import {describe,expect,it,vi} from 'vitest';
import * as THREE from 'three';
import type {Obstacle} from '../engine/collision/environment';
import {bakeSkyOcclusion,patchSkyOcclusionShader,SkyOcclusion,SKY_AO_TEXEL} from '../engine/rendering/SkyOcclusion';
import {RangeRenderer} from '../engine/rendering/RangeRenderer';
import {levelFor} from '../engine/tactical/levels';

const wall=(x0:number,z0:number,x1:number,z1:number,top=4,bottom=0):Obstacle=>({box:new THREE.Box3(new THREE.Vector3(x0,bottom,z0),new THREE.Vector3(x1,top,z1)),color:0,kind:'wall'});
const sample=(bake:ReturnType<typeof bakeSkyOcclusion>,x:number,z:number,channel=0)=>{
  const [bx,bz,w,d]=bake.bounds,i=Math.min(bake.width-1,Math.floor((x-bx)/w*bake.width)),j=Math.min(bake.height-1,Math.floor((z-bz)/d*bake.height));
  return bake.data[(j*bake.width+i)*2+channel]/255;
};

describe('12.52 sky occlusion bake',()=>{
  // A long wall along x at z ∈ [0, 0.4] and a second wall meeting it at x ∈ [0, 0.4].
  const obstacles=[wall(-20,0,20,.4),wall(0,.4,.4,20)];
  const bake=bakeSkyOcclusion(obstacles,[-20,-20,40,40],{x:0,y:1,z:-1});
  it('is open far from walls, about half at a long wall base and darker in an inside corner',()=>{
    expect(sample(bake,-10,-15)).toBeGreaterThan(.95);
    const base=sample(bake,-10,-SKY_AO_TEXEL);expect(base).toBeGreaterThan(.45);expect(base).toBeLessThan(.65);
    const corner=sample(bake,.4+SKY_AO_TEXEL,.4+SKY_AO_TEXEL);expect(corner).toBeLessThan(base);
  });
  it('rises monotonically with distance from a wall',()=>{
    let previous=0;for(const z of [-.3,-1,-2,-4,-8]){const v=sample(bake,-10,z);expect(v).toBeGreaterThanOrEqual(previous-.01);previous=v;}
  });
  it('bakes where the sun reaches the floor, using the same boxes',()=>{
    // Sun from -z at 45°: the strip just behind the wall (+z side) is shaded, the far side is lit.
    expect(sample(bake,-10,3,1)).toBeLessThan(.1);
    expect(sample(bake,-10,-10,1)).toBeGreaterThan(.9);
  });
  it('fills solid footprints from their neighbours instead of leaving black texels',()=>{
    expect(sample(bake,-10,.2)).toBeGreaterThan(.3);
  });
  it('stays fast enough for map load on the largest tactical maps',()=>{
    for(const id of ['ascent','lotus','bunny'] as const){const level=levelFor(id)!;const t=performance.now();const result=bakeSkyOcclusion(level.obstacles,level.bounds,{x:-8,y:14,z:24});
      expect(performance.now()-t).toBeLessThan(1500);expect(result.meanFloor).toBeGreaterThan(.4);expect(result.meanFloor).toBeLessThan(1);}
  });
});

describe('12.52 sky occlusion materials',()=>{
  it('patches the standard shader at the AO stage and only occludes indirect light',()=>{
    const shader={vertexShader:THREE.ShaderLib.physical.vertexShader,fragmentShader:THREE.ShaderLib.physical.fragmentShader};
    expect(patchSkyOcclusionShader(shader)).toBe(true);
    expect(shader.vertexShader).toContain('vec3 skyAoWorld = ( modelMatrix * skyAoPosition ).xyz;');
    expect(shader.vertexShader).toContain('vSkyAoMeta = vec2( skyAoNormal.y, skyAoWorld.y );');
    expect(shader.fragmentShader).toContain('reflectedLight.indirectDiffuse *= skyAo * grime;');
    expect(shader.fragmentShader).toContain('computeSpecularOcclusion( skyAoDotNV, skyAo, material.roughness )');
    expect(shader.fragmentShader).not.toMatch(/\.directDiffuse \*= skyAo/);
    expect(shader.fragmentShader.indexOf('#include <aomap_fragment>')).toBeLessThan(shader.fragmentShader.indexOf('float skyAo ='));
  });
  it('toggles a define on static surfaces and leaves dynamic objects and custom shaders alone',()=>{
    const occlusion=new SkyOcclusion([wall(-2,0,2,.4)],[-4,-4,8,8],new THREE.Vector3(0,1,-1),new THREE.Color(.1,.1,.1));
    const scene=new THREE.Scene(),wallMaterial=new THREE.MeshStandardMaterial(),targetMaterial=new THREE.MeshStandardMaterial(),custom=new THREE.MeshStandardMaterial();
    custom.onBeforeCompile=()=>{};
    const target=new THREE.Group();target.add(new THREE.Mesh(new THREE.BoxGeometry(),targetMaterial));
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(),wallMaterial),new THREE.Mesh(new THREE.BoxGeometry(),custom),target);
    occlusion.apply([scene],true,new Set([target]));
    const defines=(m:THREE.Material)=>(m as THREE.Material&{defines?:Record<string,unknown>}).defines??{};
    expect('VALOPRAC_SKY_AO' in defines(wallMaterial)).toBe(true);
    expect('VALOPRAC_SKY_AO' in defines(targetMaterial)).toBe(false);
    expect('VALOPRAC_SKY_AO' in defines(custom)).toBe(false);
    occlusion.apply([scene],false);expect('VALOPRAC_SKY_AO' in defines(wallMaterial)).toBe(false);
    expect(occlusion.texture.unpackAlignment).toBe(1);
    occlusion.dispose();
  });
  it('VWE 7.2: shades floors from the baked sun channel only when asked (presets without a shadow map)',()=>{
    const shader={vertexShader:THREE.ShaderLib.physical.vertexShader,fragmentShader:THREE.ShaderLib.physical.fragmentShader};
    patchSkyOcclusionShader(shader);
    const block=shader.fragmentShader.slice(shader.fragmentShader.indexOf('#ifdef VALOPRAC_BAKED_SUN'));
    expect(block).toContain('reflectedLight.directDiffuse *= bakedSunShade;');
    expect(block.indexOf('#endif')).toBeLessThan(block.indexOf('reflectedLight.indirectDiffuse *= skyAo'));
    const occlusion=new SkyOcclusion([wall(-2,0,2,.4)],[-4,-4,8,8],new THREE.Vector3(0,1,-1),new THREE.Color(.1,.1,.1),.9);
    expect(occlusion.uniforms.valopracSunShare.value).toBeCloseTo(.9);
    const scene=new THREE.Scene(),floor=new THREE.MeshStandardMaterial();scene.add(new THREE.Mesh(new THREE.BoxGeometry(),floor));
    const defines=()=>(floor as THREE.Material&{defines?:Record<string,unknown>}).defines??{};
    occlusion.apply([scene],true);expect('VALOPRAC_BAKED_SUN' in defines()).toBe(false);
    occlusion.apply([scene],true,new Set(),true);expect('VALOPRAC_BAKED_SUN' in defines()).toBe(true);expect(occlusion.bakedSunActive).toBe(true);
    occlusion.apply([scene],false,new Set(),true);expect('VALOPRAC_BAKED_SUN' in defines()).toBe(false);expect('VALOPRAC_SKY_AO' in defines()).toBe(false);
    occlusion.dispose();
  });
});

describe('12.52 contact shadows',()=>{
  const make=()=>{
    const scene=new THREE.Scene(),wallMaterial=new THREE.MeshStandardMaterial(),botMaterial=new THREE.MeshStandardMaterial();
    const wallMesh=new THREE.Mesh(new THREE.BoxGeometry(),wallMaterial),bot=new THREE.Mesh(new THREE.BoxGeometry(),botMaterial);
    wallMesh.castShadow=bot.castShadow=true;scene.add(wallMesh,bot);
    const sun=new THREE.DirectionalLight();
    const r=Object.assign(Object.create(RangeRenderer.prototype) as Record<string,any>,{scene,sun,captureDynamic:[bot]});
    return {r,wallMaterial,botMaterial,sun};
  };
  it('casts front faces from static geometry on High/Ultra and restores the default elsewhere',()=>{
    const {r,wallMaterial,botMaterial,sun}=make();
    r.applyContactShadows(true,2048);
    expect(wallMaterial.shadowSide).toBe(THREE.FrontSide);expect(botMaterial.shadowSide).toBeNull();
    expect(sun.shadow.bias).toBeCloseTo(-.0006);expect(sun.shadow.normalBias).toBeCloseTo(.04);
    r.applyContactShadows(true,4096);expect(sun.shadow.bias).toBeCloseTo(-.0004);
    r.applyContactShadows(false,1024);
    expect(wallMaterial.shadowSide).toBeNull();expect(sun.shadow.bias).toBeCloseTo(-.00025);expect(sun.shadow.normalBias).toBeCloseTo(.025);
  });
  it('sinks floor-standing boxes by their bevel so no lit gap opens under walls',()=>{
    const added:THREE.Mesh[]=[];
    const r=Object.assign(Object.create(RangeRenderer.prototype) as Record<string,any>,{geometries:new Set(),scene:{add:(m:THREE.Mesh)=>added.push(m)}});
    const mesh=r.box(4,3,.4,0,1.5,0,new THREE.MeshStandardMaterial()) as THREE.Mesh;
    mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrix);
    expect(box.min.y).toBeCloseTo(-.035,3);expect(box.max.y).toBeCloseTo(3,3);
    const raised=r.box(1,1,1,0,2,0,new THREE.MeshStandardMaterial()) as THREE.Mesh;raised.geometry.computeBoundingBox();
    expect(raised.geometry.boundingBox!.clone().applyMatrix4(raised.matrix).min.y).toBeCloseTo(1.5,3);
    vi.restoreAllMocks();
  });
});

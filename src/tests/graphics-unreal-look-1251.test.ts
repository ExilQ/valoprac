import {describe,expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';

const capture=vi.hoisted(()=>({calls:[] as unknown[][],fail:false}));
vi.mock('../engine/rendering/UnrealLook',async original=>{
  const actual=await original<typeof import('../engine/rendering/UnrealLook')>();
  return {...actual,captureArena:(...args:unknown[])=>{capture.calls.push(args);if(capture.fail)throw new Error('no float read-back');return {target:{texture:'arena-capture',dispose:vi.fn()},energyScale:2.5};}};
});
const look=await vi.importActual<typeof import('../engine/rendering/UnrealLook')>('../engine/rendering/UnrealLook');
const {RangeRenderer}=await import('../engine/rendering/RangeRenderer');
const {CAPTURE_EXPOSURE,LIGHT_BALANCE,LOW_LIGHT_BALANCE}=await import('../config/unrealLook');

const neutral=(v:number)=>{const c=v-(v<.08?v-6.25*v*v:.04);return c<.76?c:1-.0576/(c-.52);};

describe('12.51 Unreal look (VWE 7.1: filmic from Low up)',()=>{
  it('keeps Minimum bare and moves the per-pixel-free parts down to Low and Medium',()=>{
    expect(look.unrealLookFor('minimum')).toMatchObject({enabled:false,filmic:false,captureSize:0,skyOcclusion:false,vignette:0});
    expect(look.unrealLookFor('low')).toMatchObject({filmic:true,exposure:1,captureSize:0,skyOcclusion:true,contactShadows:false,vignette:0});
    // VWE 9.3: Medium gains the contact shadows (no extra pass).
    expect(look.unrealLookFor('medium')).toMatchObject({filmic:true,exposure:CAPTURE_EXPOSURE,captureSize:64,skyOcclusion:true,contactShadows:true,vignette:0});
    expect(look.unrealLookFor('high')).toMatchObject({filmic:true,exposure:CAPTURE_EXPOSURE,captureSize:128,skyOcclusion:true,contactShadows:true,vignette:.25});
    expect(look.unrealLookFor('ultra')).toMatchObject({filmic:true,captureSize:256,skyOcclusion:true,contactShadows:true,vignette:.25});
  });
  it('uses the UE Filmic curve: 0.18 stays 0.18, monotonic, highlights roll off below the white clip',()=>{
    expect(look.ueFilmicGrey(.18)).toBeCloseTo(.18,3);
    let previous=0;for(let v=.001;v<64;v*=1.2){const out=look.ueFilmicGrey(v);expect(out).toBeGreaterThanOrEqual(previous);expect(out).toBeLessThanOrEqual(1.04);previous=out;}
    expect(look.ueFilmicGrey(16)).toBeGreaterThan(.95);
  });
  it('keeps mid-tones within 10% of the Neutral curve the other presets use',()=>{
    for(const v of [.1,.18,.3,.5]){const ratio=look.ueFilmicGrey(v*look.UE_FILMIC_EXPOSURE)/neutral(v);expect(ratio).toBeGreaterThan(.9);expect(ratio).toBeLessThan(1.1);}
  });
  it('installs the shader curve once, including the toe/shoulder blend flip UE needs for its defaults',()=>{
    expect(look.installUnrealFilmic()).toBe(true);expect(look.installUnrealFilmic()).toBe(true);
    const chunk=THREE.ShaderChunk.tonemapping_pars_fragment;
    expect(chunk.match(/SRGB_TO_AP1 =/g)).toHaveLength(1);
    expect(chunk).toContain('t = 1.0 - t;');
    expect(chunk).not.toContain('vec3 CustomToneMapping( vec3 color ) { return color; }');
  });
  it('folds the vignette into the existing output pass',()=>{
    const pass=new OutputPass();expect(look.addUnrealVignette(pass,.25)).toBe(true);
    const material=pass.material as THREE.RawShaderMaterial;
    expect(material.uniforms.ueVignette.value).toBe(.25);expect(material.fragmentShader).toContain('vignetteCos2 * vignetteCos2');
    look.setVignetteAspect(pass,2560,1080);expect(material.uniforms.ueAspect.value).toBeCloseTo(2560/1080);
    pass.dispose();
  });
  it('lights High/Ultra with the arena capture, keeping targets out and Low on the studio probe',()=>{
    const room={texture:'studio-probe'},bots=new THREE.Object3D();
    const make=(size:number)=>Object.assign(Object.create(RangeRenderer.prototype) as Record<string,any>,{
      scene:new THREE.Scene(),weaponScene:new THREE.Scene(),environmentTarget:room,environmentSize:size,renderer:{},
      captureTarget:null,captureSize:0,captureEnergy:1,captureDynamic:[bots],baseEnvironmentIntensity:.68,
      simulation:{level:{bounds:[-5,-26,30,34]}},syncMetalEnvironment:vi.fn(),
    });
    capture.calls.length=0;capture.fail=false;
    const high=make(128);high.ensureEnvironment('high');
    expect(high.scene.environment).toBe('arena-capture');expect(high.weaponScene.environment).toBe('arena-capture');
    expect(high.scene.environmentIntensity).toBeCloseTo(.68*2.5*LIGHT_BALANCE.skyScale);
    const [,,position,size,hidden]=capture.calls[0] as [unknown,unknown,THREE.Vector3,number,THREE.Object3D[]];
    expect(size).toBe(128);expect(hidden).toContain(bots);
    // Beside the middle of the map (10,-9), never exactly on it: see arenaCapturePosition.
    expect(position.toArray()).toEqual([10.13,1.6,-8.91]);
    high.ensureEnvironment('high');expect(capture.calls).toHaveLength(1);
    capture.calls.length=0;const medium=make(64);medium.ensureEnvironment('medium');
    expect(medium.scene.environment).toBe('arena-capture');expect((capture.calls[0] as unknown[])[3]).toBe(64);
    capture.calls.length=0;const low=make(32);low.ensureEnvironment('low');expect(capture.calls).toHaveLength(0);
    expect(low.scene.environment).toBeNull();expect(low.weaponScene.environment).toBe('studio-probe');expect(low.scene.environmentIntensity).toBeCloseTo(.68*LOW_LIGHT_BALANCE.skyScale);
    capture.fail=true;const fallback=make(128);fallback.ensureEnvironment('ultra');
    expect(fallback.scene.environment).toBe('studio-probe');expect(fallback.scene.environmentIntensity).toBeCloseTo(.68*LIGHT_BALANCE.skyScale);
  });
});

import * as T from 'three';
import {describe,expect,it} from 'vitest';
import {ARSENAL_IDS} from '../config/arsenal';
import {GUN_FINISHES} from '../config/gunFinishes';
import {VISUAL_MATERIALS} from '../config/materials';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {gunMaterial} from '../engine/rendering/GunFinishMaterials';
import {applyEdgeWear,writeWearFrame} from '../engine/rendering/GunWear';
import {mergeStaticArchitecture} from '../engine/rendering/StaticGeometry';
import {SurfaceMaterialLibrary} from '../engine/rendering/SurfaceMaterials';
import {createWeaponView} from '../engine/rendering/WeaponView';

describe('13.11 real gun finishes and worn edges',()=>{
  it('every finish is a physical material in range, with what shows through when it wears',()=>{
    for(const [id,f] of Object.entries(GUN_FINISHES)){
      expect(VISUAL_MATERIALS[f.family],id).toBeDefined();
      for(const v of [f.roughness,f.metalness,f.wear.amount,f.wear.roughness,f.wear.metalness,f.clearcoat??0])expect(v>=0&&v<=1,id).toBe(true);
      expect(f.tile>0&&f.tile<.3,id).toBe(true);
    }
    // Bluing is dark and wears to bright steel; wood is lacquered.
    expect(new T.Color(GUN_FINISHES.blued.color).getHSL({h:0,s:0,l:0}).l).toBeLessThan(.1);
    expect(GUN_FINISHES.blued.wear.metalness).toBe(1);
    expect(GUN_FINISHES.walnut.clearcoat).toBeGreaterThan(0);
  });
  it('wood takes a clear coat and the library keeps one material per finish',()=>{
    const lib=new SurfaceMaterialLibrary({quality:'low'});
    const walnut=gunMaterial(lib,'walnut');
    expect(walnut).toBeInstanceOf(T.MeshPhysicalMaterial);
    expect((walnut as T.MeshPhysicalMaterial).clearcoat).toBeCloseTo(GUN_FINISHES.walnut.clearcoat!);
    expect(gunMaterial(lib,'walnut')).toBe(walnut);
    expect(gunMaterial(lib,'polymer')).not.toBeInstanceOf(T.MeshPhysicalMaterial);
    lib.dispose();
  });
  it('the wear patch finds its anchors in this three.js version',()=>{
    const m=applyEdgeWear(new T.MeshPhysicalMaterial(),GUN_FINISHES.blued.wear);
    const shader={vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader,uniforms:{}} as unknown as T.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader,{} as T.WebGLRenderer);
    expect(shader.vertexShader).toContain('vWearLo=wearLo;vWearHi=wearHi;');
    expect(shader.fragmentShader).toContain('metalnessFactor=mix(metalnessFactor');
    expect(shader.fragmentShader.indexOf('metalnessFactor=mix')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <metalnessmap_fragment>'));
    expect(m.customProgramCacheKey()).toContain('edge-wear');
  });
  it('a part keeps its distances to its own edges when it is moved and merged',()=>{
    const a=writeWearFrame(new T.BoxGeometry(.02,.01,.04)),b=writeWearFrame(new T.CylinderGeometry(.005,.005,.03,8),'axis');
    const lo=a.getAttribute('wearLo'),hi=a.getAttribute('wearHi');
    for(let i=0;i<lo.count;i++)for(let k=0;k<3;k++)expect(Math.min(lo.getComponent(i,k),hi.getComponent(i,k))).toBeCloseTo(0,6);
    expect(b.getAttribute('wearLo').getX(0)).toBe(1);
    const ma=new T.Mesh(a),mb=new T.Mesh(b);ma.position.set(.3,.1,-.2);mb.rotation.x=1;
    const merged=mergeStaticArchitecture([ma,mb],'local')!;
    expect(merged.getAttribute('wearLo').count).toBe(merged.getAttribute('position').count);
    expect(merged.getAttribute('wearLo').getX(0)).toBeCloseTo(lo.getX(0),6);
  });
  it('every first-person gun wears at its edges',()=>{
    const lib=new SurfaceMaterialLibrary({quality:'low'});
    const views=[...ARSENAL_IDS.map(id=>createArsenalView(id,g=>g,m=>m,lib)),...(['sheriff','operator'] as const).map(id=>createWeaponView(id,g=>g,m=>m,lib))];
    for(const v of views){let worn=0;
      v.root.traverse(o=>{const mesh=o as T.Mesh;if(!mesh.isMesh||(mesh as T.SkinnedMesh).isSkinnedMesh)return;const m=mesh.material as T.Material;
        if(m.userData.edgeWear){expect(mesh.geometry.getAttribute('wearLo'),v.root.name).toBeDefined();worn++;}});
      expect(worn,v.root.name).toBeGreaterThan(2);v.dispose?.();}
    lib.dispose();
  },20000); // Builds all 18 first-person guns.
});

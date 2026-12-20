import {describe,expect,it} from 'vitest';
import {MEDIUM_NORMAL_MATERIALS,SURFACE_QUALITY,surfaceHasNormal} from '../config/surfaceQuality';
import {VISUAL_MATERIAL_IDS} from '../config/materials';
import {unrealLookFor} from '../config/unrealLook';
import {SurfaceMaterialLibrary} from '../engine/rendering/SurfaceMaterials';

/** VWE 9.3: Medium gains High's contact shadows and real normal maps on its deepest-relief surfaces. */
describe('VWE 9.3 Medium depth',()=>{
  it('gives Medium a normal map on brick, stone and raw concrete only',()=>{
    expect([...MEDIUM_NORMAL_MATERIALS].sort()).toEqual(['brick','raw-concrete','stone']);
    for(const id of VISUAL_MATERIAL_IDS){
      expect(surfaceHasNormal('medium',id),id).toBe(MEDIUM_NORMAL_MATERIALS.has(id));
      expect(surfaceHasNormal('low',id),id).toBe(false);
      expect(surfaceHasNormal('high',id),id).toBe(SURFACE_QUALITY.high.normal);
    }
  });
  it('binds the normal map on Medium for brick and keeps plaster on its baked relief',()=>{
    const library=new SurfaceMaterialLibrary({quality:'medium',detail:true});
    try{
      const brick=library.material('brick'),plaster=library.material('plaster');
      expect(brick.normalMap).not.toBeNull();expect(brick.normalMap!.image.width).toBe(256);expect(plaster.normalMap).toBeNull();
      library.setQuality('low');expect(library.material('brick').normalMap).toBeNull();
    }finally{library.dispose();}
  });
  it('turns the contact shadows on from Medium up',()=>{
    expect(unrealLookFor('low').contactShadows).toBe(false);
    for(const preset of ['medium','high','ultra'] as const)expect(unrealLookFor(preset).contactShadows).toBe(true);
  });
});

import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {SimpleMaterialSwap} from '../engine/rendering/SimpleMaterials';
import {VIEWMODEL_MINIMUM_FILL,viewmodelMinimumFill} from '../engine/rendering/ViewmodelLighting';

const mesh=(color:number,metalness:number)=>new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color,metalness}));
const lambert=(m:T.Mesh)=>m.material as T.MeshLambertMaterial;

describe('13.06 Minimum viewmodel lighting',()=>{
 it('scales metal colours by metalness in the viewmodel swap only',()=>{
  const steel=mesh(0x808080,1),glove=mesh(0x808080,0),half=mesh(0x808080,.5),world=mesh(0x808080,1);
  const viewmodel=new SimpleMaterialSwap({metalLift:VIEWMODEL_MINIMUM_FILL.metalLift}),scene=new SimpleMaterialSwap();
  viewmodel.apply([steel,glove,half],true);scene.apply([world],true);
  const base=new T.Color(0x808080).r;
  expect(lambert(glove).color.r).toBeCloseTo(base,5);
  expect(lambert(steel).color.r).toBeCloseTo(base*(1+VIEWMODEL_MINIMUM_FILL.metalLift),5);
  expect(lambert(half).color.r).toBeCloseTo(base*(1+.5*VIEWMODEL_MINIMUM_FILL.metalLift),5);
  expect(lambert(world).color.r).toBeCloseTo(base,5);
  // A runtime colour change keeps the scale on sync.
  (steel.userData.fullMaterial as T.MeshStandardMaterial).color.setRGB(.5,.5,.5);viewmodel.sync();
  expect(lambert(steel).color.r).toBeCloseTo(.5*(1+VIEWMODEL_MINIMUM_FILL.metalLift),5);
  viewmodel.apply([steel],false);expect(steel.material).toBeInstanceOf(T.MeshStandardMaterial);
 });
 it('adds a hidden hemisphere fill that only Minimum and (VWE 8) Low show',()=>{
  const fill=viewmodelMinimumFill();
  expect(fill).toBeInstanceOf(T.HemisphereLight);expect(fill.visible).toBe(false);expect(fill.intensity).toBe(VIEWMODEL_MINIMUM_FILL.intensity);
  const source=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(source).toContain('this.weaponScene.add(this.minimumFill)');
  // VWE 8: Low draws the viewmodel the same way as Minimum.
  expect(source).toContain("const flatViewmodel=minimum||settings.graphicsPreset==='low';");
  expect(source).toContain('this.minimumFill.visible=flatViewmodel');
  // Before 13.06 one swap covered both scenes, with no fill: viewmodels drew at 42-55 % of Low.
  expect(source).not.toMatch(/simpleMaterials\.apply\(\[this\.scene,this\.weaponScene\]/);
  expect(source).toContain('this.simpleViewmodel.apply([this.weaponScene],flatViewmodel)');
 });
});

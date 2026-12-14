import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {DEFAULT_SETTINGS} from '../config/settings';
import {inspectKeyProblem,resolveInspectKey} from '../config/inspectKey';
import {createArms} from '../engine/rendering/ViewmodelArms';
import {SurfaceMaterialLibrary} from '../engine/rendering/SurfaceMaterials';

describe('13.11 inspect key',()=>{
  it('defaults to F, keeps a free choice and stays out of the saved settings',()=>{
    expect(resolveInspectKey(null,DEFAULT_SETTINGS)).toBe('KeyF');
    expect(resolveInspectKey('KeyG',DEFAULT_SETTINGS)).toBe('KeyG');
    expect(JSON.stringify(DEFAULT_SETTINGS)).not.toContain('inspect');
  });
  it('moves to a free letter when another control takes its key',()=>{
    const reloadOnF={...DEFAULT_SETTINGS,bindings:{...DEFAULT_SETTINGS.bindings,reload:'KeyF'}};
    expect(resolveInspectKey(null,reloadOnF)).toBe('KeyG');
    const tools={...reloadOnF,movementTools:{...DEFAULT_SETTINGS.movementTools,bindings:{...DEFAULT_SETTINGS.movementTools.bindings,save:'KeyG',restore:'KeyH'}}};
    expect(resolveInspectKey('KeyH',tools)).toBe('KeyI');
    expect(inspectKeyProblem('KeyR',DEFAULT_SETTINGS)).not.toBeNull();
    expect(inspectKeyProblem('Digit5',DEFAULT_SETTINGS)).not.toBeNull();
    expect(inspectKeyProblem('KeyG',DEFAULT_SETTINGS)).toBeNull();
  });
});

describe('13.11 hands follow a held gun',()=>{
  it('moves each wrist with the hold transform and back to rest',()=>{
    const parent=new T.Group(),surfaces=new SurfaceMaterialLibrary();
    const arms=createArms(parent,'rifleA',g=>g,m=>m,surfaces);
    const wrists=()=>{parent.updateMatrixWorld(true);const out:T.Vector3[]=[];
      for(const root of parent.children.filter(o=>(o as T.Bone).isBone)){const wrist=root.children.find(o=>(o as T.Bone).isBone)!;out.push(wrist.getWorldPosition(new T.Vector3()));}return out;};
    arms.animate(0,0,0,0,0);const rest=wrists();expect(rest.length).toBe(2);
    const hold=new T.Matrix4().makeRotationY(-.6).setPosition(.05,.06,-.02);
    arms.hold(hold);arms.animate(0,0,0,0,0);
    const moved=wrists();
    for(let i=0;i<2;i++)expect(moved[i].distanceTo(rest[i].clone().applyMatrix4(hold))).toBeLessThan(.005);
    arms.hold(null);arms.animate(0,0,0,0,0);
    for(const [i,w] of wrists().entries())expect(w.distanceTo(rest[i])).toBeLessThan(1e-6);
    arms.dispose();surfaces.dispose();
  });
});

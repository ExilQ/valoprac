import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {gunInsideGlove} from './helpers/gloveContact';

/**
 * 13.07 audit M35: the Stinger's 10 cm handguard left the support thumb 6 mm of forward run (it needs 3 cm to
 * lie along), so it kept the authored turn and stood straight up the side, 78 degrees off the barrel, its
 * tip at the top rail. The handguard now runs 4 cm farther toward the muzzle with the hand where it was, so
 * the thumb lies along the lower side and ends at the front, like the other long guns.
 */
function supportThumb(){
 const v=createArsenalView('stinger',g=>g,m=>m);v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 let glove:T.SkinnedMesh|undefined;v.root.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.name.startsWith('support'))glove=o;});
 const b=glove!.skeleton.bones,end=v.root.worldToLocal(b[12].getWorldPosition(new T.Vector3()));
 const d=b[12].getWorldPosition(new T.Vector3()).sub(b[11].getWorldPosition(new T.Vector3())).normalize();
 return {angle:Math.acos(Math.abs(d.z))*180/Math.PI,end};
}
describe('13.07 Stinger support thumb (M35)',()=>{
 it('lies along the handguard instead of standing up its side',()=>{
  const {angle,end}=supportThumb();
  expect(angle).toBeLessThan(55);
  // The thumb's last joint stays below the handguard's top (0.024), not up at the rail.
  expect(end.y).toBeLessThan(0);
 });
 it('keeps the support hand clear of the gun',()=>{
  const r=gunInsideGlove('stinger',()=>true,.0031,true);
  expect(r.deep,`worst ${(r.worst*1000).toFixed(2)} mm`).toBe(0);
 },120000);
});

import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {heldWeaponPose,poseWeaponHold} from '../engine/targets/weaponHold';
import {FACING_FIELD_GEOMETRY,FIELD_CHARACTER_GEOMETRY,FIELD_GEOMETRY_VERSIONS,usesBodyFacing,usesWeaponHold} from '../engine/targets/characterProfile';
import type {WeaponId} from '../engine/types';
import {characterPartGeometry} from '../engine/rendering/CharacterGeometry';

// 13.06: before, the gun and the arms were posed by two unrelated formulas;
// the firing hand sat 10–13 cm off the pistol grip and the support hand
// 24–47 cm to the left of the gun at every pose.
const GUNS:WeaponId[]=['rifleA','rifleB','sheriff','operator'];
const target=new Target(0,'stationary',new SeededRandom(3));target.spawn(0,0,0);
// 13.07 (M32): the hands are measured where they are drawn, at the centre of each glove mesh. The arm meshes
// sit 51 mm in from their joints, so the joint line's end met the grip while the drawn glove did not.
const handEnd=(forearm:number)=>{const part=target.parts[forearm],p=characterPartGeometry(forearm).getAttribute('position'),c=new T.Vector3();let n=0;
 for(let i=0;i<p.count;i++)if(p.getY(i)<-.16){c.x+=p.getX(i);c.y+=p.getY(i);c.z+=p.getZ(i);n++;}
 return c.multiplyScalar(1/n).multiply(part.size).applyMatrix4(part.node.matrixWorld).applyMatrix4(new T.Matrix4().copy(target.upper.matrixWorld).invert());};
const gunLocal=(weapon:WeaponId,pose:number,pitch:number,p:T.Vector3)=>p.clone().applyMatrix4(new T.Matrix4().copy(heldWeaponPose(weapon,pose,pitch,0,new T.Object3D()).matrix).invert());

describe('13.06 defenders hold their weapon with both hands',()=>{
 it('is the current body version; field-agent-5 replays keep the old arms',()=>{
  expect(FIELD_CHARACTER_GEOMETRY).toBe('field-agent-10');expect(FIELD_GEOMETRY_VERSIONS).toContain(FACING_FIELD_GEOMETRY);
  expect(usesWeaponHold(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesWeaponHold(FACING_FIELD_GEOMETRY)).toBe(false);
  expect(usesBodyFacing(FIELD_CHARACTER_GEOMETRY)).toBe(true);
 });
 for(const weapon of GUNS)it(`puts both hands on the ${weapon}`,()=>{
  for(const pose of [0,.25,.35,.6,.8,1])for(const pitch of [-.3,0,.3]){
   target.updatePose(0,false);poseWeaponHold(target,weapon,pose,pitch,0);target.root.updateMatrixWorld(true);
   const label=`${weapon} pose ${pose} pitch ${pitch}`;
   // Firing hand on the pistol grip (gun-local, metres).
   const fire=gunLocal(weapon,pose,pitch,handEnd(6));
   expect(Math.hypot(fire.x,fire.y+.07*(weapon==='sheriff'?.93:1),fire.z-(weapon==='sheriff'?-.02:-.025)),label).toBeLessThan(.02);
   // Support hand under the gun: on its centre line, just below it, between the magazine well and the muzzle end of the fore-end.
   const support=gunLocal(weapon,pose,pitch,handEnd(4));
   if(weapon==='sheriff')expect(Math.hypot(support.x+.035,support.y+.075,support.z+.01),label).toBeLessThan(.02);
   else{expect(Math.abs(support.x),label).toBeLessThan(.02);expect(Math.abs(support.y+.04),label).toBeLessThan(.02);
    // The drawn glove at low ready with the muzzle down reaches the magazine well (z .045), the length of the arm.
    expect(support.z,label).toBeGreaterThan(.04);expect(support.z,label).toBeLessThan(weapon==='operator'?.41:.31);}
  }
 });
 it('keeps the gun forward of the chest and pointing where the defender aims',()=>{
  for(const weapon of GUNS)for(const pitch of [-.3,0,.3]){
   target.updatePose(0,false);poseWeaponHold(target,weapon,1,pitch,0);target.root.updateMatrixWorld(true);
   const gun=heldWeaponPose(weapon,1,pitch,0,new T.Object3D());gun.matrix.premultiply(target.upper.matrixWorld);
   const forward=new T.Vector3(0,0,1).transformDirection(gun.matrix),muzzle=new T.Vector3(0,0,.3).applyMatrix4(gun.matrix);
   // Root frame: the body faces +Z. Bladed stance, but the barrel stays on the line of sight.
   expect(forward.angleTo(new T.Vector3(0,Math.sin(pitch),Math.cos(pitch))),weapon).toBeLessThan(.06);
   expect(muzzle.z,weapon).toBeGreaterThan(.45);
  }
 });
});

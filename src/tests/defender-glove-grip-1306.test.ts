import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {heldWeaponPose,poseWeaponHold} from '../engine/targets/weaponHold';
import {characterPartGeometry} from '../engine/rendering/CharacterGeometry';
import type {WeaponId} from '../engine/types';

// 13.07 (M32): the third-person arm meshes are drawn 51 mm in from their joints. The hold aimed the joint
// line at the grip, so the drawn firing glove sat 46 mm inside and 51 mm behind the pistol grip (rifles)
// and beside the pistol's grip. The glove centre now lands on the grip.
const target=new Target(0,'stationary',new SeededRandom(5));target.spawn(0,0,0);
function gloveInGun(weapon:WeaponId,pose:number,pitch:number,forearm:number){
 const part=target.parts[forearm],p=characterPartGeometry(forearm).getAttribute('position'),c=new T.Vector3();let n=0;
 for(let i=0;i<p.count;i++)if(p.getY(i)<-.16){c.x+=p.getX(i);c.y+=p.getY(i);c.z+=p.getZ(i);n++;}
 c.multiplyScalar(1/n).multiply(part.size).applyMatrix4(part.node.matrixWorld).applyMatrix4(new T.Matrix4().copy(target.upper.matrixWorld).invert());
 return c.applyMatrix4(new T.Matrix4().copy(heldWeaponPose(weapon,pose,pitch,0,new T.Object3D()).matrix).invert());
}
const GRIPS:Record<string,[number,number,number]>={rifleA:[0,-.07,-.025],operator:[0,-.07,-.025],sheriff:[0,-.065,-.02]};

describe('13.07 defender gloves on the grip',()=>{
 for(const weapon of ['rifleA','operator','sheriff'] as WeaponId[])it(`${weapon}: the drawn firing glove is on the pistol grip`,()=>{
  for(const pose of [0,.5,1])for(const pitch of [-.3,0,.3]){
   target.updatePose(0,false);poseWeaponHold(target,weapon,pose,pitch,0);target.root.updateMatrixWorld(true);
   const fire=gloveInGun(weapon,pose,pitch,6);
   expect(fire.distanceTo(new T.Vector3(...GRIPS[weapon])),`${weapon} pose ${pose} pitch ${pitch}`).toBeLessThan(.005);
   // Aimed, the support glove is on the centre line under the gun.
   if(pose===1&&weapon!=='sheriff'){const s=gloveInGun(weapon,pose,pitch,4);expect(Math.abs(s.x)).toBeLessThan(.01);expect(Math.abs(s.y+.04)).toBeLessThan(.01);}
  }
 });
});

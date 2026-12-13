import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {heldWeaponPose,holdTilt,poseWeaponHold} from '../engine/targets/weaponHold';
import {characterPartGeometry} from '../engine/rendering/CharacterGeometry';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';
import type {WeaponId} from '../engine/types';

// 13.07 audit M36 (guard, no defect in play): the crouched defender's hold. The gun is posed in the upper body,
// so a crouch lowers it with the torso; at low ready (pose 0) a fully crouched operator's muzzle reaches 4 cm
// below the floor. In play the hold pose never settles below 0.25 (moving 0.25, holding 0.35, alert 0.6,
// firing 1), where the crouched operator's lowest point is at least 12 cm up. This keeps it that way, and
// keeps the firing glove on the grip while crouched.
const GRIPS:Record<string,[number,number,number]>={rifleA:[0,-.07,-.025],operator:[0,-.07,-.025],sheriff:[0,-.065,-.02]};
function posed(weapon:WeaponId,pose:number,crouch:number){
 const t=new Target(0,'stationary',new SeededRandom(1));t.spawn(0,0,0);t.crouch=crouch;t.updatePose(0,false);
 poseWeaponHold(t,weapon,pose,0,0);t.root.updateMatrixWorld(true);
 // The gun as drawn (RangeRenderer): from field-agent-10 it pitches back by the crouched torso's lean.
 const gun=heldWeaponPose(weapon,pose,0,0,new T.Object3D(),holdTilt(t)).matrix,world=new T.Matrix4().multiplyMatrices(t.upper.matrixWorld,gun);
 const p=defenderWeaponGeometry(weapon).getAttribute('position'),w=new T.Vector3();let low=Infinity;
 for(let i=0;i<p.count;i++)low=Math.min(low,w.fromBufferAttribute(p,i).applyMatrix4(world).y);
 // Drawn firing glove centre (forearm part 6, the vertices below its wrist) in the gun's frame.
 const part=t.parts[6],g=characterPartGeometry(6).getAttribute('position'),c=new T.Vector3();let n=0;
 for(let i=0;i<g.count;i++)if(g.getY(i)<-.16){c.x+=g.getX(i);c.y+=g.getY(i);c.z+=g.getZ(i);n++;}
 c.multiplyScalar(1/n).multiply(part.size).applyMatrix4(part.node.matrixWorld).applyMatrix4(new T.Matrix4().copy(world).invert());
 return {low,glove:c};
}
describe('13.07 crouched defender hold (M36)',()=>{
 for(const weapon of ['rifleA','operator','sheriff'] as WeaponId[])it(`${weapon}: the crouched gun stays off the floor and in the hand`,()=>{
  for(const crouch of [.5,1])for(const pose of [.25,.35,.6,1]){
   const {low,glove}=posed(weapon,pose,crouch);
   expect(low,`${weapon} crouch ${crouch} pose ${pose}`).toBeGreaterThan(.1);
   expect(glove.distanceTo(new T.Vector3(...GRIPS[weapon])),`${weapon} crouch ${crouch} pose ${pose} glove`).toBeLessThan(.005);}
 });
});

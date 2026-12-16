import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {characterPartGeometry} from '../engine/rendering/CharacterGeometry';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';
import {heldWeaponPose,poseWeaponHold} from '../engine/targets/weaponHold';
import type {WeaponId} from '../engine/types';

// 13.13 model audit M72 (guard, no defect within reach): the defender hold at steep aim pitch. defender-hold-1306 and
// defender-gun-body-1306 pin pitch -0.3..0.3 and 0. Routes reach -0.38 (the stairs) to 0.17, and a player under a
// ledge can be steeper. Measured to +/-0.8 rad: the firing glove stays 0.9-1.8 mm from the grip and the support glove
// 0.4-5.4 mm from the fore-end (it falls 9-13 mm short only at -1.0); the butt stays 10-13 mm into the chest (the
// shoulder pocket) and no part of the gun reaches the head at any pitch.
const GUNS:WeaponId[]=['rifleA','rifleB','sheriff','operator'];
const PITCHES=[-.8,-.6,-.45,.45,.6,.8];
const target=new Target(0,'stationary',new SeededRandom(3));target.spawn(0,0,0);
const glove=(forearm:number)=>{const part=target.parts[forearm],p=characterPartGeometry(forearm).getAttribute('position'),c=new T.Vector3();let n=0;
 for(let i=0;i<p.count;i++)if(p.getY(i)<-.16){c.x+=p.getX(i);c.y+=p.getY(i);c.z+=p.getZ(i);n++;}
 return c.multiplyScalar(1/n).multiply(part.size).applyMatrix4(part.node.matrixWorld).applyMatrix4(new T.Matrix4().copy(target.upper.matrixWorld).invert());};
const local=(weapon:WeaponId,pose:number,pitch:number,p:T.Vector3)=>p.clone().applyMatrix4(new T.Matrix4().copy(heldWeaponPose(weapon,pose,pitch,0,new T.Object3D()).matrix).invert());

describe('M72 defenders keep their hold at steep aim pitch (guard)',()=>{
 for(const weapon of GUNS)it(`${weapon}: both gloves stay on the gun to +/-0.8 rad`,()=>{
  const pistol=weapon==='sheriff';
  for(const pose of [.6,1])for(const pitch of PITCHES){
   target.updatePose(0,false);poseWeaponHold(target,weapon,pose,pitch,0);target.root.updateMatrixWorld(true);
   const label=`${weapon} pose ${pose} pitch ${pitch}`,fire=local(weapon,pose,pitch,glove(6)),support=local(weapon,pose,pitch,glove(4));
   expect(Math.hypot(fire.x,fire.y+.07*(pistol?.93:1),fire.z-(pistol?-.02:-.025)),label).toBeLessThan(.004);
   if(pistol)expect(Math.hypot(support.x+.035,support.y+.075,support.z+.01),label).toBeLessThan(.004);
   else{expect(Math.hypot(support.x,support.y+.04),label).toBeLessThan(.007);expect(support.z,label).toBeGreaterThan(.04);}
  }
 });
 it('the gun stays out of the head and in the shoulder pocket at steep pitch',()=>{
  for(const weapon of ['rifleA','operator','sheriff'] as const)for(const pitch of [-.8,.6]){
   target.updatePose(0,false);poseWeaponHold(target,weapon,1,pitch,0);target.root.updateMatrixWorld(true);
   const toWorld=new T.Matrix4().multiplyMatrices(target.upper.matrixWorld,heldWeaponPose(weapon,1,pitch,0,new T.Object3D()).matrix);
   const p=defenderWeaponGeometry(weapon).getAttribute('position'),points:{local:T.Vector3;world:T.Vector3}[]=[];
   for(let i=0;i<p.count;i++){const l=new T.Vector3().fromBufferAttribute(p,i);points.push({local:l,world:l.clone().applyMatrix4(toWorld)});}
   const ray=new T.Raycaster(),closest=new T.Vector3(),axes=[new T.Vector3(1,.013,.007),new T.Vector3(.011,1,.017),new T.Vector3(.019,.009,1)].map(d=>d.normalize());
   for(const [j,name] of [[0,'head'],[1,'chest']] as const){const part=target.parts[j];
    const g=characterPartGeometry(j).clone().applyMatrix4(new T.Matrix4().copy(part.node.matrixWorld).scale(part.size)).toNonIndexed();g.computeBoundingBox();
    const mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide})),q=g.getAttribute('position'),tris:T.Triangle[]=[];
    for(let i=0;i<q.count;i+=3)tris.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(q,i+k)) as [T.Vector3,T.Vector3,T.Vector3]));
    for(const s of points){if(!g.boundingBox!.containsPoint(s.world))continue;let votes=0;for(const d of axes){ray.set(s.world,d);if(ray.intersectObject(mesh).length%2===1)votes++;}
     if(votes<2)continue;const label=`${weapon} pitch ${pitch} ${name}`;expect(name,label).toBe('chest');
     let depth=Infinity;for(const tr of tris){tr.closestPointToPoint(s.world,closest);depth=Math.min(depth,closest.distanceTo(s.world));}
     expect(s.local.z,label).toBeLessThan(-.24);expect(depth,label).toBeLessThan(.018);}
   }
  }
 },60000);
});

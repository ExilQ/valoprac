import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {characterPartGeometry} from '../engine/rendering/CharacterGeometry';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';
import {heldWeaponPose,poseWeaponHold} from '../engine/targets/weaponHold';

// 13.09 model audit (M41, guard: no defect found). How deep a held third-person gun cuts into the defender's body.
// Points sampled over every gun triangle are tested against each body part (ray parity on three axes) and the
// depth of an inside point is its distance to the part's surface. Measured: only the rifle and operator butt plate
// (gun z -0.35 to -0.30) sits in the chest, 13 mm deep (the shoulder pocket); the grip and the fore-end sit inside
// the solid fists (up to 36 mm); the operator's bolt handle (M40) touches no part; nothing reaches the head, the
// upper arms, the waist or the legs.
const PARTS=['head','chest','waist','left upper arm','left forearm','right upper arm','right forearm','left thigh','left shin',
 'right thigh','right shin'];
type Inside={part:string;depth:number;gun:T.Vector3};
function inside(gun:'rifleA'|'rifleB'|'operator'|'sheriff'){
 const t=new Target(0,'stationary',new SeededRandom(1));t.spawn(0,0,0);t.updatePose(0,false);poseWeaponHold(t,gun,1,0,0);
 t.root.updateMatrixWorld(true);
 const toWorld=new T.Matrix4().multiplyMatrices(t.upper.matrixWorld,heldWeaponPose(gun,1,0,0,new T.Object3D()).matrix);
 const p=defenderWeaponGeometry(gun).getAttribute('position'),samples:{local:T.Vector3;world:T.Vector3}[]=[];
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),N=4;
 for(let i=0;i<p.count;i+=3){a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);
  for(let u=0;u<=N;u++)for(let v=0;v<=N-u;v++){
   const local=new T.Vector3().addScaledVector(a,u/N).addScaledVector(b,v/N).addScaledVector(c,(N-u-v)/N);
   samples.push({local,world:local.clone().applyMatrix4(toWorld)});}}
 const out:Inside[]=[],ray=new T.Raycaster(),closest=new T.Vector3();
 const axes=[new T.Vector3(1,.013,.007),new T.Vector3(.011,1,.017),new T.Vector3(.019,.009,1)].map(d=>d.normalize());
 t.parts.forEach((part,j)=>{
  const geometry=characterPartGeometry(j).clone().applyMatrix4(new T.Matrix4().copy(part.node.matrixWorld).scale(part.size)).toNonIndexed();
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));geometry.computeBoundingBox();
  const q=geometry.getAttribute('position'),triangles:T.Triangle[]=[];
  for(let i=0;i<q.count;i+=3)triangles.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(q,i+k)) as [T.Vector3,T.Vector3,T.Vector3]));
  for(const s of samples){if(!geometry.boundingBox!.containsPoint(s.world))continue;
   let votes=0;for(const d of axes){ray.set(s.world,d);if(ray.intersectObject(mesh).length%2===1)votes++;}
   if(votes<2)continue;
   let depth=Infinity;for(const tr of triangles){tr.closestPointToPoint(s.world,closest);depth=Math.min(depth,closest.distanceTo(s.world));}
   out.push({part:PARTS[j],depth,gun:s.local});}
 });
 return out;
}
describe('M41 a held third-person gun stays out of the body (guard)',()=>{
 for(const gun of ['rifleA','rifleB','operator','sheriff'] as const)it(gun,()=>{
  const all=inside(gun),parts=new Set(all.map(s=>s.part));
  // Only the chest (butt plate) and the two fists hold any of the gun.
  for(const part of parts)expect(['chest','left forearm','right forearm'],`${gun} ${part}`).toContain(part);
  // The grip is in the firing fist.
  expect(parts.has('right forearm'),gun).toBe(true);
  for(const s of all.filter(x=>x.part==='chest')){expect(s.gun.z,gun).toBeLessThan(-.29);expect(s.depth,gun).toBeLessThan(.018);}
  // The operator's bolt handle (out at x 0.025-0.063) touches no part.
  expect(all.filter(s=>s.gun.x>.03),gun).toEqual([]);
 },60000);
});

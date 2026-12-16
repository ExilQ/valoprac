import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.13 model audit (M62): a defender's gun keeps the first-person model's proportions. The rifles and the
// operator are 5-10 % longer than first person, but the Sheriff's third-person barrel was a 24 mm rod that stopped
// 135 mm past the frame (first person: a 36 mm square shroud 201 mm out), so the whole gun was 74 % of its
// first-person length and read as a toy at range. It is now a 34 mm shroud with its muzzle 190 mm out (86 %).
// M63 corrected the first-person lengths: M62 counted the hidden muzzle flash cone (70-80 mm past the muzzle).
const GUNS=['rifleA','rifleB','operator','sheriff'] as const;
/** Visible in the model (13.13 M63: the hidden muzzle flash cone is not part of the gun). */
const shown=(o:T.Object3D,root:T.Object3D)=>{for(let q:T.Object3D|null=o;q&&q!==root;q=q.parent)if(!q.visible)return false;return true;};
function box(g:T.BufferGeometry){g.computeBoundingBox();return g.boundingBox!;}
function firstPersonLength(id:typeof GUNS[number]){
 const view=createWeaponView(id,x=>x,m=>m);view.root.updateMatrixWorld(true);
 const inv=new T.Matrix4().copy(view.root.matrixWorld).invert(),b=new T.Box3(),v=new T.Vector3();
 view.root.traverse(o=>{if(!(o instanceof T.Mesh)||o instanceof T.SkinnedMesh||!shown(o,view.root))return;
 const m=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld),p=o.geometry.getAttribute('position');
  if(o instanceof T.InstancedMesh){const im=new T.Matrix4();for(let k=0;k<o.count;k++){o.getMatrixAt(k,im);const mm=m.clone().multiply(im);
   for(let i=0;i<p.count;i++)b.expandByPoint(v.fromBufferAttribute(p,i).applyMatrix4(mm));}}
  else for(let i=0;i<p.count;i++)b.expandByPoint(v.fromBufferAttribute(p,i).applyMatrix4(m));});
 return b.max.z-b.min.z;
}
describe('M62 third-person guns keep first-person proportions',()=>{
 for(const id of GUNS)it(`${id}: third-person length is 80-112 % of first person`,()=>{
  const b=box(defenderWeaponGeometry(id)),ratio=(b.max.z-b.min.z)/firstPersonLength(id);
  expect(ratio,`${id} ${(ratio*100).toFixed(0)} %`).toBeGreaterThan(.8);expect(ratio).toBeLessThan(1.12);
 });
 it('the Sheriff barrel is a shroud, not a rod, and reaches well past the frame',()=>{
  // Cut the model with the plane z = .18 (ahead of the frame nose) and measure the cut's height.
  const p=defenderWeaponGeometry('sheriff').getAttribute('position'),a=new T.Vector3(),b=new T.Vector3(),Z=.18;let lo=1,hi=-1,front=0;
  for(let t=0;t<p.count;t+=3)for(let e=0;e<3;e++){a.fromBufferAttribute(p,t+e);b.fromBufferAttribute(p,t+(e+1)%3);front=Math.max(front,a.z);
   if((a.z-Z)*(b.z-Z)<0){const y=a.y+(b.y-a.y)*(Z-a.z)/(b.z-a.z);lo=Math.min(lo,y);hi=Math.max(hi,y);}}
  expect(hi-lo,'barrel height at z .18').toBeGreaterThan(.03);
  expect(front-.13,'muzzle past the frame nose').toBeGreaterThan(.17);
 });
});

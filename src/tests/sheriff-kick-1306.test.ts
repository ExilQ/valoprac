import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel,VIEWMODEL_HFOV} from '../engine/rendering/viewmodel';
import {ViewmodelRecoil} from '../engine/rendering/ViewmodelRecoil';

// 13.13 model audit M65: one hip shot, posed as RangeRenderer does it (the base pose's own kick, decaying at 13/s on
// the Sheriff and 22/s on the others, plus the 12.53 recoil springs). The Sheriff kept its pre-12.53 kick of .29 rad on
// top of the hardest spring flip, so it snapped up 15 degrees in a single frame, peaked at 17 with the muzzle above
// the crosshair and took 270 ms to settle; every other gun peaks at 1.9-5.5 degrees. It is still the hardest kick.
const F=640/Math.tan(VIEWMODEL_HFOV/2*Math.PI/180);
function shot(id:typeof ALL_GUNS[number]){
 const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m);
 const pose=(kick:number)=>{const p={position:new T.Vector3(),rotation:new T.Euler()};poseViewmodel(id,0,kick,0,0,0,0,0,0,p as never);return p;};
 const rest=pose(0),recoil=new ViewmodelRecoil();recoil.shot(id,0,1);
 let slide=1,peak=0,firstFrame=0,highest=Infinity,settled=0;const dt=1/240;
 for(let i=1;i<=120;i++){slide*=Math.exp(-(id==='sheriff'?13:22)*dt);const o=recoil.update(dt,{pitch:0,yaw:0},0),p=pose(slide);
  const pitch=(p.rotation.x+o.pitch-rest.rotation.x)*180/Math.PI;if(i===2)firstFrame=pitch;peak=Math.max(peak,pitch);if(Math.abs(pitch)>.57)settled=i*dt;
  v.root.position.copy(p.position).add(new T.Vector3(o.x,o.y,o.z));v.root.rotation.set(p.rotation.x+o.pitch,p.rotation.y+o.yaw,p.rotation.z+o.roll);
  v.root.updateMatrixWorld(true);const m=v.muzzle.getWorldPosition(new T.Vector3());highest=Math.min(highest,360-F*m.y/-m.z);}
 return {peak,firstFrame,highest,settled};
}
describe('M65 the Sheriff kick on a hip shot',()=>{
 const all=Object.fromEntries(ALL_GUNS.map(id=>[id,shot(id)]));
 it('peaks under 10 degrees, 8 ms in under 8, with the muzzle kept below the crosshair, settled in 150 ms',()=>{
  const s=all.sheriff;
  expect(s.peak).toBeLessThan(10);expect(s.firstFrame).toBeLessThan(8);
  expect(s.highest,'muzzle rises above the crosshair').toBeGreaterThan(355);expect(s.settled).toBeLessThan(.15);
 });
 it('is still the hardest kick of every gun',()=>{
  for(const id of ALL_GUNS)if(id!=='sheriff')expect(all.sheriff.peak,id).toBeGreaterThan(all[id].peak*1.3);
  for(const id of ALL_GUNS)expect(all[id].peak,id).toBeGreaterThan(1.5);
 });
});

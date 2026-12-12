import {describe,expect,it} from 'vitest';
import {Box3,Group,Raycaster,Vector3,type Mesh,type Object3D} from 'three';
import {ALL_GUNS,ALL_WEAPONS,isArsenal} from '../config/weapons';
import {createArsenalView,isScopedArsenal} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel} from '../engine/rendering/viewmodel';
import type {GunId} from '../engine/types';

// 13.10 (audit M49, guard). Aiming down the sights puts each gun's sight line on the camera axis:
// the rear aperture or ring is centred, the front aim mark sits on the axis, and nothing else
// (body, rail, glove) comes within 4 mrad of the crosshair. Scoped guns draw a scope instead.
const ADS_GUNS=ALL_GUNS.filter(id=>ALL_WEAPONS[id].adsZoom>1&&id!=='operator'&&!(isArsenal(id)&&isScopedArsenal(id)));
function aimed(id:GunId){
 const v=isArsenal(id)?createArsenalView(id,g=>g,m=>m):createWeaponView(id,g=>g,m=>m),holder=new Group();holder.add(v.root);
 poseViewmodel(id,1,0,0,0,0,0,0,0,v.root);holder.updateMatrixWorld(true);
 const meshes:Mesh[]=[];v.root.traverse(o=>{if((o as Mesh).isMesh&&o.visible)meshes.push(o as Mesh);});
 const inSights=(o:Object3D)=>{for(let p:Object3D|null=o;p;p=p.parent)if(p===v.sights)return true;return false;};
 return {v,meshes,inSights};
}
describe('the sight picture when aiming down the sights',()=>{
 it('covers every gun that aims in play',()=>{
  expect(ADS_GUNS).toEqual(expect.arrayContaining(['rifleA','rifleB','stinger','spectre','bulldog','guardian','warden','ares','odin']));
  expect(ADS_GUNS).not.toContain('sheriff');
 });
 it('centres the sights on the axis and keeps everything else off the crosshair',()=>{
  const rc=new Raycaster();rc.near=.01;rc.far=3;
  for(const id of ADS_GUNS){const {v,meshes,inSights}=aimed(id);
   const box=new Box3().setFromObject(v.sights);
   expect(Math.abs((box.min.x+box.max.x)/2)*1000,id).toBeLessThan(.5);
   rc.set(new Vector3(),new Vector3(0,0,-1));const centre=rc.intersectObjects(meshes,false)[0];
   // The centre ray passes clear through the sights or stops on the front aim mark, at the axis.
   if(centre){expect(inSights(centre.object),id).toBe(true);expect(Math.abs(centre.point.y)*1000,id).toBeLessThan(1);
    expect(centre.distance,id).toBeGreaterThan(-box.max.z+.1);}
   for(let k=0;k<8;k++){const a=k*Math.PI/4;rc.set(new Vector3(),new Vector3(.004*Math.cos(a),.004*Math.sin(a),-1).normalize());
    const hit=rc.intersectObjects(meshes,false)[0];if(hit)expect(inSights(hit.object),`${id} ${k}`).toBe(true);}
   v.dispose?.();}
 });
});

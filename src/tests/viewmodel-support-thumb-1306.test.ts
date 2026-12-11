import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {gunInsideGlove} from './helpers/gloveContact';

// 13.06: the support thumb was swept round the fore-end by its authored turn, so its last
// joint stood 77-90 degrees off the barrel axis: a thumb raised straight up the side of the
// fore-end. It now turns less while it moves toward the muzzle and lies along the side
// (37-47 degrees), stopping at the fore-end's front. A fore-end too short for that keeps the
// authored turn (13.07: the Stinger's no longer is, see stinger-support-thumb-1306).
const LEGACY=['rifleA','rifleB','operator','sheriff'];
function supportThumbAngle(id:string){
 const v=(LEGACY.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);
 v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 const gloves:T.SkinnedMesh[]=[];v.root.traverse(o=>{if(o instanceof T.SkinnedMesh)gloves.push(o);});
 const bones=gloves.find(g=>g.name.startsWith('support'))!.skeleton.bones;
 // Bones 11 and 12 are the thumb's joints; the support fore-end axis is the view's z axis.
 const d=bones[12].getWorldPosition(new T.Vector3()).sub(bones[11].getWorldPosition(new T.Vector3())).normalize();
 return Math.acos(Math.abs(d.z))*180/Math.PI;
}

describe('13.06 support thumb lies along the fore-end',()=>{
 for(const id of ['rifleA','rifleB','operator','odin','spectre','bulldog','judge','bucky'])
  it(`${id}: the thumb's last joint runs within 55 degrees of the barrel`,()=>{
   expect(supportThumbAngle(id)).toBeLessThan(55);
  },60000);
 for(const id of ['rifleA','judge'])
  it(`${id}: no gun part reaches 3.5 mm into the support hand`,()=>{
   const r=gunInsideGlove(id,()=>true,.0035,true);
   expect(r.deep,`worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
  },120000);
});

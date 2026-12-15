import {describe,expect,it} from 'vitest';
import {Group} from 'three';
import {sharedPlaneArea} from './helpers/coplanar';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import type {GunId} from '../engine/types';

// Audit M50. Two differently coloured parts whose faces lie in the same plane z-fight: the
// depth test picks one or the other per pixel and the face shows stripes that crawl as the gun
// sways. The Phantom-style rifle's side panels sat exactly on its receiver sides (22,565 mm2 of
// shared plane per gun). Faces the first-person camera can see (sides, top, rear) may share
// at most a small sliver of plane with a face of another colour.
const MAX_SHARED_MM2=400;
function visibleSharedPlane(id:GunId){
 const v=isArsenal(id)?createArsenalView(id,g=>g,m=>m):createWeaponView(id,g=>g,m=>m),holder=new Group();holder.add(v.root);
 // The camera sits behind and above the gun: bottoms and muzzle-facing faces are never in view.
 return sharedPlaneArea(holder,{keep:n=>n.y>=-.5&&n.z>=-.5})*1e6;}

describe('M50: no z-fighting on faces the first-person camera sees',()=>{
 for(const id of ALL_GUNS)it(`${id} shares at most ${MAX_SHARED_MM2} mm2 of a visible plane with another colour`,()=>{
  expect(visibleSharedPlane(id)).toBeLessThan(MAX_SHARED_MM2);});
});

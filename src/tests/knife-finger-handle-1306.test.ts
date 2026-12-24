import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {solidProbe} from './helpers/solidProbe';
import {createKnifeView,KNIFE_GRIPS} from '../engine/rendering/KnifeView';
import {KNIFE_SKIN_IDS} from '../config/weapons';
import type {KnifeSkinId} from '../engine/types';

// 13.06 audit M44 (guard, no defect found): after M43 found pistol grips that ended above the little finger, the
// knife hand was measured the same way. On every skin each finger has 11-23 % of its surface within 4 mm of the
// handle (the karambit's index finger, through the ring, 11 %), so none hangs past the pommel or the guard. This
// keeps it so if a handle is shortened or the hand moves.
const SKINS=KNIFE_SKIN_IDS,ringed=(skin:KnifeSkinId)=>KNIFE_GRIPS[skin]==='ring';
const knife=createKnifeView(g=>g,m=>m);
/** Share of each finger's surface within 4 mm of the handle; `slide` moves the hand along the handle (metres). */
function shares(skin:KnifeSkinId,slide=0){
 knife.setSkin(skin);knife.animate(0,0,null);knife.root.updateMatrixWorld(true);
 const hand=knife.root.getObjectByName(`knife hand ${skin}`)!,mount=knife.root.getObjectByName('knife grip mount')!;
 const saved=hand.position.clone();
 if(slide){const axis=new T.Vector3(0,0,1).transformDirection(mount.matrixWorld).transformDirection(new T.Matrix4().copy(hand.parent!.matrixWorld).invert());
  hand.position.addScaledVector(axis,slide);hand.updateMatrixWorld(true);}
 const parts:T.Mesh[]=[];mount.traverse(o=>{if(o instanceof T.Mesh&&o.parent!.visible&&o.parent!.parent!.visible)parts.push(o);});
 const {distance}=solidProbe(parts);
 const out=new Map<string,number>();
 hand.traverse(o=>{if(!(o instanceof T.Mesh)||!o.name.startsWith('knife finger'))return;const p=o.geometry.attributes.position as T.BufferAttribute;let near=0;
  for(let i=0;i<p.count;i++){const w=new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);if(distance(w,.004)<.004)near++;}
  out.set(o.name,near/p.count);});
 hand.position.copy(saved);hand.updateMatrixWorld(true);
 return out;
}
const floor=(skin:KnifeSkinId,name:string)=>ringed(skin)&&name.endsWith('0')?.06:.08;
describe('13.06 audit M44: knife fingers on the handle',()=>{
 for(const skin of SKINS)it(`${skin}: every finger rests on the handle`,()=>{
  const s=shares(skin);expect(s.size).toBe(4);
  for(const [name,share] of s)expect(share,`${skin} ${name}`).toBeGreaterThan(floor(skin,name));
 },30000);
 it('catches a hand slid off the pommel end',()=>{
  // 4 cm toward the pommel leaves at least one finger past the field knife's handle. (Toward the guard the fingers
  // would sit on the guard and blade, which are knife parts too; the risk this guards is the pommel end.)
  const s=shares('field',-.04);expect([...s].some(([name,share])=>share<=floor('field',name))).toBe(true);
 },30000);
});

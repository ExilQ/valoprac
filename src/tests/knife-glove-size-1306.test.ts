import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createKnifeView,KNIFE_GRIPS} from '../engine/rendering/KnifeView';
import {KNIFE_SKIN_IDS} from '../config/weapons';
import type {KnifeSkinId} from '../engine/types';

// 13.07 (M31): the knife glove was two thirds the size of the same glove on a gun. Its fingers were
// 13–14 mm thick and 15 mm apart (firearm glove: about 21 mm thick, knuckles 19.8 mm apart) and its
// palm 62–65 mm across (firearm palm 84 mm), so the fist looked small next to the sleeve and the guns.
const SKINS=KNIFE_SKIN_IDS,ringed=(skin:KnifeSkinId)=>KNIFE_GRIPS[skin]==='ring';
const knife=createKnifeView(g=>g,m=>m);

/** Extent of a hand part along the handle axis (z of the skin group), in metres. */
function spans(skin:KnifeSkinId){
 knife.setSkin(skin);knife.animate(0,0,null);knife.root.updateMatrixWorld(true);
 const inv=knife.root.getObjectByName(`knife skin ${skin}`)!.matrixWorld.clone().invert(),out=new Map<string,[number,number]>();
 knife.root.getObjectByName(`knife hand ${skin}`)!.traverse(o=>{if(!(o instanceof T.Mesh))return;
  const p=o.geometry.attributes.position as T.BufferAttribute;let lo=Infinity,hi=-Infinity;
  for(let i=0;i<p.count;i++){const z=new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).applyMatrix4(inv).z;lo=Math.min(lo,z);hi=Math.max(hi,z);}
  out.set(o.name,[lo,hi]);});
 return out;
}

describe('13.07 knife glove matches the firearm glove',()=>{
 for(const skin of SKINS)it(`${skin}: fingers, spacing and palm at firearm-glove size`,()=>{
  const s=spans(skin),fingers=[0,1,2,3].map(f=>s.get(`knife finger ${f}`)!);
  // Index, middle and ring are 18 mm or more thick across the handle (old: 13.6–14 mm); the little finger 16 mm.
  // The karambit index goes through the ring and is kept slimmer (15.5 mm).
  fingers.forEach(([lo,hi],f)=>expect(hi-lo,`${skin} finger ${f}`).toBeGreaterThan(f===3?.016:ringed(skin)&&f===0?.015:.018));
  // Neighbouring finger centres along the handle (the ring grip's index sits in the ring, so it is left out there).
  const centres=fingers.map(([lo,hi])=>(lo+hi)/2),from=ringed(skin)?1:0;
  for(let f=from;f<3;f++)expect(Math.abs(centres[f+1]-centres[f]),`${skin} spacing ${f}`).toBeGreaterThan(.0175);
  // The palm spans the four fingers: at least 76 mm along the handle (old: 62–65 mm).
  const [lo,hi]=s.get('knife palm')!;expect(hi-lo,`${skin} palm`).toBeGreaterThan(.076);
 });
});

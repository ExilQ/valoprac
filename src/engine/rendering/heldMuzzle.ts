import type {Matrix4,Vector3} from 'three';
import type {Vec3,WeaponId} from '../types';

/** 13.53: a gun as last drawn in a bot's hands: where it ends, and where the bot holding it stands. */
export interface HeldMuzzle{at:Vector3;holder:Vector3;matrix:Matrix4;weapon:WeaponId;time:number;}
/**
 * The gun a shot came from. A bot's shot names its bot. The other player's shot in a 1:1 names nobody, so the holder standing
 * under the shooter's eye is taken, never the nearest muzzle: with bots side by side that can be the neighbour's gun.
 */
export function muzzleOf(muzzles:ReadonlyMap<number,HeldMuzzle>,shot:{bot?:number;origin:Vec3},time:number){
  const fresh=(gun:HeldMuzzle|undefined)=>gun&&Math.abs(time-gun.time)<.25?gun:null;
  if(shot.bot!==undefined)return fresh(muzzles.get(shot.bot));
  let best:HeldMuzzle|null=null,nearest=.9;
  for(const gun of muzzles.values()){const d=Math.hypot(gun.holder.x-shot.origin.x,gun.holder.z-shot.origin.z);if(d<nearest&&fresh(gun)){nearest=d;best=gun;}}
  return best;
}

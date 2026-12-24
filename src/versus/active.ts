/**
 * 13.10 real-time 1:1: the match the next training session joins. The lobby
 * (versus/store.ts) sets it; the runtime reads it without loading the menu.
 */
import {ENDED_STATUSES,type VersusLink} from './link';
import {allowsWeapon} from './rules';
import type {WeaponId} from '../engine/types';

let current:VersusLink|null=null;
export function setActiveVersus(link:VersusLink|null){current=link;}
/** The started match on `map`, if any; the runtime attaches it to a new duel session. */
export function activeVersusLink(map:string){
  const link=current;
  return link&&link.started===map&&!ENDED_STATUSES.includes(link.status)?link:null;
}
/** False while a match is on whose rules forbid `weapon`. */
export function matchAllows(weapon:WeaponId){return !current?.started||allowsWeapon(current.setup,weapon);}

import type {Settings} from '../types';
import {movementActionForKey} from '../../training/movementTools/types';
/** 13.10: the knife inspection (cosmetic) is on Y. */
export const KNIFE_INSPECT_KEY='KeyY';
/** The inspection key, or null when another control already uses Y: a rebound
 * movement/reload/weapons key, the sniper zoom key, or an enabled movement tool
 * (the movement tools' reset defaults to Y and keeps it). */
export function knifeInspectKey(settings:Pick<Settings,'bindings'|'operatorZoomBinding'|'movementTools'>):string|null{
  if(Object.values(settings.bindings).includes(KNIFE_INSPECT_KEY)||settings.operatorZoomBinding===KNIFE_INSPECT_KEY)return null;
  return movementActionForKey(settings,KNIFE_INSPECT_KEY)?null:KNIFE_INSPECT_KEY;
}

import {VALORANT_REFERENCE} from '../../config/valorantReference';
import type {WeaponProfile} from '../../config/weapons';
import {Weapon as EngineWeapon} from '../../../packages/vwe-physics/src/weapons/Weapon';
import type {ReferenceSpreadRules} from '../../../packages/vwe-physics/src/weapons/types';
/** VWE 6.3: the weapon model runs on VWE-physics. valoprac supplies its weapon
 * table (WeaponProfile) and the VALORANT reference spread constants. */
export class Weapon extends EngineWeapon<WeaponProfile> {
  protected override get referenceRules():ReferenceSpreadRules{return VALORANT_REFERENCE;}
}

/** VWE 6.3: the weapon data the weapon model reads. A game passes its own
 * weapon table; any object with these fields works. Angles are degrees. */
export interface ReferenceSpread {
 /** First-shot spread, standing, hip fire (deg). */
 first:number;
 /** Maximum spread from firing, standing, hip fire (deg). */
 max:number;
 /** Aim-down-sights (alternate fire) first-shot and maximum spread (deg). */
 adsFirst?:number;adsMax?:number;
 /** Crouched spread multiplier (crouched first/max = standing x this). */
 crouch:number;
 /** Movement penalties added on top (deg): crouch-moving, walking, running, airborne. */
 penalties:{crouch:number;walk:number;run:number;air:number};
}
/** Global constants of the reference spread rules. */
export interface ReferenceSpreadRules {
 /** Fraction of running speed below which movement adds no spread. */
 deadzone:number;
 /** Fraction of running speed that still counts as walking. */
 walkAccuracy:number;
 landing:{spread:number};
}
export interface AltFireSpec {
 kind:'ads'|'burst'|'pellets'|'airburst';
 rate:number;
 burst?:{count:number;rate:number};
 pellets?:number;
}
export interface WeaponSpec {
 id:string;
 fireMode:'auto'|'semi'|'bolt'|'melee';
 fireRate:number;adsFireRate:number;adsZoom:number;equipTime:number;reserve:number;adsTransition:number;
 magazine:number;reloadTime:number;firstSpread:number;movementSpread:number;walkingSpread?:number;
 /** Total no-bloom hip-fire half-cone at full crouch movement speed, in degrees. */
 crouchMovingSpread?:number;
 airSpread:number;bloomPerShot:number;maxBloom:number;bloomRecovery:number;resetTime:number;
 recoilRecovery:number;recoveryDelay:number;cameraScale:number;randomness:number;
 crouchSpread:number;crouchRecoil:number;adsSpread:number;
 yawSwitchTime:number;yawSwitchChance:number;protectedBullets:number;
 recoil:readonly (readonly [number,number])[];
 alt?:AltFireSpec;spinUp?:{from:number;to:number;seconds:number};
 tightenShots?:number;reloadPerRound?:number;reloadByMissing?:readonly number[];
}
/** The trigger and scope input of one tick. */
export interface WeaponInput {
 fire:boolean;ads:boolean;reload:boolean;
 firePresses?:number;scopePresses?:number;zoomPresses?:number;scopeHeld?:boolean;
}
export interface ScopeSettings {operatorScopeMode:'hold'|'toggle';operatorAutoRescope:boolean;}
/** What spread reads from the shooter's movement. */
export interface SpreadMover {
 speed:number;crouch:number;grounded:boolean;accuracyLimit:number;
 profile:{accuracyVelocityThreshold:number;maxSpeed:number;walkModifier:number;crouchModifier:number};
}

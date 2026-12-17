import type * as T from 'three';

/** Turn of the flash about the bore from one shot to the next, in radians. */
export const FLASH_TURN_PER_SHOT=1.7;
/** Share of its length and width the flash loses at full aim. */
export const FLASH_ADS_SHRINK=.5;

/**
 * Pose the first-person muzzle flash for a shot.
 *
 * 13.13 audit M74: the flash is a cone along its local y, laid along the bore by rotation.x = -90 degrees. The
 * per-shot turn was written to rotation.z, which three.js applies before rotation.x, so it swung the cone's axis
 * across the horizontal plane: from the first shot of a magazine (magazineShot 1) the flash pointed left, then back
 * at the shooter (shot 2), then right. The turn now goes to rotation.y, about the cone's own axis. The aim shrink
 * also scaled the cone about its middle, so at full aim its base stood up to 2 cm ahead of the muzzle; it now
 * shrinks about the base, which stays where the model put it.
 */
export function poseMuzzleFlash(muzzle:T.Mesh,magazineShot:number,ads:number){
 const half=((muzzle.geometry as T.ConeGeometry).parameters?.height??0)/2;
 const base=(muzzle.userData.flashBase??=muzzle.position.z+half) as number,scale=1-ads*FLASH_ADS_SHRINK;
 muzzle.scale.setScalar(scale);
 muzzle.position.z=base-half*scale;
 muzzle.rotation.set(-Math.PI/2,magazineShot*FLASH_TURN_PER_SHOT,0);
}

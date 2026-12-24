import type {WeaponProfile} from '../../config/weapons';
import {swayStep} from '../../config/gunplay';
import {Recoil} from '../recoil/Recoil';
import type {SeededRandom} from '../../../packages/vwe-physics/src/step/random';

/** What the shooter is doing when a shot kicks: 0..1 each. `scaledTop` (recoil-v19) lets it move the top of the spray too. */
export interface KickStance {run:number;ads:number;scaledTop?:boolean;}
const STILL:KickStance={run:0,ads:0};
/** Share of the recoil the camera shows: part of it from the hip, all of it aimed ("Crosshair follows recoil"). */
export const recoilFollow=(profile:WeaponProfile,ads:number)=>profile.gunplay?profile.gunplay.hipFollow+(1-profile.gunplay.hipFollow)*Math.min(1,Math.max(0,ads)):1;

/**
 * gunplay-v17 recoil: the climb follows the weapon's curve and stops at its top, and after the protected bullets the
 * spray sways toward one side up to a limit. Once the switch time has passed, every bullet may turn it to the other side.
 */
export class GunplayRecoil extends Recoil {
  /** Sideways recoil of this spray before the player's compensation (deg). */
  sway=0;
  override kick(index:number,profile:WeaponProfile,rng:SeededRandom,crouch:number,time=0,stance:KickStance=STILL){
    const g=profile.gunplay;if(!g){super.kick(index,profile,rng,crouch,time);return;}
    if(index===0){this.horizontalDirection=rng.next()<.5?-1:1;this.nextSwitchAt=time+profile.yawSwitchTime;this.sway=0;}
    if(index>=profile.protectedBullets&&time+1e-9>=this.nextSwitchAt&&rng.next()<profile.yawSwitchChance){
      this.horizontalDirection*=-1;this.switches++;this.nextSwitchAt=time+profile.yawSwitchTime;}
    const [step0,side]=profile.recoil[Math.min(index,profile.recoil.length-1)],scale=(1+(profile.crouchRecoil-1)*crouch)*(1+(g.ads-1)*stance.ads),jitter=profile.randomness;
    // recoil-v19: the top moves with the stance as the kicks do: running climbs higher, crouching and aiming stay lower.
    const run=1+(g.run-1)*stance.run,reached=stance.scaledTop?this.pitch/(run*scale):this.pitch;
    // At the top of the spray a kick only makes up what has settled since the last one, so the pattern stays level.
    const rise=g.top===undefined?step0:Math.min(step0,Math.max(0,g.top-reached));
    const step=index<profile.protectedBullets?side*this.horizontalDirection:swayStep(this.sway,this.horizontalDirection,side,g.width);
    this.sway+=step;
    this.pitch+=(rise*run+rng.range(-jitter,jitter)*.35)*scale;
    this.yaw+=(step+rng.range(-jitter,jitter)*.3)*scale;
    this.cameraPitch=this.pitch*profile.cameraScale;this.cameraYaw=this.yaw*profile.cameraScale;
  }
  /** While the camera shows only part of the recoil, the mouse moves the view and the bullets alike and leaves the recoil to settle by itself. */
  counter(pitchDelta:number,yawDelta:number,follow:number,scale:number):readonly [number,number]{
    if(follow>=.999)return this.compensate(pitchDelta,yawDelta,scale);
    this.compensationPitch+=pitchDelta;this.compensationYaw+=yawDelta;return [pitchDelta,yawDelta];
  }
}

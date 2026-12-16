/** VWE 6.3: recoil kick, side switching, recovery and compensation, moved from valoprac. */
import type {WeaponSpec} from './types';
import type {SeededRandom} from '../step/random';
export class Recoil {
  horizontalDirection=1;nextSwitchAt=0;switches=0;pitch=0;yaw=0;cameraPitch=0;cameraYaw=0;compensationPitch=0;compensationYaw=0;
  kick(index:number,profile:WeaponSpec,rng:SeededRandom,crouch:number,time=0){
    if(index===0){this.horizontalDirection=rng.next()<0.5?-1:1;this.nextSwitchAt=time+profile.yawSwitchTime;}
    if(index>=profile.protectedBullets&&time+1e-9>=this.nextSwitchAt){
      if(rng.next()<profile.yawSwitchChance){this.horizontalDirection*=-1;this.switches++;}
      this.nextSwitchAt=time+profile.yawSwitchTime;
    }
    const pattern=profile.recoil[Math.min(index,profile.recoil.length-1)];const scale=1+(profile.crouchRecoil-1)*crouch;
    const pitch=(pattern[0]+rng.range(-profile.randomness,profile.randomness)*0.35)*scale;
    // The side is stateful. Small angular jitter does not choose a fresh side each bullet.
    const horizontal=index<profile.protectedBullets?pattern[1]:Math.abs(pattern[1])*this.horizontalDirection;
    const yaw=(horizontal+rng.range(-profile.randomness,profile.randomness)*0.3)*scale;
    this.pitch+=pitch;this.yaw+=yaw;this.cameraPitch=this.pitch*profile.cameraScale;this.cameraYaw=this.yaw*profile.cameraScale;
  }
  /**
   * VWE 4.4: true when recover() would only write back the values already held, so a holstered gun
   * at rest can skip it (and its exp call) and stay bit-for-bit the same. Signed zeros count.
   */
  atRest(profile:WeaponSpec){
    return Object.is(this.pitch,0)&&Object.is(this.yaw,0)&&profile.recoilRecovery>=0
      &&Object.is(this.cameraPitch,0*profile.cameraScale)&&Object.is(this.cameraYaw,0*profile.cameraScale);
  }
  recover(dt:number,profile:WeaponSpec,sinceShot:number){
    if(sinceShot<profile.recoveryDelay)return;
    const factor=Math.exp(-profile.recoilRecovery*dt);this.pitch*=factor;this.yaw*=factor;
    this.cameraPitch=this.pitch*profile.cameraScale;this.cameraYaw=this.yaw*profile.cameraScale;
  }
  // Consume compensated kick first. Recovery never writes to the user's base aim.
  compensate(pitchDelta:number,yawDelta:number,scale:number){
    this.compensationPitch+=pitchDelta;this.compensationYaw+=yawDelta;
    let rp=pitchDelta,ry=yawDelta;
    const cp=this.pitch*scale,cy=this.yaw*scale;
    if(cp*rp<0){const amount=Math.min(Math.abs(cp),Math.abs(rp))*Math.sign(rp);this.pitch+=amount/scale;rp-=amount;}
    if(cy*ry<0){const amount=Math.min(Math.abs(cy),Math.abs(ry))*Math.sign(ry);this.yaw+=amount/scale;ry-=amount;}
    this.cameraPitch=this.pitch*scale;this.cameraYaw=this.yaw*scale;
    return [rp,ry] as const;
  }
}

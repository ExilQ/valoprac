import type { InputState } from '../types';
import type { Movement } from './Movement';
export class Braking {
  releaseTime:number|null=null;thresholdTime:number|null=null;initialSpeed:number|null=null;
  stopTime:number|null=null;initialVX=0;private initialVZ=0;windowEnd:number|null=null;
  kind:'neutral'|'opposite'|null=null;private previousInputX=0;private previousInputZ=0;active=false;shotRecorded=false;
  /** tapRelease (13.11): only letting go of keys that pushed along the motion starts an episode. Letting go of a
   * counter-strafe tap that still opposes the motion continues the current one, so it stays 'opposite' and keeps
   * its release time. The previous keys' world direction uses this tick's yaw; no extra state (checksummed). */
  // 13.11: where the current run began and how far it went before this episode's release (wide-swing drill).
  // Private fields stay out of the replay checksum (Object.keys), so earlier replays hash as before.
  #runStartX=0;#runStartZ=0;#runDistance:number|null=null;
  /** Horizontal metres from the start of the run (keys pressed, or pressed the other way) to the release. */
  get runDistance(){return this.#runDistance;}
  update(input:InputState,yaw:number,movement:Movement,time:number,threshold=movement.profile.accuracyVelocityThreshold,tapRelease=false){
    const x=input.strafe*Math.cos(yaw)-input.forward*Math.sin(yaw),z=-input.forward*Math.cos(yaw)-input.strafe*Math.sin(yaw);
    const px=this.previousInputX*Math.cos(yaw)-this.previousInputZ*Math.sin(yaw),pz=-this.previousInputZ*Math.cos(yaw)-this.previousInputX*Math.sin(yaw);
    const counterRelease=tapRelease&&this.active&&this.thresholdTime===null&&px*movement.velocity.x+pz*movement.velocity.z<0;
    const had=this.previousInputX!==0||this.previousInputZ!==0;
    const neutral=input.strafe===0&&input.forward===0;
    const reversed=input.strafe*this.previousInputX+input.forward*this.previousInputZ<0;
    if(movement.grounded&&had&&(neutral||reversed)&&movement.speed>threshold&&!counterRelease){
      this.releaseTime=time;
      this.thresholdTime=null;
      this.windowEnd=null;
      this.stopTime=null;
      this.initialVX=movement.velocity.x;
      this.initialVZ=movement.velocity.z;
      this.initialSpeed=movement.speed;
      this.#runDistance=Math.hypot(movement.position.x-this.#runStartX,movement.position.z-this.#runStartZ);
      this.kind=reversed?'opposite':'neutral';
      this.active=true;
      this.shotRecorded=false;
    }
    if(this.active&&this.thresholdTime===null&&!neutral&&x*movement.velocity.x+z*movement.velocity.z<0)this.kind='opposite';
    if(this.active&&this.thresholdTime===null&&movement.grounded&&movement.speed<=threshold)this.thresholdTime=time;
    if(this.active&&this.releaseTime!==null&&time-this.releaseTime>1.5)this.active=false;
    if(!neutral&&(!had||reversed)){this.#runStartX=movement.position.x;this.#runStartZ=movement.position.z;}
    this.previousInputX=input.strafe;this.previousInputZ=input.forward;
  }
  observe(movement:Movement,time:number,threshold=movement.profile.accuracyVelocityThreshold){
    if(!this.active)return;
    if(this.thresholdTime===null&&movement.grounded&&movement.speed<=threshold)this.thresholdTime=time;
    if(this.thresholdTime!==null&&this.windowEnd===null&&(!movement.grounded||movement.speed>threshold))this.windowEnd=time;
    if(this.stopTime===null&&(movement.speed<0.02||movement.velocity.x*this.initialVX+movement.velocity.z*this.initialVZ<=0))this.stopTime=time;
  }
  get fullDuration(){return this.stopTime!==null&&this.releaseTime!==null?this.stopTime-this.releaseTime:null;}
  get duration(){return this.thresholdTime!==null&&this.releaseTime!==null?this.thresholdTime-this.releaseTime:null;}
}

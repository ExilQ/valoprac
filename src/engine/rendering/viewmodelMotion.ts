/**
 * 12.59 first-person weapon motion, modelled on VALORANT's viewmodel:
 *  - the gun trails the camera when you turn (springy lag with a slight roll);
 *  - it bobs in a small figure-eight once per step, timed by distance moved,
 *    so walking (Shift) bobs slower and smaller than running;
 *  - it tilts toward the side you strafe to;
 *  - it dips when you land (harder landings dip more) and when you crouch;
 *  - 13.10: while the body goes down or up it trails the move a little and
 *    cants, then settles once the crouch is complete, instead of sliding
 *    rigidly with the camera.
 * Aiming down sights damps nearly all of it. Everything here is cosmetic: it
 * moves the weapon model only, never the camera, aim, spread or recoil.
 */
export const VIEWMODEL_MOTION={
  /** Lag per rad/s of turning (m) and its limit. */
  swayPerRad:.0042,swayLimit:.03,swayRoll:.0175,
  /** Spring stiffness (1/s²) and damping ratio (<1 overshoots a little). */
  stiffness:150,damping:.72,
  /** Metres per step and figure-eight size (m) at full run speed. */
  stepLength:1.05,bobX:.0055,bobY:.0042,bobRoll:.012,runSpeed:5.4,
  strafeRoll:.045,strafeShift:.0035,
  landKick:.0045,landLimit:.022,airLift:.004,crouchDip:.011,
  /** Crouch transition (13.10): lift (m) and cant (rad) per crouch-amount/s; a full 0.275 s crouch moves 3.6/s. */
  crouchLag:.0014,crouchCant:.006,
  /** One-frame view change (rad) treated as a reset rather than a turn. */
  viewJump:1.2,
  /** Share of the motion left at full ADS. */
  adsKeep:.12,
} as const;

export interface ViewmodelMotionInput {
  dt:number;yaw:number;pitch:number;
  /** World velocity (m/s); y is vertical. */
  velocity:{x:number;y:number;z:number};
  grounded:boolean;crouch:number;ads:number;
}
export interface ViewmodelOffset {x:number;y:number;z:number;pitch:number;yaw:number;roll:number}

class Spring {
  value=0;speed=0;
  step(target:number,dt:number,stiffness:number=VIEWMODEL_MOTION.stiffness,ratio:number=VIEWMODEL_MOTION.damping){
    const damping=2*Math.sqrt(stiffness)*ratio;
    // Fixed sub-steps keep the spring stable on slow frames.
    const n=Math.max(1,Math.ceil(dt/(1/240)));const h=dt/n;
    for(let i=0;i<n;i++){this.speed+=(stiffness*(target-this.value)-damping*this.speed)*h;this.value+=this.speed*h;}
    return this.value;
  }
  reset(){this.value=0;this.speed=0;}
}

const clamp=(x:number,limit:number)=>Math.max(-limit,Math.min(limit,x));

export class ViewmodelMotion {
  private swayX=new Spring();private swayY=new Spring();private roll=new Spring();
  private tiltRoll=new Spring();private tiltX=new Spring();private vertical=new Spring();private moving=new Spring();private crouchCant=new Spring();
  private phase=0;private lastCrouch:number|null=null;private lastYaw:number|null=null;private lastPitch=0;private wasGrounded=true;private fallSpeed=0;
  readonly offset:ViewmodelOffset={x:0,y:0,z:0,pitch:0,yaw:0,roll:0};

  reset(){for(const s of [this.swayX,this.swayY,this.roll,this.tiltRoll,this.tiltX,this.vertical,this.moving,this.crouchCant])s.reset();
    this.phase=0;
    this.lastCrouch=null;
    this.lastYaw=null;
    this.wasGrounded=true;
    this.fallSpeed=0;
    Object.assign(this.offset,{x:0,y:0,z:0,pitch:0,yaw:0,roll:0});}

  /** True while any part is still moving (the renderer keeps drawing). */
  get settling(){return Math.abs(this.swayX.speed)+Math.abs(this.swayY.speed)+Math.abs(this.vertical.speed)+Math.abs(this.tiltRoll.speed)+Math.abs(this.moving.speed)+Math.abs(this.crouchCant.speed)>1e-4||Math.abs(this.offset.x)+Math.abs(this.offset.y)+Math.abs(this.offset.roll)>1e-4;}

  update(input:ViewmodelMotionInput):ViewmodelOffset{
    const M=VIEWMODEL_MOTION,dt=Math.min(.05,Math.max(0,input.dt));
    if(dt===0)return this.offset;
    // Turning: angular velocity → the gun trails behind the view.
    if(this.lastYaw===null){this.lastYaw=input.yaw;this.lastPitch=input.pitch;}
    let yawStep=Math.atan2(Math.sin(input.yaw-this.lastYaw),Math.cos(input.yaw-this.lastYaw)),pitchStep=input.pitch-this.lastPitch;
    // A view reset (new round, respawn, replay seek) jumps the angle in one
    // frame; that is not a turn, so it must not kick the gun.
    if(Math.abs(yawStep)>M.viewJump||Math.abs(pitchStep)>M.viewJump){yawStep=0;pitchStep=0;}
    const yawRate=yawStep/dt,pitchRate=pitchStep/dt;
    this.lastYaw=input.yaw;this.lastPitch=input.pitch;
    // Yaw grows when turning left; the gun lags to the right (+X) and rolls with the turn.
    const sx=this.swayX.step(clamp(yawRate*M.swayPerRad,M.swayLimit),dt),sy=this.swayY.step(clamp(-pitchRate*M.swayPerRad,M.swayLimit),dt);
    const sr=this.roll.step(clamp(yawRate*M.swayPerRad,M.swayLimit)/M.swayLimit*M.swayRoll,dt);
    // Movement in view axes: forward is -Z at yaw 0, right is +X.
    const c=Math.cos(input.yaw),s=Math.sin(input.yaw),right=input.velocity.x*c-input.velocity.z*s;
    const ground=input.grounded?1:0,speed=Math.hypot(input.velocity.x,input.velocity.z)*ground;
    const amount=this.moving.step(Math.min(1,speed/M.runSpeed),dt,60,1);
    // One figure-eight per two steps, advanced by distance (no clock).
    this.phase=(this.phase+speed*dt/M.stepLength*Math.PI)%(4*Math.PI);
    const tilt=this.tiltRoll.step(clamp(right/M.runSpeed,1)*M.strafeRoll*ground,dt,90,.9),shift=this.tiltX.step(clamp(right/M.runSpeed,1)*M.strafeShift,dt,90,.9);
    // Landing: kick the vertical spring down in proportion to the fall speed.
    if(!input.grounded)this.fallSpeed=Math.max(0,-input.velocity.y);
    if(input.grounded&&!this.wasGrounded&&this.fallSpeed>1)this.vertical.speed-=Math.min(M.landLimit*40,this.fallSpeed*M.landKick*40);
    this.wasGrounded=input.grounded;
    // Crouch rate (+ going down). A jump in the crouch amount (reset, restore) is not a crouch.
    const crouchStep=this.lastCrouch===null||Math.abs(input.crouch-this.lastCrouch)>.5?0:input.crouch-this.lastCrouch;this.lastCrouch=input.crouch;
    const crouchRate=Math.max(-4,Math.min(4,crouchStep/dt));
    const v=this.vertical.step((input.grounded?0:M.airLift)-M.crouchDip*input.crouch+M.crouchLag*crouchRate,dt,110,.6);
    const cant=this.crouchCant.step(M.crouchCant*crouchRate,dt,70,.55);
    const keep=1-(1-M.adsKeep)*Math.min(1,Math.max(0,input.ads));
    const bx=Math.sin(this.phase/2)*M.bobX*amount,by=-(1-Math.cos(this.phase))/2*M.bobY*amount,br=Math.sin(this.phase/2)*M.bobRoll*amount;
    const o=this.offset;
    o.x=(sx+bx+shift)*keep;o.y=(sy+by+Math.max(-M.landLimit,v))*keep;o.z=0;
    o.pitch=(-sy*1.6+v*.8)*keep;o.yaw=sx*1.2*keep;o.roll=(sr+br-tilt+cant)*keep;
    return o;
  }
}

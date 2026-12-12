import {square,simPow} from '../math/deterministic';
/**
 * 12.58 VALORANT-style locomotion for bots (character geometry
 * 'field-agent-4'). The older gait swung the legs forward and back on a clock
 * whatever the direction, so a strafing bot "walked forward while sliding
 * sideways" and its feet skated. This gait:
 *  - advances the step cycle by distance travelled, so a walking bot steps
 *    slower than a running one and a stopping bot settles;
 *  - always keeps one foot planted: a two-bone leg solve bends the knee so the
 *    planted foot stays exactly where it landed while the body passes over it,
 *    in whatever direction the bot moves (A/D strafing is a sideways step,
 *    backing up steps backwards);
 *  - swings the free leg through with a knee lift, keeps the pelvis bob small,
 *    leans the torso into the motion and counter-swings the arms.
 * It is a pure function of the cycle phase, velocity and crouch, so the
 * hitboxes that follow the pose stay deterministic for replays.
 */
export const GAIT={
  /** Tailored rig: thigh and shin lengths (hip to sole .79 m). */
  thigh:.37,shin:.42,runSpeed:5.4,
  /** Metres per full cycle (two steps): nearly still, running forward, running sideways. */
  minCycle:.9,runCycle:1.9,strafeCycle:1.45,
  /** Pelvis lowered at a walk and at a run (m): the knees stay softly bent. */
  walkSink:.025,runSink:.06,
  /** Extra pelvis drop allowed at the ends of a long stride (m); beyond it the foot may lift slightly instead of the head bobbing. */
  maxExtraDrop:.018,
  /** Furthest a foot reaches sideways from under its hip (half the hip spacing). */
  sideReach:.1,
  kneeLift:1.0,thighLift:.3,lean:.09,roll:.03,arm:.75,
} as const;
const LEG=GAIT.thigh+GAIT.shin;

/**
 * 13.10 (field-agent-9) crouch stance at full crouch. The hips sink `drop` and sit
 * `back` behind the feet, the torso leans `lean` forward about the hip line
 * (`pivot` above the ground in the upper body's frame), the feet stand `stagger`
 * apart front to back and `wide` further out, crouched steps are `stride`
 * shorter and the swinging leg lifts `lift` less (the knees are already bent). The head ends 0.43 m lower, where the older crouch put it.
 */
export const CROUCH_STANCE={drop:.4,back:.14,lean:.26,pivot:.82,stagger:.05,wide:.035,stride:.3,lift:.55,arms:.7} as const;

export interface GaitPose {
  leftHipX:number;rightHipX:number;leftHipZ:number;rightHipZ:number;
  leftKnee:number;rightKnee:number;hipDrop:number;upperY:number;upperX:number;upperZ:number;
  leftArm:number;rightArm:number;
  /** Crouch stance only: hips and torso offset along the body's forward axis (m). */
  hipShift:number;upperShift:number;
}

const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x));
const smooth=(x:number)=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
/** How far into the crouch stance the body is: the linear crouch amount eased in and out,
 * so the body starts and settles softly instead of moving at one speed and stopping dead. */
export function crouchStance(crouch:number){return smooth(crouch);}
/** Forward torso lean of the crouch stance (radians) at crouch amount `crouch`. */
export function crouchLean(crouch:number){return CROUCH_STANCE.lean*crouchStance(crouch);}
/** Cycle length (m): longer strides running forward, quicker steps sideways. */
export function gaitCycle(speed:number,lateral=0){
  const full=GAIT.runCycle+(GAIT.strafeCycle-GAIT.runCycle)*lateral*lateral;
  return GAIT.minCycle+(full-GAIT.minCycle)*simPow(Math.min(1,Math.max(0,speed)/GAIT.runSpeed),.8);
}
/** Cycle radians gained over `dt` at `speed` m/s (`lateral`: |sideways share| 0–1). */
export function gaitAdvance(speed:number,dt:number,lateral=0){
  const s=Math.max(0,speed);return s*Math.max(0,dt)/gaitCycle(s,lateral)*2*Math.PI;
}

interface Angles {x:number;z:number;knee:number}
/**
 * Hip and knee angles that put the sole at `along` metres along the travel
 * direction (ux, uz) and `height` below the hip. Negative hip X swings a leg
 * toward +Z, positive hip Z toward +X; the knee only folds forward (+Z).
 */
function plant(along:number,height:number,ux:number,uz:number,ahead=0,out=0):Angles{
  // Sideways the feet stay on their own side of the body (VALORANT's A/D
  // shuffle never crosses the legs), so lateral reach is capped and a
  // side-stepping foot may glide a little instead. `ahead` and `out` move the
  // foot forward of and out from under its hip (crouch stance).
  const lateral=clamp(along*ux,-GAIT.sideReach,GAIT.sideReach)+out,sagittal=along*uz+ahead;
  const z=Math.asin(clamp(lateral/LEG,-.9,.9));
  const h=height/Math.cos(z),d=Math.min(LEG-1e-6,Math.hypot(sagittal,h));
  const knee=Math.PI-Math.acos(clamp((square(GAIT.thigh)+square(GAIT.shin)-d*d)/(2*GAIT.thigh*GAIT.shin),-1,1));
  const offset=Math.acos(clamp((square(GAIT.thigh)+d*d-square(GAIT.shin))/(2*GAIT.thigh*d),-1,1));
  return {x:-(Math.atan2(sagittal,h)+offset),z,knee};
}

/** One leg at cycle fraction `p`: planted for the first half, swinging for the second. */
function leg(p:number,stride:number,height:number,ux:number,uz:number,amount:number,ahead=0,out=0):Angles{
  if(p<.5)return plant(stride/2-stride*p*2,height,ux,uz,ahead,out);
  const u=(p-.5)*2,ease=(1-Math.cos(Math.PI*u))/2,arc=Math.sin(Math.PI*u);
  const from=plant(-stride/2,height,ux,uz,ahead,out),to=plant(stride/2,height,ux,uz,ahead,out);
  return {x:from.x+(to.x-from.x)*ease-GAIT.thighLift*arc*amount,z:from.z+(to.z-from.z)*ease,knee:from.knee+(to.knee-from.knee)*ease+GAIT.kneeLift*arc*amount};
}

/**
 * `stance` (field-agent-9) makes the crouch part of the leg solve: the hips sink
 * and the planted foot still lands on the ground, standing or crouch-walking.
 * Without it (up to field-agent-8) fixed hip and knee angles are added on top.
 */
export function gaitPose(phase:number,vx:number,vz:number,crouch:number,stance=false):GaitPose{
  if(stance)return stancePose(phase,vx,vz,crouch);
  const speed=Math.hypot(vx,vz),amount=Math.min(1,speed/GAIT.runSpeed);
  // Below ~0.6 m/s the legs ease back to standing so a settling bot does not stay mid-stride.
  const settle=smooth(speed/.6),ux=speed>1e-6?vx/speed:0,uz=speed>1e-6?vz/speed:0;
  const stride=gaitCycle(speed,Math.abs(ux))/2*settle;
  const sink=(GAIT.walkSink+(GAIT.runSink-GAIT.walkSink)*amount)*settle,height=LEG-sink;
  const p=((phase/(2*Math.PI))%1+1)%1;
  const left=leg(p,stride,height,ux,uz,settle),right=leg((p+.5)%1,stride,height,ux,uz,settle);
  // The pelvis sits so the lower foot touches the ground (the planted foot,
  // whose knee solve already targets `height`), so it never pops.
  const reach=(l:Angles)=>GAIT.thigh*Math.cos(Math.hypot(l.x,l.z))+GAIT.shin*Math.cos(Math.hypot(l.x+l.knee,l.z));
  const drop=Math.min(sink+GAIT.maxExtraDrop*settle,Math.max(0,LEG-Math.max(reach(left),reach(right))));
  const swing=(left.x-right.x)/2;
  return {
    leftHipX:left.x-.7*crouch,rightHipX:right.x-.7*crouch,leftHipZ:left.z,rightHipZ:right.z,
    leftKnee:left.knee+1.25*crouch,rightKnee:right.knee+1.25*crouch,
    hipDrop:drop,upperY:-.43*crouch-drop,
    upperX:GAIT.lean*amount*settle*uz,upperZ:-GAIT.roll*amount*settle*ux,
    // Arms swing against the legs along the direction of travel (not when side-stepping).
    leftArm:-swing*GAIT.arm*Math.abs(uz),rightArm:swing*GAIT.arm*Math.abs(uz),
    hipShift:0,upperShift:0,
  };
}

function stancePose(phase:number,vx:number,vz:number,crouch:number):GaitPose{
  const S=CROUCH_STANCE,c=crouchStance(crouch),speed=Math.hypot(vx,vz),amount=Math.min(1,speed/GAIT.runSpeed);
  const settle=smooth(speed/.6),ux=speed>1e-6?vx/speed:0,uz=speed>1e-6?vz/speed:0;
  // Crouched steps are shorter (and so quicker for the same speed).
  const stride=gaitCycle(speed,Math.abs(ux))/2*settle*(1-S.stride*c);
  const sink=(GAIT.walkSink+(GAIT.runSink-GAIT.walkSink)*amount)*settle,lower=S.drop*c,height=LEG-sink-lower;
  // The feet sit `back` ahead of the hips; standing still they also part front to back and a little wider.
  const ahead=S.back*c,stagger=S.stagger*c*(1-settle),wide=S.wide*c;
  const p=((phase/(2*Math.PI))%1+1)%1,swingLift=settle*(1-S.lift*c);
  const left=leg(p,stride,height,ux,uz,swingLift,ahead+stagger,-wide),right=leg((p+.5)%1,stride,height,ux,uz,swingLift,ahead-stagger,wide);
  // As in the upright gait, the pelvis sits so the lower foot touches the ground.
  const reach=(l:Angles)=>GAIT.thigh*Math.cos(Math.hypot(l.x,l.z))+GAIT.shin*Math.cos(Math.hypot(l.x+l.knee,l.z));
  const drop=Math.min(sink+lower+GAIT.maxExtraDrop*settle,Math.max(0,LEG-Math.max(reach(left),reach(right))));
  const swing=(left.x-right.x)/2,lean=S.lean*c;
  return {
    leftHipX:left.x,rightHipX:right.x,leftHipZ:left.z,rightHipZ:right.z,leftKnee:left.knee,rightKnee:right.knee,
    hipDrop:drop,
    // The torso pivots about the hip line, not the ground, so leaning does not throw the head forward.
    upperY:-drop+S.pivot*(1-Math.cos(lean)),upperShift:-ahead-S.pivot*Math.sin(lean),hipShift:-ahead,
    upperX:GAIT.lean*amount*settle*uz+lean,upperZ:-GAIT.roll*amount*settle*ux,
    // The arms hang from the shoulders rather than tilting with the torso.
    leftArm:-swing*GAIT.arm*Math.abs(uz)+S.arms*lean,rightArm:swing*GAIT.arm*Math.abs(uz)+S.arms*lean,
  };
}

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

/**
 * 13.10 (field-agent-9) footwork. Measured on the older gait, the planted foot slid along
 * the floor at 77% of the body's speed strafing and 85% on diagonals (12% running forward),
 * because a sideways foot could only reach 0.1 m either side of its hip; and a body turning
 * on the spot spun its feet on the floor. Now:
 *  - a running foot is planted for `runDuty` of the cycle, not half (a run has a moment
 *    with both feet off the ground), so it travels less while planted;
 *  - side-stepping the feet part (`shuffleOut` from the hips at most, never closer than
 *    `shuffleIn` inside them: still no crossing) and step quicker (`strafeCycle`) and
 *    lower (`shuffleLift` less lift);
 *  - the hips turn up to `twist` toward a diagonal so those steps go along the legs;
 *  - standing, the legs stay planted while the upper body turns up to `idleTwist`, then
 *    step around to face it (`turnRate`). Moving, the hips follow at `turnRate`, never
 *    more than `maxTwist` from the shoulders.
 */
export const FOOTWORK={runDuty:.34,strafeCycle:1.3,shuffleOut:.38,shuffleIn:.07,shuffleLift:.45,twist:.75,idleTwist:.8,maxTwist:1.05,turnRate:8,turnStep:1.2,
  /** Swing foot clearance at a run (m), and the pelvis dip at mid-stance (m). */
  clearance:.12,bob:.02,
  /** Hip joints' distance from the centre line (tailored rig). */
  hipX:.13*.86} as const;
/** Share of the cycle a foot is planted at `speed` (half at a walk, `runDuty` at a full run). */
export function footDuty(speed:number){return .5-(.5-FOOTWORK.runDuty)*simPow(Math.min(1,Math.max(0,speed)/GAIT.runSpeed),1.5);}
/** field-agent-9 cycle length (m): as gaitCycle with quicker sideways steps, and shorter crouched steps. */
export function footworkCycle(speed:number,lateral=0,crouch=0){
  const full=GAIT.runCycle+(FOOTWORK.strafeCycle-GAIT.runCycle)*lateral*lateral;
  return (GAIT.minCycle+(full-GAIT.minCycle)*simPow(Math.min(1,Math.max(0,speed)/GAIT.runSpeed),.8))*(1-CROUCH_STANCE.stride*crouchStance(crouch));
}
/** Hip turn (rad, relative to the shoulders) that lines the legs up with travel at body-frame
 * direction (ux, uz): toward a diagonal, none running straight or sideways (so A/D reversals
 * never swing the hips round). */
export function travelTwist(ux:number,uz:number){return FOOTWORK.twist*2*ux*uz;}

export interface GaitPose {
  leftHipX:number;rightHipX:number;leftHipZ:number;rightHipZ:number;
  leftKnee:number;rightKnee:number;hipDrop:number;upperY:number;upperX:number;upperZ:number;
  leftArm:number;rightArm:number;
  /** Crouch stance only: hips and torso offset along the body's forward axis (m). */
  hipShift:number;upperShift:number;
}

/** VWE 4.3: a pose to write into, so a caller that poses every tick keeps one instead of getting a new object each time. */
export const emptyGaitPose=():GaitPose=>({leftHipX:0,rightHipX:0,leftHipZ:0,rightHipZ:0,leftKnee:0,rightKnee:0,hipDrop:0,upperY:0,upperX:0,upperZ:0,
  leftArm:0,rightArm:0,hipShift:0,upperShift:0});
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
export function gaitAdvance(speed:number,dt:number,lateral=0,footwork=false,crouch=0){
  const s=Math.max(0,speed);return s*Math.max(0,dt)/(footwork?footworkCycle(s,lateral,crouch):gaitCycle(s,lateral))*2*Math.PI;
}

interface Angles {x:number;z:number;knee:number}
// VWE 3: leg solves write into these module scratch objects instead of returning new ones (about 5 KB
// of garbage per tick with four bots). Each solve reads its inputs before the next one writes.
const angles=():Angles=>({x:0,z:0,knee:0});
const PLANT_FROM=angles(),PLANT_TO=angles(),LEFT=angles(),RIGHT=angles(),AIR_LEAD=angles(),AIR_TRAIL=angles();
/**
 * Hip and knee angles that put the sole at `along` metres along the travel
 * direction (ux, uz) and `height` below the hip. Negative hip X swings a leg
 * toward +Z, positive hip Z toward +X; the knee only folds forward (+Z).
 */
function plant(into:Angles,along:number,height:number,ux:number,uz:number,ahead=0,out=0,reach:number=GAIT.sideReach,exact=false):Angles{
  // Sideways the feet stay on their own side of the body (VALORANT's A/D
  // shuffle never crosses the legs), so lateral reach is capped and a
  // side-stepping foot may glide a little instead. `ahead` and `out` move the
  // foot forward of and out from under its hip (crouch stance, side shuffle).
  const lateral=clamp(along*ux,-reach,reach)+out,sagittal=along*uz+ahead;
  // field-agent-9 (`exact`) tilts the leg so the sole lands `lateral` out at any hip height; the older
  // angle is right only with the leg nearly straight, so a crouched foot fell short sideways.
  const z=exact?Math.atan2(lateral,height):Math.asin(clamp(lateral/LEG,-.9,.9));
  const h=height/Math.cos(z),d=Math.min(LEG-1e-6,Math.hypot(sagittal,h));
  const knee=Math.PI-Math.acos(clamp((square(GAIT.thigh)+square(GAIT.shin)-d*d)/(2*GAIT.thigh*GAIT.shin),-1,1));
  const offset=Math.acos(clamp((square(GAIT.thigh)+d*d-square(GAIT.shin))/(2*GAIT.thigh*d),-1,1));
  into.x=-(Math.atan2(sagittal,h)+offset);into.z=z;into.knee=knee;return into;
}

/** One leg at cycle fraction `p`: planted for the first `duty` of the cycle (half, or less
 * when running), swinging for the rest. */
function leg(into:Angles,p:number,stride:number,height:number,ux:number,uz:number,amount:number,ahead=0,out=0,duty=.5,reach:number=GAIT.sideReach):Angles{
  if(p<duty)return plant(into,stride/2-stride*p/duty,height,ux,uz,ahead,out,reach);
  const u=(p-duty)/(1-duty),ease=(1-Math.cos(Math.PI*u))/2,arc=Math.sin(Math.PI*u);
  const from=plant(PLANT_FROM,-stride/2,height,ux,uz,ahead,out,reach),to=plant(PLANT_TO,stride/2,height,ux,uz,ahead,out,reach);
  into.x=from.x+(to.x-from.x)*ease-GAIT.thighLift*arc*amount;into.z=from.z+(to.z-from.z)*ease;
  into.knee=from.knee+(to.knee-from.knee)*ease+GAIT.kneeLift*arc*amount;return into;
}

/**
 * `stance` (field-agent-9) makes the crouch part of the leg solve: the hips sink
 * and the planted foot still lands on the ground, standing or crouch-walking.
 * Without it (up to field-agent-8) fixed hip and knee angles are added on top.
 */
/** How far below the hip a leg at these angles puts the sole (m). */
const legReach=(l:Angles)=>GAIT.thigh*Math.cos(Math.hypot(l.x,l.z))+GAIT.shin*Math.cos(Math.hypot(l.x+l.knee,l.z));
/** `into` (VWE 4.3) receives the pose and is returned; without it a new pose is made. */
export function gaitPose(phase:number,vx:number,vz:number,crouch:number,stance=false,march=0,twist=0,spin=0,into?:GaitPose):GaitPose{
  if(stance)return stancePose(phase,vx,vz,crouch,march,twist,spin,into??emptyGaitPose());
  const speed=Math.hypot(vx,vz),amount=Math.min(1,speed/GAIT.runSpeed);
  // Below ~0.6 m/s the legs ease back to standing so a settling bot does not stay mid-stride.
  const settle=smooth(speed/.6),ux=speed>1e-6?vx/speed:0,uz=speed>1e-6?vz/speed:0;
  const stride=gaitCycle(speed,Math.abs(ux))/2*settle;
  const sink=(GAIT.walkSink+(GAIT.runSink-GAIT.walkSink)*amount)*settle,height=LEG-sink;
  const p=((phase/(2*Math.PI))%1+1)%1;
  const left=leg(LEFT,p,stride,height,ux,uz,settle),right=leg(RIGHT,(p+.5)%1,stride,height,ux,uz,settle);
  // The pelvis sits so the lower foot touches the ground (the planted foot,
  // whose knee solve already targets `height`), so it never pops.
  const drop=Math.min(sink+GAIT.maxExtraDrop*settle,Math.max(0,LEG-Math.max(legReach(left),legReach(right))));
  const swing=(left.x-right.x)/2,r=into??emptyGaitPose();
  r.leftHipX=left.x-.7*crouch;r.rightHipX=right.x-.7*crouch;r.leftHipZ=left.z;r.rightHipZ=right.z;
  r.leftKnee=left.knee+1.25*crouch;r.rightKnee=right.knee+1.25*crouch;
  r.hipDrop=drop;r.upperY=-.43*crouch-drop;
  r.upperX=GAIT.lean*amount*settle*uz;r.upperZ=-GAIT.roll*amount*settle*ux;
  // Arms swing against the legs along the direction of travel (not when side-stepping).
  r.leftArm=-swing*GAIT.arm*Math.abs(uz);r.rightArm=swing*GAIT.arm*Math.abs(uz);
  r.hipShift=0;r.upperShift=0;
  return r;
}

/**
 * One field-agent-9 leg at cycle fraction `p`: planted for `duty`, then the foot travels to its next
 * landing along a lifted arc, solved for position (so it never dips into the floor).
 */
function footworkLeg(into:Angles,p:number,stride:number,height:number,ux:number,uz:number,lift:number,ahead:number,out:number,duty:number,reach:number,
  turn:number,hipX:number):Angles{
  const planted=p<duty,u=planted?0:(p-duty)/(1-duty),k=planted?.5-p/duty:(1-Math.cos(Math.PI*u))/2-.5,arc=Math.sin(Math.PI*u);
  // `turn`: how far the hips turn round on the spot while a foot is down (rad). A planted foot stays
  // where it is in the world, so it swings round the body's centre the other way.
  const a=turn*k,x=hipX+out,ca=Math.cos(a),sa=Math.sin(a);
  return plant(into,stride*k,height-lift*arc,ux,uz,ahead-x*sa,x*ca-hipX,reach,true);
}
/**
 * field-agent-9 legs in the air (a jump or a drop): the leading foot tucks up and ahead and the
 * other trails a little lower, so an airborne body no longer runs on the spot. Heights are below
 * the hips (`hipY` above the soles when standing).
 */
export const AIR_TUCK={lead:{ahead:.16,lift:.3},trail:{ahead:-.06,lift:.17},rate:12,settle:9};
export function airLegs(hipY:number){
  const lead=plant(AIR_LEAD,0,Math.max(.2,hipY-AIR_TUCK.lead.lift),0,1,AIR_TUCK.lead.ahead,0,GAIT.sideReach,true);
  const trail=plant(AIR_TRAIL,0,Math.max(.2,hipY-AIR_TUCK.trail.lift),0,1,AIR_TUCK.trail.ahead,0,GAIT.sideReach,true);
  return {leftHipX:lead.x,leftHipZ:lead.z,leftKnee:lead.knee,rightHipX:trail.x,rightHipZ:trail.z,rightKnee:trail.knee};
}
/**
 * `twist`: the hips' turn from the shoulders (rad); the legs step in the hips' frame, the torso leans in its own.
 * `march` (0-1) steps on the spot while the hips turn round toward `spin` (-1 to 1): a planted foot then
 * stays put as the hips turn over it.
 */
function stancePose(phase:number,vx:number,vz:number,crouch:number,march:number,twist:number,spin:number,r:GaitPose):GaitPose{
  const S=CROUCH_STANCE,F=FOOTWORK,c=crouchStance(crouch),speed=Math.hypot(vx,vz),amount=Math.min(1,speed/GAIT.runSpeed);
  const settle=smooth(speed/.6),bx=speed>1e-6?vx/speed:0,bz=speed>1e-6?vz/speed:0,tc=Math.cos(twist),ts=Math.sin(twist);
  const ux=bx*tc-bz*ts,uz=bx*ts+bz*tc,side=Math.abs(ux);
  // A planted foot travels as far as the body does while it is down: the cycle times its duty.
  const duty=footDuty(speed),stride=footworkCycle(speed,side,crouch)*duty*settle,p=((phase/(2*Math.PI))%1+1)%1;
  // The pelvis is lowest with a foot under it and highest between steps (in the air when running).
  const bob=F.bob*amount*settle*(.5+.5*Math.cos(4*Math.PI*(p-duty/2)));
  const sink=(GAIT.walkSink+(GAIT.runSink-GAIT.walkSink)*amount)*settle,lower=S.drop*c,drop=sink+lower+bob,height=LEG-drop;
  // The feet sit `back` ahead of the hips; standing still they also part front to back and a little wider.
  // Side-stepping, each foot works between `shuffleIn` inside and `shuffleOut` outside its hip.
  const reach=(F.shuffleOut+F.shuffleIn)/2,part=(F.shuffleOut-F.shuffleIn)/2*side*settle;
  const ahead=S.back*c,stagger=S.stagger*c*(1-settle),wide=S.wide*c;
  // Feet clear the floor less side-stepping and crouched; stepping round on the spot lifts them a little.
  const lift=F.clearance*Math.max(settle*(.45+.55*amount)*(1-F.shuffleLift*side),.5*march)*(1-S.lift*c);
  const turn=spin*2*FOOTWORK.turnStep*duty;
  const left=footworkLeg(LEFT,p,stride,height,ux,uz,lift,ahead+stagger,-wide-part,duty,reach,turn,-FOOTWORK.hipX);
  const right=footworkLeg(RIGHT,(p+.5)%1,stride,height,ux,uz,lift,ahead-stagger,wide+part,duty,reach,turn,FOOTWORK.hipX);
  const swing=(left.x-right.x)/2,lean=S.lean*c;
  r.leftHipX=left.x;r.rightHipX=right.x;r.leftHipZ=left.z;r.rightHipZ=right.z;r.leftKnee=left.knee;r.rightKnee=right.knee;
  r.hipDrop=drop;
  // The torso pivots about the hip line, not the ground, so leaning does not throw the head forward.
  r.upperY=-drop+S.pivot*(1-Math.cos(lean));r.upperShift=-ahead-S.pivot*Math.sin(lean);r.hipShift=-ahead;
  r.upperX=GAIT.lean*amount*settle*bz+lean;r.upperZ=-GAIT.roll*amount*settle*bx;
  // The arms hang from the shoulders rather than tilting with the torso.
  r.leftArm=-swing*GAIT.arm*Math.abs(bz)+S.arms*lean;r.rightArm=swing*GAIT.arm*Math.abs(bz)+S.arms*lean;
  return r;
}

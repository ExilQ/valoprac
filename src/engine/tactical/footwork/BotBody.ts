import {VALORANT_REFERENCE} from '../../../config/valorantReference';
import {emptyInput,type InputState,type Vec3} from '../../types';
import type {Movement} from '../../movement/Movement';
import type {StyleBody,StyleWorld} from '../botMovementStyles';

/**
 * footwork rules: a bot's legs. It presses movement keys and the player's own solver (Movement, VWE-physics) moves
 * it, so speeding up, releasing, counter-strafing, crouching, the slow of a hit and sliding along a wall are the same
 * for both sides. Nothing here decides where to go: FootworkController does.
 */
export interface BotOrder {/** World direction to press toward (any length; zero releases the keys). */x:number;z:number;walk?:boolean;crouch?:boolean;}
const {braking:RELEASE,counterStrafe:COUNTER}=VALORANT_REFERENCE;
/** Below this speed counter-strafing brakes harder than letting go (the solver picks the stronger, so do we). */
const COUNTER_HELPS=(COUNTER.deceleration-RELEASE.deceleration)/(RELEASE.friction-COUNTER.friction);
interface Brake {friction:number;deceleration:number}
/** dv/dt = -(friction v + deceleration), solved for the time from `from` to `to`. */
const seconds=(from:number,to:number,b:Brake)=>from<=to?0:Math.log((b.friction*from+b.deceleration)/(b.friction*to+b.deceleration))/b.friction;
/** Seconds of braking from speed `from` down to `to` (m/s). */
export function brakeSeconds(from:number,to=0,counter=true){
  if(from<=to)return 0;
  if(!counter||from<=COUNTER_HELPS)return seconds(from,to,counter?COUNTER:RELEASE);
  const middle=Math.max(to,COUNTER_HELPS);return seconds(from,middle,RELEASE)+seconds(middle,to,COUNTER);
}
/** Metres covered while braking from `from` to a stop. */
export function brakeDistance(from:number,counter=true){
  const part=(a:number,b:number,k:Brake)=>a<=b?0:(a-b-k.deceleration*seconds(a,b,k))/k.friction;
  return counter?part(from,COUNTER_HELPS,RELEASE)+part(Math.min(from,COUNTER_HELPS),0,COUNTER):part(from,0,RELEASE);
}
/** Half-width (m) of a bot, as in the checks that place bots. */
const RADIUS=.3,/** Feet look this far ahead (s, m) for a ledge. */LEDGE_TIME=.09,LEDGE_REACH=.12,/** S key: more backward than this share of the input. */BACKWARD=.35;

export class BotBody {
  constructor(readonly movement:Movement,private readonly runSpeed:number){const p=movement.profile;p.radius=RADIUS;p.backwardModifier=1;}
  /** One tick. `pace` is the share of the run speed the body may use (a hit, aiming down sights). */
  drive(body:StyleBody,order:BotOrder,aimYaw:number,pace:number,dt:number,time:number,world:StyleWorld){
    const m=this.movement,input:InputState=emptyInput();let {x,z}=order;
    m.position.set(body.position.x,body.position.y,body.position.z);m.velocity.set(body.velocity.x,0,body.velocity.z);m.crouch=body.crouch;m.grounded=true;
    const length=Math.hypot(x,z);if(length>1e-6){x/=length;z/=length;}else x=z=0;
    // Never step off a ledge: a bot stays on the floor it can walk.
    const at=body.position,ahead={x:at.x+body.velocity.x*LEDGE_TIME+x*LEDGE_REACH,z:at.z+body.velocity.z*LEDGE_TIME+z*LEDGE_REACH};
    const drop=(p:{x:number;z:number})=>world.ground(p.x,p.z,at.y)===null&&world.standing({x:p.x,y:at.y,z:p.z});
    if((x||z)&&drop(ahead)){x=-body.velocity.x;z=-body.velocity.z;const speed=Math.hypot(x,z);if(speed>.3){x/=speed;z/=speed;}else x=z=0;}
    const sin=Math.sin(aimYaw),cos=Math.cos(aimYaw);
    input.forward=-(x*sin+z*cos);input.strafe=x*cos-z*sin;input.walk=!!order.walk;input.crouch=!!order.crouch;
    m.setWeaponContext('bot',this.runSpeed,false);
    m.speedModifier=this.runSpeed/m.weaponSpeedReference*pace*(input.forward<-BACKWARD?BACKWARD_PACE:1);
    m.step(input,aimYaw,dt,time);
    const p=m.position;
    if(!m.grounded||Math.abs(p.y-at.y)>.31){body.velocity.set(0,0,0);m.velocity.set(0,0,0);m.position.set(at.x,at.y,at.z);m.grounded=true;}
    else{body.position.set(p.x,p.y,p.z);body.velocity.set(m.velocity.x,0,m.velocity.z);}
    body.crouch=m.crouch;
  }
}
/** The player's S key modifier. */
const BACKWARD_PACE=.92;
export const flat=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.z-b.z);

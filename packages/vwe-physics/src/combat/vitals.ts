import type {Vec3Like} from '../math/vec3';

/**
 * VWE 6.4: VALORANT-style vitals, 100 health plus 50 heavy shield. The shield
 * takes 66% of each hit until it has absorbed 50; the rest goes to health.
 * The simulation keeps one 150-point pool (replays stay valid), and because
 * the shield always breaks before health can reach zero, every lethal
 * threshold is identical; this only splits that pool for display.
 */
export const VITALS={health:100,shield:50,absorption:.66} as const;
export const VITALS_TOTAL=VITALS.health+VITALS.shield;
export const LOW_HEALTH=30;

export interface Vitals {health:number;shield:number;total:number}
export function splitVitals(total:number):Vitals{
  const pool=Math.max(0,Math.min(VITALS_TOTAL,Number.isFinite(total)?total:VITALS_TOTAL)),taken=VITALS_TOTAL-pool;
  const absorbed=Math.min(VITALS.shield,taken*VITALS.absorption);
  return {health:Math.max(0,VITALS.health-(taken-absorbed)),shield:VITALS.shield-absorbed,total:pool};
}
/** Whole numbers as shown on screen; a living player never reads 0. */
export function displayVitals(total:number){
  const v=splitVitals(total),health=v.total>0?Math.max(1,Math.round(v.health)):0;
  return {health,shield:Math.round(v.shield)};
}

export interface DamageEvent {
  id:number;time:number;damage:number;head:boolean;origin:Vec3Like;
  before:number;after:number;shieldBroken:boolean;lethal:boolean;
}
export function damageEvent(id:number,time:number,damage:number,head:boolean,origin:Vec3Like,after:number):DamageEvent{
  const before=after+damage,a=splitVitals(before),b=splitVitals(after);
  return {id,time,damage,head,origin:{x:origin.x,y:origin.y,z:origin.z},before,after,shieldBroken:a.shield>0&&b.shield<=1e-9,lethal:after<=0};
}

/**
 * Screen angle of a damage source in radians: 0 is straight ahead (top of
 * the screen), positive turns clockwise (right). Uses the camera's -Z
 * forward convention.
 */
export function damageDirection(origin:Vec3Like,listener:Vec3Like,yaw:number){
  const dx=origin.x-listener.x,dz=origin.z-listener.z;
  const forward=-dx*Math.sin(yaw)-dz*Math.cos(yaw),right=dx*Math.cos(yaw)-dz*Math.sin(yaw);
  return Math.hypot(forward,right)<1e-6?0:Math.atan2(right,forward);
}

/** Damage events published by the runtime to on-screen effects. */
export class DamageFeed {
  private listeners=new Set<(e:DamageEvent)=>void>();private sequence=0;
  readonly recent:DamageEvent[]=[];
  push(time:number,damage:number,head:boolean,origin:Vec3Like,after:number){
    const event=damageEvent(++this.sequence,time,damage,head,origin,after);
    this.recent.push(event);if(this.recent.length>16)this.recent.shift();
    for(const listener of this.listeners)listener(event);
    return event;
  }
  subscribe(listener:(e:DamageEvent)=>void){this.listeners.add(listener);return()=>{this.listeners.delete(listener);};}
  clear(){this.recent.length=0;}
}

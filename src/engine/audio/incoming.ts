import type {Vec3} from '../types';

/**
 * 12.53 incoming-fire cues. A bot round that hits the player plays the
 * damage-taken sound; one that passes within NEAR_MISS_RADIUS of the head
 * (and was not stopped by a wall before reaching it) plays a whiz at the point
 * where it passed, so you hear which side the fire came from.
 */
export const NEAR_MISS_RADIUS=1.4;
export type IncomingCue={kind:'hurt';head:boolean}|{kind:'whiz';point:Vec3;distance:number}|null;
export function incomingCue(origin:Vec3,impact:Vec3,head:Vec3,hit:'head'|'body'|'leg'|'miss'):IncomingCue{
  if(hit!=='miss')return {kind:'hurt',head:hit==='head'};
  const dx=impact.x-origin.x,dy=impact.y-origin.y,dz=impact.z-origin.z,length2=dx*dx+dy*dy+dz*dz;
  if(length2<1e-6)return null;
  const t=((head.x-origin.x)*dx+(head.y-origin.y)*dy+(head.z-origin.z)*dz)/length2;
  // Stopped before reaching the player, or the player is behind the shooter.
  if(t<=0||t>=1)return null;
  const point={x:origin.x+dx*t,y:origin.y+dy*t,z:origin.z+dz*t},distance=Math.hypot(point.x-head.x,point.y-head.y,point.z-head.z);
  return distance<=NEAR_MISS_RADIUS?{kind:'whiz',point,distance}:null;
}

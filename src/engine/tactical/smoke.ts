import type {Vec3} from '../types';

/**
 * 13.47: a cloud of smoke, a plain ball. Nothing that has to look goes through it, whoever looks: the bots, the tests of
 * what the player can see, and the picture itself, which draws the same ball without any transparency. Sound and bullets pass.
 */
export interface Smoke {readonly x:number;readonly y:number;readonly z:number;readonly r:number;}
/** The straight line from `a` to `b` touches the smoke; also when one end is inside it. */
export function smokeBetween(smoke:Smoke,a:Vec3,b:Vec3):boolean{
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,fx=smoke.x-a.x,fy=smoke.y-a.y,fz=smoke.z-a.z,length=dx*dx+dy*dy+dz*dz;
  const t=length>0?Math.max(0,Math.min(1,(fx*dx+fy*dy+fz*dz)/length)):0,x=fx-dx*t,y=fy-dy*t,z=fz-dz*t;
  return x*x+y*y+z*z<smoke.r*smoke.r;
}
export const inSmoke=(smoke:Smoke,p:Vec3)=>smokeBetween(smoke,p,p);

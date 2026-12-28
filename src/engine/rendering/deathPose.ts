import {Matrix4,Vector3} from 'three';

/**
 * 12.59 VALORANT-style death for bots, replacing the old "sink and shrink".
 * Timeline (seconds after the kill):
 *  0.00–0.22  the knees give: the body drops (the legs fold out of sight
 *             below the floor line, which reads as kneeling);
 *  0.10–0.55  the upper body topples away from the shooter about the hips,
 *             accelerating like a fall, and settles flat with a small bounce;
 *  0.95–1.25  the body sinks through the floor and is gone.
 * Two world matrices are produced: legs (drop only) and upper body (drop and
 * topple about the hips). Dead bots have no hitboxes, so this is visual only.
 */
export const DEATH_VISUAL_SECONDS=1.25;
export const DEATH_FALL={kneel:.22,kneelDrop:.35,fallStart:.1,fall:.45,fallDrop:.3,topple:1.5,settle:.08,sinkFrom:.95,sinkDepth:.9,hip:.79} as const;

const axis=new Vector3(),tmp=new Matrix4(),rot=new Matrix4();
const clamp01=(x:number)=>Math.min(1,Math.max(0,x));

/** Fall progress (0–1) and drop (m) at `age` seconds, before scaling. */
export function deathProgress(age:number){
  const t=Math.max(0,age),kneel=1-(1-clamp01(t/DEATH_FALL.kneel))**2,fall=clamp01((t-DEATH_FALL.fallStart)/DEATH_FALL.fall)**2;
  const bounce=t>DEATH_FALL.fallStart+DEATH_FALL.fall?Math.sin(clamp01((t-DEATH_FALL.fallStart-DEATH_FALL.fall)/DEATH_FALL.settle)*Math.PI)*.05:0;
  const sink=t>DEATH_FALL.sinkFrom?clamp01((t-DEATH_FALL.sinkFrom)/(DEATH_VISUAL_SECONDS-DEATH_FALL.sinkFrom))*DEATH_FALL.sinkDepth:0;
  return {kneel,fall:fall-bounce,drop:DEATH_FALL.kneelDrop*kneel+DEATH_FALL.fallDrop*fall,sink};
}

/** Writes the leg and upper-body death transforms for a bot whose feet are at (x, y, z). */
export function deathFall(age:number,x:number,y:number,z:number,shooter:{x:number;z:number},scale:number,legs:Matrix4,upper:Matrix4,sinks=true){
  const p=deathProgress(age);if(!sinks)p.sink=0;
  let dx=x-shooter.x,dz=z-shooter.z;
  // The viewer's own body in a match replay lies where the viewer is: any direction will do.
  if(!dx&&!dz)dz=1;
  const d=Math.hypot(dx,dz)||1;dx/=d;dz/=d;
  // Rotating about (up × away) tips the top of the body away from the shooter.
  axis.set(dz,0,-dx);
  const down=p.drop*scale+p.sink,hipY=y+DEATH_FALL.hip*scale;
  legs.makeTranslation(0,-down,0);
  upper.makeTranslation(x,hipY-down,z).multiply(rot.makeRotationAxis(axis,p.fall*DEATH_FALL.topple)).multiply(tmp.makeTranslation(-x,-hipY,-z));
}

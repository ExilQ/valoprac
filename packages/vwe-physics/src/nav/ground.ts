import type {Vec3Like} from '../math/vec3';
import {surfaceHeight,type Obstacle} from '../world/obstacle';
import {staticBroadphaseFor} from '../world/broadphase';
import {standingSpace} from '../world/space';

/** Floor may rise or drop this much from one step to the next. */
export const WALK_RISE=.3;
export const BODY_HEIGHT=1.85;
/** Room for a body on top of `o`. Near its crest a ramp is a little lower than the deck beside it, and a body steps up
 * that much. Paths and walking bodies must agree on this, or a body on a deck never gets down. */
export function roomOn(obstacles:readonly Obstacle[],o:Obstacle,p:Vec3Like,radius:number):boolean{
 return o.ramp?standingSpace(obstacles,{x:p.x,y:p.y+WALK_RISE,z:p.z},radius,BODY_HEIGHT-WALK_RISE):standingSpace(obstacles,p,radius);
}
export interface GroundOptions {/** Half width of the body. */radius?:number;/** Largest step up or down. */step?:number;/** Let the body use the crest of a ramp beside a deck (roomOn). */crest?:boolean;}
const near:number[]=[];
/** The highest floor within a step of height `y` that has room for the body, or null. Only the floor, ramps and
 * 'cover' tops count: nobody walks on walls. */
export function groundNear(obstacles:readonly Obstacle[],x:number,z:number,y:number,{radius=.3,step=.31,crest=false}:GroundOptions={}):number|null{
 const index=staticBroadphaseFor(obstacles),n=index?index.queryAabbInto(x-.001,-Infinity,z-.001,x+.001,Infinity,z+.001,near):obstacles.length;
 // standingSpace keeps its own candidate list, so `near` survives the calls below.
 let best:number|null=0<=y+step&&0>=y-step&&standingSpace(obstacles,{x,y:0,z},radius)?0:null;
 for(let i=0;i<n;i++){const o=obstacles[index?near[i]:i],b=o.box;
  if(o.kind!=='cover'&&!o.ramp||x<b.min.x-.001||x>b.max.x+.001||z<b.min.z-.001||z>b.max.z+.001)continue;
  const top=surfaceHeight(o,x,z),p={x,y:top,z};
  if(top<=y+step&&top>=y-step&&(crest?roomOn(obstacles,o,p,radius):standingSpace(obstacles,p,radius)))best=best===null?top:Math.max(best,top);}
 return best;
}

// 13.48: signs that a run was not aimed by hand. A run that shows one is kept off the board until somebody has looked
// at it; none of them proves anything, and a careful aim program can stay under all of them (docs/LEADERBOARD.md).
import type {Simulation} from '../engine/simulation/Simulation';
import {Vector3} from 'three';

export type Signal='snap'|'reaction'|'centre'|'stale';
const DEG=Math.PI/180,TICKS=16;
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
/** Angle between two views (radians), good for the small steps used here. */
const turn=(a:View,b:View)=>Math.hypot(wrap(a.yaw-b.yaw)*Math.cos((a.pitch+b.pitch)/2),a.pitch-b.pitch);
interface View {yaw:number;pitch:number}

export const SIGNALS={
 /** A turn this large (degrees) that ends dead still on a kill, all of it within `ticks` steps (25 ms). A hand slows down before it stops. */
 snap:{degrees:4,ticks:3,still:.05,count:6},
 /** Kills sooner after the target appeared than anyone can see, turn and shoot (seconds), when a turn was needed. */
 reaction:{seconds:.17,degrees:3,count:4},
 /** Kills whose aim sat closer to the middle of the head than a hand can hold (degrees, median). */
 centre:{degrees:.03,count:10},
 /** Kills judged against a picture older than this (steps, .25 s): the page stopped showing new ones while the game ran on. Misses do not count, or a slow computer would look like it. */
 stale:{ticks:30,count:4,share:.2},
} as const;

/** Watches a run while it is played back: call `step` after every simulation step. */
export class SignalWatch {
 private views:View[]=[];private kills=0;private snaps=0;private quick=0;private offsets:number[]=[];private old=0;private kick={yaw:0,pitch:0};
 private pending:{view:View;swept:number;left:number}|null=null;
 /** Where the view was when each target appeared. */
 private appeared=new Map<number,{at:number;view:View}>();
 private readonly head=new Vector3();
 constructor(private readonly sim:Simulation){}

 step(frameAge:number|null){
  const s=this.sim,now:View={yaw:s.yaw,pitch:s.pitch};
  // Read before this step's kills: a target shot in it still has the time it appeared.
  for(const kill of s.kills.slice(this.kills)){
   const seen=this.appeared.get(kill.targetId),before=this.views.at(-SIGNALS.snap.ticks)??now;
   if(seen&&s.time-seen.at<SIGNALS.reaction.seconds&&turn(seen.view,now)>=SIGNALS.reaction.degrees*DEG)this.quick++;
   if(frameAge===null||frameAge>SIGNALS.stale.ticks)this.old++;
   this.pending={view:now,swept:turn(before,now),left:SIGNALS.snap.ticks};
   const target=s.targets[kill.targetId],m=s.movement;
   // The shot itself has kicked the gun by now, so its aim is read with the recoil from before it.
   if(target){target.headPosition(this.head);const dx=this.head.x-m.position.x,dy=this.head.y-(m.position.y+m.eyeHeight),dz=this.head.z-m.position.z;
    this.offsets.push(turn({yaw:Math.atan2(-dx,-dz),pitch:Math.atan2(dy,Math.hypot(dx,dz))},{yaw:s.yaw+this.kick.yaw,pitch:s.pitch+this.kick.pitch}));}
  }
  this.kills=s.kills.length;
  if(this.pending&&--this.pending.left<=0){
   if(this.pending.swept>=SIGNALS.snap.degrees*DEG&&turn(this.pending.view,now)<=SIGNALS.snap.still*DEG)this.snaps++;
   this.pending=null;}
  for(const t of s.targets){
   if(!t.enabled||!t.active)this.appeared.delete(t.id);
   else if(this.appeared.get(t.id)?.at!==t.spawnAt)this.appeared.set(t.id,{at:t.spawnAt,view:now});}
  this.kick={yaw:s.weapon.recoil.yaw*DEG,pitch:s.weapon.recoil.pitch*DEG};
  this.views.push(now);if(this.views.length>TICKS)this.views.shift();
 }
 get measures(){const sorted=[...this.offsets].sort((a,b)=>a-b);
  return {kills:this.kills,snaps:this.snaps,quick:this.quick,stale:this.old,centre:sorted.length?sorted[sorted.length>>1]/DEG:null};}
 found():Signal[]{
  const m=this.measures,out:Signal[]=[];
  if(m.snaps>=SIGNALS.snap.count)out.push('snap');
  if(m.quick>=SIGNALS.reaction.count)out.push('reaction');
  if(m.centre!==null&&this.offsets.length>=SIGNALS.centre.count&&m.centre<=SIGNALS.centre.degrees)out.push('centre');
  if(m.stale>=SIGNALS.stale.count&&m.stale>=m.kills*SIGNALS.stale.share)out.push('stale');
  return out;
 }
}

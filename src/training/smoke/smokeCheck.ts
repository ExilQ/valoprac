import {inSmoke,smokeBetween} from '../../engine/tactical/smoke';
import {visibleBetween,type TacticalLevel} from '../../engine/tactical/levels';
import type {Vec3} from '../../engine/types';
import {angleDegrees,direction} from '../exercises/gaze';
import {navGridFor,PathSmoother} from '../squad/NavGrid';
import {placeOf,type StartPlace} from '../squad/starts';
import {smokeOf,type SmokeLane,type SmokeRoute} from './smokeLanes';
import type {SmokeTask} from './smokeTypes';

const EYE=1.64,HEAD=1.68,CHEST=1.2,STEP=.1;
/** Metres a bot walks before it can be seen, and from the player to where it is first seen. */
export const HIDDEN_WALK=[1.5,14] as const,SEEN_AT=[6,24] as const;
/** Metres a bot goes on in view of the player. */
const IN_VIEW=1.5;
/** A flash goes off this far (m) from the player, and at most this far (degrees) from where they look first. */
export const POP_AT=[4,10] as const,POP_ANGLE=35;
/** A bot that waits may lean this far (m) to a side. */
const LEAN=.6;
const metres=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.z-b.z);

/** The way a bot takes, a point every ten centimetres: the same path and corners as in a round. */
export function routePoints(level:TacticalLevel,{from,to}:SmokeRoute,avoid?:readonly Vec3[]):Vec3[]|null{
  const grid=navGridFor(level),path=grid.path(placeOf(from),placeOf(to),avoid);if(!path||path.length<2)return null;
  const smoother=new PathSmoother(path);let corners:Vec3[]|null=null;while(!corners)corners=smoother.step(grid);
  const out:Vec3[]=[path[0]];
  for(const to of corners){const at=out[out.length-1],n=Math.max(1,Math.ceil(metres(at,to)/STEP));
    for(let k=1;k<=n;k++)out.push({x:at.x+(to.x-at.x)*k/n,y:at.y+(to.y-at.y)*k/n,z:at.z+(to.z-at.z)*k/n});}
  return out;
}
/** What a bot goes round on its way. */
export const edgeAvoid=(task:SmokeTask,lane:SmokeLane):Vec3[]|undefined=>task==='edge'&&lane.smoke?[placeOf(lane.smoke)]:undefined;

/** Everything wrong with one way of a lane. */
export function routeProblems(level:TacticalLevel,task:SmokeTask,lane:SmokeLane,route:SmokeRoute):string[]{
  const problems:string[]=[],smoke=smokeOf(lane),player=placeOf(lane.player),eye={...player,y:player.y+EYE};
  const open=(p:Vec3)=>[HEAD,CHEST].some(h=>visibleBetween(level.obstacles,eye,{...p,y:p.y+h}));
  const seen=(p:Vec3)=>[HEAD,CHEST].some(h=>visibleBetween(level.obstacles,eye,{...p,y:p.y+h})&&!(smoke&&smokeBetween(smoke,eye,{...p,y:p.y+h})));
  const points=routePoints(level,route,edgeAvoid(task,lane));if(!points)return ['no way'];
  const at=points[0];
  if([[0,0],[LEAN,0],[-LEAN,0],[0,LEAN],[0,-LEAN]].some(([x,z])=>seen({x:at.x+x,y:at.y,z:at.z+z})))problems.push('in view at the start');
  const first=points.findIndex(seen);if(first<0)return [...problems,'never in view'];
  const walk=first*STEP,p=points[first],away=metres(p,player);
  if(walk<HIDDEN_WALK[0]||walk>HIDDEN_WALK[1])problems.push(`walks ${walk.toFixed(1)} m unseen`);
  if(away<SEEN_AT[0]||away>SEEN_AT[1])problems.push(`first seen at ${away.toFixed(1)} m`);
  if((points.length-first)*STEP<IN_VIEW||!points.slice(first,first+Math.round(IN_VIEW/STEP)).every(seen))problems.push('out of view again at once');
  if(points.slice(first).some(q=>metres(q,player)<4))problems.push('runs into the player');
  const before=points[Math.max(0,first-2)];
  if(smoke){
    const through=points.some(q=>inSmoke(smoke,{...q,y:q.y+HEAD}));
    if(through!==(task==='exit'))problems.push(through?'goes through the smoke':'does not go through the smoke');
    if(!open(before))problems.push('comes round a wall, not out of the smoke');
    if(task==='exit'&&!inSmoke(smoke,{...points[Math.max(0,first-5)],y:p.y+CHEST}))problems.push('is not in the smoke before it is seen');
  }else if(open(before)&&first>2)problems.push('is not hidden by a wall');
  return problems;
}
/** Everything wrong with a lane; the test wants none for any of them. */
export function laneProblems(level:TacticalLevel,task:SmokeTask,lane:SmokeLane):string[]{
  const grid=navGridFor(level),problems:string[]=[],smoke=smokeOf(lane),player=placeOf(lane.player),eye={...player,y:player.y+EYE};
  const room=(name:string,at:StartPlace)=>{const p=placeOf(at),place=grid.place(p);if(!place||metres(place,p)>.02||Math.abs(place.y-p.y)>.02)problems.push(`${name} has no room`);};
  room('player',lane.player);
  if(!!smoke===(task==='flash'))problems.push('has the wrong means');
  if(smoke){
    if(metres(smoke,player)<smoke.r+3)problems.push('the smoke is on the player');
    if(!visibleBetween(level.obstacles,eye,smoke))problems.push('the smoke is behind a wall');
  }
  if(lane.routes.length<2)problems.push('needs two ways');
  lane.routes.forEach((route,i)=>{room(`way ${i+1}`,route.from);room(`end of way ${i+1}`,route.to);
    problems.push(...routeProblems(level,task,lane,route).map(text=>`way ${i+1}: ${text}`));
    lane.routes.slice(0,i).forEach((other,j)=>{if(metres(placeOf(other.from),placeOf(route.from))<.9)problems.push(`ways ${j+1} and ${i+1} start in one place`);});});
  if(task!=='flash')return problems;
  if(!lane.corner||(lane.pops?.length??0)<3)return [...problems,'needs three flashes and a corner'];
  lane.pops!.forEach((at,i)=>{
    const p=placeOf(at),d=Math.hypot(p.x-eye.x,p.y-eye.y,p.z-eye.z),to={x:(p.x-eye.x)/d,y:(p.y-eye.y)/d,z:(p.z-eye.z)/d};
    if(d<POP_AT[0]||d>POP_AT[1])problems.push(`flash ${i+1} is ${d.toFixed(1)} m away`);
    if(angleDegrees(direction(lane.yaw*Math.PI/180,0),to)>POP_ANGLE)problems.push(`flash ${i+1} is out of view`);
    if(!visibleBetween(level.obstacles,eye,p))problems.push(`flash ${i+1} is behind a wall`);
    if(!visibleBetween(level.obstacles,placeOf(lane.corner!),p))problems.push(`flash ${i+1} comes through a wall`);
    // Whoever follows the flash waits behind a wall until it has gone off, so it blinds none of its own.
    if(lane.routes.some(r=>visibleBetween(level.obstacles,{x:r.from[0],y:r.from[1]+HEAD,z:r.from[2]},p)))problems.push(`flash ${i+1} blinds a bot`);
  });
  return problems;
}

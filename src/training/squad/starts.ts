import {visibleBetween,type TacticalLevel} from '../../engine/tactical/levels';
import type {Vec3} from '../../engine/types';
import {navGridFor} from './NavGrid';

/** Where a round starts: the player, which way they look (degrees), and up to four bots. */
export type StartPlace=readonly [x:number,y:number,z:number];
export interface SquadStart {readonly player:StartPlace;readonly yaw:number;readonly bots:readonly StartPlace[];}
/** Metres a bot walks to the player's start, at least and at most, and metres between two bots. */
export const START_WALK=[20,75] as const,START_APART=9;
/** Metres a bot can go on its way to the player before it has them in view. */
export const START_COVER=11;
export const placeOf=([x,y,z]:StartPlace):Vec3=>({x,y,z});
export const walkLength=(path:readonly Vec3[])=>path.reduce((sum,p,i)=>i?sum+Math.hypot(p.x-path[i-1].x,p.z-path[i-1].z):0,0);

/** Heads and shoulders of both, also a step beside the bot's start: a bot that waits there may peek. */
export function inViewAtStart(level:TacticalLevel,player:Vec3,bot:Vec3){
  const grid=navGridFor(level);
  return [[0,0],[PEEK,0],[-PEEK,0],[0,PEEK],[0,-PEEK]].some(([dx,dz])=>{
    const p={x:bot.x+dx,y:bot.y,z:bot.z+dz};if((dx||dz)&&!grid.clear(bot,p))return false;
    return [[1.64,1.68],[1.2,1.68],[1.64,1.2]].some(([a,b])=>[-.35,0,.35].some(side=>[-.35,0,.35].some(depth=>
      visibleBetween(level.obstacles,{x:player.x+side,y:player.y+a,z:player.z+depth},{x:p.x,y:p.y+b,z:p.z}))));
  });
}
const PEEK=1.6;

/** Everything wrong with a start; a map opens only when all of its starts have none (clutch-rounds test). */
export function startProblems(level:TacticalLevel,start:SquadStart):string[]{
  const grid=navGridFor(level),problems:string[]=[],player=placeOf(start.player);
  const stands=(p:Vec3)=>{const place=grid.place(p);return!!place&&Math.hypot(place.x-p.x,place.z-p.z)<.02&&Math.abs(place.y-p.y)<.02;};
  if(!stands(player))problems.push('player has no room');
  if(start.bots.length!==4)problems.push('needs four bots');
  start.bots.forEach((at,i)=>{
    const bot=placeOf(at),path=grid.path(bot,player);
    if(!stands(bot))problems.push(`bot ${i+1} has no room`);
    if(!path)problems.push(`bot ${i+1} has no way to the player`);
    else{const metres=walkLength(path);if(metres<START_WALK[0]||metres>START_WALK[1])problems.push(`bot ${i+1} walks ${metres.toFixed(0)} m`);}
    if(path){
      const first=path.findIndex(p=>visibleBetween(level.obstacles,{...player,y:player.y+1.64},{...p,y:p.y+1.68}));
      if(first>=0&&walkLength(path.slice(0,first+1))<START_COVER)problems.push(`bot ${i+1} is in view after a few steps`);
    }
    if(inViewAtStart(level,player,bot))problems.push(`bot ${i+1} is in view`);
    start.bots.slice(0,i).forEach((other,j)=>{if(Math.hypot(other[0]-at[0],other[2]-at[2])<START_APART)problems.push(`bots ${j+1} and ${i+1} are close`);});
  });
  return problems;
}

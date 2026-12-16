import {ALL_WEAPONS} from '../../config/weapons';
import type {ShotEvent} from '../../engine/types';

/** C34: one spray burst as the analysis reads it. A burst starts on a shot whose recoil pattern starts over
 * (`firstShot`: the first shot after the pattern reset, a reload or a weapon swap) and keeps the shots after it. */
export type SprayBurst=readonly ShotEvent[];
export interface CompensationPoint {shotIndex:number;player:{pitch:number;yaw:number};ideal:{pitch:number;yaw:number};}

/** Shots split into bursts at each pattern start, in firing order. Shots before the first pattern start (none in
 * a recorded session) open a burst of their own. */
export function sprayBursts(shots:readonly ShotEvent[]):SprayBurst[]{
 const bursts:ShotEvent[][]=[];
 for(const s of shots){if(s.firstShot||!bursts.length)bursts.push([]);bursts[bursts.length-1].push(s);}
 return bursts;
}

/** The player's recorded compensation at each shot of a burst, next to the pattern-based compensation that
 * would put that shot on the aim point. A shot flies with the recoil of the kicks before it (the bullet leaves
 * before its own kick), so the ideal at shot i undoes kicks 0..i-1 and is zero on the first shot, like the
 * player's. A kick's side is the direction recorded on the next shot: a shot records the side before its kick. */
export function burstCompensation(burst:SprayBurst):CompensationPoint[]{
 let pitch=0,yaw=0;
 return burst.map((s,i)=>{
  if(i>0){const kick=burst[i-1],profile=ALL_WEAPONS[kick.weapon],table=profile.recoil;
   const p=table[Math.min(kick.shotIndex,table.length-1)];
   pitch-=p[0];yaw-=kick.shotIndex>=profile.protectedBullets?Math.abs(p[1])*(s.horizontalDirection??1):p[1];}
  return {shotIndex:s.shotIndex,player:{pitch:s.playerCompensation.pitch,yaw:s.playerCompensation.yaw},ideal:{pitch,yaw}};});
}

/** The bursts the compensation chart draws: the latest `count` bursts of two shots or more, oldest first,
 * each cut to its first `limit` shots. Each is its own path; the chart never joins one burst to the next. */
export function chartedBursts(shots:readonly ShotEvent[],count=4,limit=30):SprayBurst[]{
 return sprayBursts(shots).filter(b=>b.length>=2).slice(-count).map(b=>b.slice(0,limit));
}

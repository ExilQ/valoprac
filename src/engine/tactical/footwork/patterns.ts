import type {BotMovementStyleId} from '../botMovementStyles';

/**
 * footwork rules: what a bot does with its feet between two shots. A move is one beat of a fight: a strafe, how the
 * bot brakes for the shot, and which way it goes afterwards. A style is a mix of moves; the controller picks the
 * next one by weight, what the fight looks like and what it did last, so no beat can be read from the one before.
 */
export type Range=readonly [number,number];
export type MoveId='short'|'long'|'wide'|'double'|'tap'|'swing'|'reverse'|'drop'|'duck';
export interface Move {
  id:MoveId;
  /** Shortest and longest strafe (s) before it wants to turn or stop. */leg:Range;
  /** How it shoots. stop: counter-strafes to a stand; graze: only down to the deadzone, one shot, and on;
   * reverse: one shot while the opposite key carries it through zero; duck: on the move, crouched. */
  fire:'stop'|'graze'|'reverse'|'duck';
  /** Chance that the next strafe goes the other way. */turn:number;
  /** Chance to crouch while it shoots. */crouch?:number;
  /** Lets go of the keys for a moment on the way: a stop that is none. */hitch?:true;
}
export const MOVES:Readonly<Record<MoveId,Move>>={
  short:{id:'short',leg:[.15,.27],fire:'stop',turn:.72},
  long:{id:'long',leg:[.32,.55],fire:'stop',turn:.62},
  wide:{id:'wide',leg:[.55,.8],fire:'stop',turn:.55},
  double:{id:'double',leg:[.3,.46],fire:'stop',turn:.45,hitch:true},
  tap:{id:'tap',leg:[.14,.22],fire:'graze',turn:0},
  swing:{id:'swing',leg:[.4,.58],fire:'graze',turn:0},
  reverse:{id:'reverse',leg:[.13,.24],fire:'reverse',turn:1},
  drop:{id:'drop',leg:[.2,.36],fire:'stop',turn:.6,crouch:1},
  duck:{id:'duck',leg:[.28,.5],fire:'duck',turn:.6},
};
export type Mix=Partial<Record<MoveId,number>>;
export interface Footwork {
  mix:Mix;
  /** Fixed order of moves instead of a draw by weight (a style whose point is its sequence). */sequence?:readonly MoveId[];
  /** Length of every strafe (1: as the moves have it). */tempo?:number;
  /** Chance to duck while a reversal carries it through zero. */dip?:number;
  /** Up and down: crouch on every other shot. */bob?:true;
  /** Rounds per stop beyond spraying range (unset: up to the weapon and the distance). */burst?:Range;
  /** Chance to step back behind cover after a burst. */cover:number;
}
export const FOOTWORK:Readonly<Record<BotMovementStyleId|'holder',Footwork>>={
  /** The defender that keeps an angle ("기본"): a bit of everything. */
  holder:{mix:{short:3,long:2.4,double:1.2,wide:.6,drop:1,tap:.8,reverse:.6},burst:[2,4],cover:.16},
  closeRush:{mix:{short:5,double:1.2,reverse:1,drop:1.4},tempo:.75,burst:[1,3],cover:0},
  wideSwing:{mix:{wide:6,long:1},cover:.22},
  jiggleCrouch:{mix:{drop:4,short:2.2},tempo:.8,burst:[1,3],cover:.5},
  something:{mix:{},sequence:['tap','swing','long'],cover:.1},
  primmie:{mix:{short:4,long:1.2,double:1},tempo:.85,bob:true,burst:[1,3],cover:.1},
  flashback:{mix:{duck:1},cover:.08},
  texture:{mix:{short:4,long:1.6,double:1.2},tempo:.7,burst:[1,2],cover:.14},
  karon:{mix:{drop:1},burst:[2,4],cover:.12},
  canezerra:{mix:{reverse:9,short:.6,long:.5},tempo:.8,dip:.45,burst:[1,2],cover:0},
  poppin:{mix:{swing:1},cover:.1},
};
export interface Situation {
  distance:number;weapon:string;
  /** Hit in the last moment. */hurt:boolean;
  /** Room (m) to strafe on the roomier side. */room:number;tactics:number;
}
/** How much a move fits the fight right now (1: as its style has it). */
function fit(move:Move,s:Situation){
  const long=move.leg[0]*4.2;
  let k=s.room<long?Math.max(.05,s.room/long):1;
  const single=s.weapon==='operator'||s.weapon==='sheriff';
  if(s.distance>22){if(move.crouch||move.fire==='duck')k*=.35;if(move.fire==='graze'||move.fire==='reverse')k*=.6;if(move.id==='short')k*=1.3;}
  else if(s.distance<9){if(move.crouch)k*=1.8;if(move.id==='wide'||move.id==='long')k*=1.25;}
  if(single&&(move.fire==='reverse'||move.crouch))k*=.5;
  // Hit: get off the line. Short steps and a drop beat a long run at a quarter of the speed.
  if(s.hurt){if(move.crouch)k*=1.7;if(move.id==='wide')k*=.4;}
  // The tidy tricks need practice; a beginner mostly strafes and stops.
  if(move.id==='double'||move.fire==='graze'||move.fire==='reverse')k*=.35+s.tactics*1.1;
  return k;
}
/** Weight left to a move that was the last / the one before last. */
const REPEATED=[.38,.7];
export function chooseMove(work:Footwork,s:Situation,last:readonly MoveId[],beat:number,rng:{next():number}):Move{
  if(work.sequence)return MOVES[work.sequence[beat%work.sequence.length]];
  const ids=Object.keys(work.mix) as MoveId[],weights=ids.map(id=>{
    let w=work.mix[id]!*fit(MOVES[id],s);if(ids.length>2)REPEATED.forEach((k,i)=>{if(last[i]===id)w*=k;});return w;});
  let at=rng.next()*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<ids.length;i++){at-=weights[i];if(at<0)return MOVES[ids[i]];}
  return MOVES[ids[ids.length-1]];
}

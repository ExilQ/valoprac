import {SeededRandom} from '../../engine/simulation/random';
import type {Settings,Vec3} from '../../engine/types';
import {placeOf,type SquadStart} from '../squad/starts';
import {SquadRounds} from '../squad/SquadRounds';
import type {SquadPlan} from '../squad/SquadMind';
import {CLUTCH_STARTS} from './clutchStarts';
import {CLUTCH_RULES,type ClutchOptions,type ClutchRecord} from './clutchTypes';

/** Difficulty of the four fixed skills, on the scale of the automatic one. */
const SKILL_LEVEL:Readonly<Record<Settings['defenderSkill'],number>>={beginner:0,normal:1/3,advanced:2/3,expert:1};
/** From here on (0-1) the bots come in pairs. */
export const PAIRS_FROM=.5;
/** From here on they come with the crosshair where the player was last noticed. */
export const PREAIM_FROM=.25;
/** Seconds between one group and the next, from the easiest to the hardest. */
const GAP=[20,8] as const;
export interface ClutchStart {player:Vec3;/** Radians. */yaw:number;bots:Vec3[];plan:SquadPlan;}

/** The rounds of one clutch session: which start comes next and how the bots set off. */
export class ClutchSession extends SquadRounds {
  private readonly rng:SeededRandom;private order:number[]=[];
  constructor(private readonly map:string,private readonly options:ClutchOptions,seed:number){super(CLUTCH_RULES,options.bots);this.rng=new SeededRandom(seed);}
  /** The next round. `difficulty`: of the automatic bot, when there is one. */
  next(skill:Settings['defenderSkill'],difficulty?:number):ClutchStart{
    const starts=CLUTCH_STARTS[this.map];
    // Every start once before any comes again.
    if(!this.order.length)this.order=this.shuffled(starts.length);
    const start:SquadStart=starts[this.order.pop()!],level=difficulty??SKILL_LEVEL[skill];
    const bots=this.shuffled(start.bots.length).slice(0,this.options.bots).map(i=>placeOf(start.bots[i]));
    return{player:placeOf(start.player),yaw:start.yaw*Math.PI/180,bots,
      plan:{group:level>=PAIRS_FROM?2:1,gap:GAP[0]+(GAP[1]-GAP[0])*level,preaim:level>=PREAIM_FROM,seed:Math.floor(this.rng.next()*4294967296)}};
  }
  private shuffled(n:number){
    const list=Array.from({length:n},(_,i)=>i);
    for(let i=n-1;i>0;i--){const j=Math.floor(this.rng.next()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
    return list;
  }
  record():ClutchRecord{return{version:1,map:this.map,bots:this.options.bots,rounds:this.snapshot()};}
}

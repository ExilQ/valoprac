import {SeededRandom} from '../../engine/simulation/random';
import type {TacticalLevel} from '../../engine/tactical/levels';
import type {Settings,Vec3} from '../../engine/types';
import type {ClutchStart} from '../clutch/ClutchSession';
import {CLUTCH_STARTS} from '../clutch/clutchStarts';
import {navGridFor} from '../squad/NavGrid';
import {SKILL_LEVEL} from '../squad/skillLevel';
import {flat,squadSpots} from '../squad/SquadMind';
import {SquadRounds,type SquadLive} from '../squad/SquadRounds';
import {inViewAtStart,placeOf} from '../squad/starts';
import {BOT_BACK,PLAYER_BACK,type DeathmatchOptions,type DeathmatchRecord} from './deathmatchTypes';

/** Metres between a bot that comes back and the player, and any other bot. */
export const BACK_FROM_PLAYER=16,BACK_FROM_BOTS=6;
/** Seconds between one bot and the next at the start of a life, from the easiest to the hardest. */
const GAP=[7,3] as const;
const TRIES=40,PREAIM_FROM=.25;

/** One deathmatch: a round is a life, and the clock runs through all of them. */
export class DeathmatchSession extends SquadRounds {
  private readonly rng:SeededRandom;private order:number[]=[];
  /** Bots that are down, first to come back first. */
  private readonly waiting:{bot:number;at:number}[]=[];
  private open=false;private over=false;
  constructor(private readonly map:string,private readonly options:DeathmatchOptions,seed:number){
    super({rounds:0,limit:options.minutes*60,pause:PLAYER_BACK},options.bots);this.rng=new SeededRandom(seed);
  }
  override get done(){return this.over;}
  get kills(){return this.rounds.reduce((sum,r)=>sum+r.downs.length,0)+(this.open&&this.running?this.downs.length:0);}
  get deaths(){return this.rounds.filter(r=>r.result==='loss').length;}
  override begin(time:number){
    // A life cut short by a changed setting keeps its kills.
    if(this.open&&this.running&&this.downs.length)this.finish('timeout',time);
    this.open=true;this.waiting.length=0;super.begin(time);
  }
  /** The session's clock, not the life's. */
  override timedOut(time:number){return time+1e-9>=this.rules.limit;}
  /** The clock ran out. */
  close(time:number){this.finish('timeout',time);this.over=true;}
  wait(bot:number,time:number){this.waiting.push({bot,at:time+BOT_BACK});}
  /** The bot whose wait is over, once. */
  due(time:number):number|null{return this.waiting.length&&this.waiting[0].at<=time+1e-9?this.waiting.shift()!.bot:null;}
  /** Where the player starts the next life, and where the bots are then. */
  next(level:TacticalLevel,skill:Settings['defenderSkill'],difficulty?:number):ClutchStart{
    const starts=CLUTCH_STARTS[this.map];
    // Every start once before any comes again.
    if(!this.order.length)this.order=this.shuffled(starts.length);
    const start=starts[this.order.pop()!],level01=difficulty??SKILL_LEVEL[skill],player=placeOf(start.player);
    const bots=this.shuffled(start.bots.length).slice(0,this.options.bots).map(i=>placeOf(start.bots[i]));
    while(bots.length<this.options.bots)bots.push(this.comeBack(level,player,bots));
    return{player,yaw:start.yaw*Math.PI/180,bots,plan:{group:1,gap:GAP[0]+(GAP[1]-GAP[0])*level01,preaim:level01>=PREAIM_FROM,seed:Math.floor(this.rng.next()*4294967296)}};
  }
  /** A place out of the player's view with a way to them, away from everybody. The furthest one tried when none has it all. */
  comeBack(level:TacticalLevel,player:Vec3,others:readonly Vec3[]):Vec3{
    const grid=navGridFor(level),spots=squadSpots(grid);let far=spots[0],best=-Infinity;
    for(let i=0;i<TRIES;i++){
      const spot=spots[Math.floor(this.rng.next()*spots.length)],away=flat(spot,player);
      if(others.some(o=>flat(o,spot)<BACK_FROM_BOTS)||!grid.path(spot,player))continue;
      const hidden=!inViewAtStart(level,player,spot);
      if(hidden&&away>=BACK_FROM_PLAYER)return{...spot};
      const score=away+(hidden?100:0);if(score>best){best=score;far=spot;}
    }
    return{...far};
  }
  override live(time:number,alive:number):SquadLive{
    return{...super.live(time,alive),round:this.rounds.length+1,rounds:0,left:this.over?0:Math.max(0,this.rules.limit-time),wins:this.kills,losses:this.deaths,deathmatch:true};
  }
  record():DeathmatchRecord{
    const rounds=this.snapshot();
    // A session that is left early still counts the life it was in.
    if(this.open&&this.running&&this.downs.length)
      rounds.push({index:rounds.length,result:'timeout',duration:0,one:0,many:0,downs:this.downs.map(d=>({...d}))});
    return{version:1,map:this.map,bots:this.options.bots,minutes:this.options.minutes,kills:this.kills,deaths:this.deaths,
      streak:Math.max(0,...rounds.map(r=>r.downs.length)),rounds};
  }
  private shuffled(n:number){
    const list=Array.from({length:n},(_,i)=>i);
    for(let i=n-1;i>0;i--){const j=Math.floor(this.rng.next()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
    return list;
  }
}

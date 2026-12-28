/**
 * Rounds of one player against several bots (docs/CLUTCH_ROUNDS.md): the count, the clock, who fell, and how the
 * fights went. What a round is about (clearing everybody, holding a site) belongs to the training that owns it.
 */
export type SquadResult='win'|'loss'|'timeout';
export interface SquadRules {rounds:number;/** Seconds a round may take. */limit:number;/** Seconds between the end of a round and the next. */pause:number;}
export interface SquadDown {/** Seconds into the round. */at:number;/** Where the player stood. */x:number;z:number;/** No other bot had the player in view around that moment. */alone:boolean;
  /** The player left the spot before the next bot saw them. Null when it cannot be told: the last bot, or one already watching. */moved:boolean|null;}
export interface SquadRound {
  index:number;result:SquadResult;duration:number;
  /** Seconds in view of exactly one bot, and of two or more at once. */
  one:number;many:number;
  downs:SquadDown[];
  /** Where the player fell. */
  fall?:{x:number;z:number;alone:boolean};
}
export interface SquadSample {time:number;dt:number;x:number;z:number;/** Bots that have the player in view. */watching:number;}
export interface SquadLive {round:number;rounds:number;/** Seconds left. */left:number;alive:number;bots:number;wins:number;losses:number;last:SquadResult|null;watching:number;
  /** A deathmatch: wins are kills, losses are deaths, and the clock is the session's. */deathmatch?:true;}

/** Another bot in view this shortly (s) before a kill or a death makes it a fight against several. */
const SEVERAL=1.2;
/** Leaving the spot: this far (m), within this time (s) after a kill. */
export const MOVE_AWAY=2.5;
const MOVE_TIME=4;
const tenth=(v:number)=>Math.round(v*10)/10,hundredth=(v:number)=>Math.round(v*100)/100;

export class SquadRounds {
  readonly rounds:SquadRound[]=[];
  private startedAt=0;private endedAt:number|null=null;private one=0;private many=0;protected downs:SquadDown[]=[];private severalAt=-100;private watching=0;
  private leaving:{down:number;at:number;x:number;z:number}|null=null;private x=0;private z=0;
  constructor(readonly rules:SquadRules,readonly bots:number){}
  get index(){return this.rounds.length;}
  get running(){return this.endedAt===null;}
  get done(){return this.rounds.length>=this.rules.rounds;}
  begin(time:number){
    this.startedAt=time;this.endedAt=null;this.one=0;this.many=0;this.downs=[];this.severalAt=-100;this.watching=0;this.leaving=null;
  }
  sample(s:SquadSample){
    if(!this.running)return;
    this.x=s.x;this.z=s.z;this.watching=s.watching;
    if(s.watching===1)this.one+=s.dt;else if(s.watching>1){this.many+=s.dt;this.severalAt=s.time;}
    const l=this.leaving;if(!l)return;
    if(Math.hypot(s.x-l.x,s.z-l.z)>=MOVE_AWAY)this.left(true);else if(s.watching>0||s.time-l.at>=MOVE_TIME)this.left(false);
  }
  private left(moved:boolean){this.downs[this.leaving!.down].moved=moved;this.leaving=null;}
  timedOut(time:number){return this.running&&time-this.startedAt+1e-9>=this.rules.limit;}
  /** A bot fell. `watchers`: how many of the others see the player now. */
  down(time:number,watchers:number){
    if(!this.running)return;
    if(this.leaving)this.left(false);
    this.downs.push({at:hundredth(time-this.startedAt),x:tenth(this.x),z:tenth(this.z),alone:watchers===0&&time-this.severalAt>=SEVERAL,moved:null});
    if(watchers===0)this.leaving={down:this.downs.length-1,at:time,x:this.x,z:this.z};
  }
  finish(result:SquadResult,time:number){
    if(!this.running)return;
    this.endedAt=time;this.leaving=null;
    this.rounds.push({index:this.rounds.length,result,duration:hundredth(time-this.startedAt),one:hundredth(this.one),many:hundredth(this.many),downs:this.downs,
      ...(result==='loss'?{fall:{x:tenth(this.x),z:tenth(this.z),alone:time-this.severalAt>=SEVERAL}}:{})});
  }
  live(time:number,alive:number):SquadLive{
    const wins=this.rounds.filter(r=>r.result==='win').length;
    return{round:Math.min(this.rules.rounds,this.rounds.length+(this.running?1:0)),rounds:this.rules.rounds,left:Math.max(0,this.rules.limit-((this.endedAt??time)-this.startedAt)),
      alive,bots:this.bots,
      wins,losses:this.rounds.length-wins,last:this.running?null:this.rounds.at(-1)?.result??null,watching:this.running?this.watching:0};
  }
  snapshot():SquadRound[]{return this.rounds.map(r=>({...r,downs:r.downs.map(d=>({...d})),...(r.fall?{fall:{...r.fall}}:{})}));}
}

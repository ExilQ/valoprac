import type {DefenderMemory} from '../../engine/tactical/DefenderAI';
import type {FootworkController} from '../../engine/tactical/footwork/FootworkController';
import {SeededRandom} from '../../engine/simulation/random';
import type {Target} from '../../engine/targets/Target';
import type {Vec3} from '../../engine/types';
import {PathSmoother,type NavGrid} from './NavGrid';

/**
 * Several bots looking for one player (docs/CLUTCH_ROUNDS.md). Shared by the trainings with rounds against a group.
 *  - Roster: who has set off and who still waits.
 *  - Information: what a bot sees or hears itself, and what its mates tell it SHARE_DELAY later.
 *  - Search: where nobody has looked for longest, and first around the last place the player was noticed.
 *  - Room: two bots never stand in the same place.
 * It is never given the player. Everything it knows about them comes out of the bots' own memories, which hold dated
 * observations (DefenderAI.detect and hear), so a player who is neither seen nor heard cannot change what the bots do.
 */
/** Seconds until the others know what one of them noticed. A bot that falls sooner has told nobody. */
export const SHARE_DELAY=.6;
/** Bots keep their middles this far apart (m): two bodies of 0.3 m and a little air. */
export const BOT_ROOM=.64;
export interface SquadPlan {/** How many set off together. */group:number;/** Seconds between one group and the next. */gap:number;
  /** They come with the crosshair on the last trace of the player, instead of on the way ahead. */preaim:boolean;seed:number;}
/** A dated place where the player was seen or heard. */
export interface Sighting {x:number;y:number;z:number;at:number;}
interface Message extends Sighting {by:number;due:number;}
export interface Mate {
  /** Bots of one group look for the player together. */
  group:number;released:boolean;started:boolean;
  own:Sighting|null;told:Sighting|null;sentAt:number;
  goal:Vec3|null;/** Time of the sighting the goal came from; null on a search. */lead:number|null;/** Newest sighting already looked into. */followed:number;
  path:Vec3[];corner:number;smoother:PathSmoother|null;going:boolean;fought:boolean;
  lookUntil:number;turnAt:number;replanAt:number;
  /** Where it was at the last look at its progress. */
  mark:{x:number;z:number;at:number};
}
export interface SquadWorld {grid:NavGrid;/** Places to look at, over the whole map. */spots:readonly Vec3[];/** Nothing solid between two points. */clear:(a:Vec3,b:Vec3)=>boolean;}

/** The first ones set off this long (s) after the start: time to look where one is. */
const SET_OFF=[1.4,2.4] as const;
const SHARE_EVERY=.3,/** A sighting older than this (s) is no longer a place to run to. */FRESH=9,/** Seconds a sighting still draws the search near it. */TRAIL=28;
const /** Metres. */ WAIT_FOR=12,REPLAN_EVERY=.7,MOVED=3,SPOTS_PER_TICK=6,SIGHT=24,EYE=1.55,CHEST=1.2,UNSEEN=45;
/** The next group sets off this soon (s) after everybody before it has fallen. */
const RELIEF=2.5;
/** The one ahead of its partner by more than this (m) slows down to arrive together. */
const LEAD=5,LEAD_PACE=.5,/** Less than 0.7 m in this time (s) is not getting anywhere. */STALL=1.5;
const spotLists=new WeakMap<NavGrid,readonly Vec3[]>();
/** The places a group looks at on a map. */
export function squadSpots(grid:NavGrid):readonly Vec3[]{let list=spotLists.get(grid);if(!list)spotLists.set(grid,list=grid.spots(5));return list;}
export const flat=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);

export class SquadMind {
  readonly mates:Mate[];readonly messages:Message[]=[];
  protected readonly rng:SeededRandom;private readonly seenAt:number[];private look=0;private turn=0;private nextGroup=1;private nextAt:number;private emptyAt=-1;private pathAt=-1;
  protected readonly world!:SquadWorld;
  constructor(count:number,private readonly plan:SquadPlan,world:SquadWorld,time:number){
    // The map never changes and is large, so it stays out of the replay checksum.
    Object.defineProperty(this,'world',{value:world,enumerable:false});
    this.rng=new SeededRandom(plan.seed);
    this.seenAt=world.spots.map(()=>time-UNSEEN);
    this.nextAt=time+plan.gap;
    this.mates=Array.from({length:count},(_,i)=>this.fresh(Math.floor(i/plan.group),i<plan.group,time+this.rng.range(...SET_OFF)));
  }
  /** A bot that has done and noticed nothing yet. */
  protected fresh(group:number,released:boolean,lookUntil:number):Mate{
    return{group,released,started:false,own:null,told:null,sentAt:-100,goal:null,lead:null,followed:-100,
      path:[],corner:0,smoother:null,going:false,fought:false,lookUntil,turnAt:0,replanAt:0,mark:{x:0,z:0,at:0}};
  }
  /** Bots that have set off, for tests and the results. */
  get released(){return this.mates.filter(m=>m.released).length;}

  /** Once a tick, before the bots act. */
  think(time:number,targets:readonly Target[],memories:readonly DefenderMemory[]){
    const alive=(i:number)=>targets[i].enabled&&targets[i].active;
    this.release(time,alive);
    for(let i=0;i<this.mates.length;i++)if(alive(i))this.notice(i,memories[i],time);
    while(this.messages.length&&this.messages[0].due<=time+1e-9){
      const {by,due:_,...sighting}=this.messages.shift()!;
      if(alive(by))for(let i=0;i<this.mates.length;i++){const told=this.mates[i].told;if(i!==by&&alive(i)&&(!told||told.at<sighting.at))this.mates[i].told={...sighting};}
    }
    this.lookAround(time,targets,memories,alive);
  }
  protected release(time:number,alive:(i:number)=>boolean){
    const waiting=this.mates.some((m,i)=>!m.released&&alive(i));if(!waiting)return;
    if(this.mates.some((m,i)=>m.released&&alive(i)))this.emptyAt=-1;else if(this.emptyAt<0)this.emptyAt=time;
    if(time<this.nextAt&&(this.emptyAt<0||time<this.emptyAt+RELIEF))return;
    this.mates.forEach((m,i)=>{if(m.group===this.nextGroup&&alive(i))m.released=true;});
    this.nextGroup++;this.nextAt=time+this.plan.gap;this.emptyAt=-1;
  }
  /** Takes over what a bot has noticed since the last tick, and has it tell the others. */
  private notice(i:number,m:DefenderMemory,time:number){
    const mate=this.mates[i],seen=m.lastSeen>=m.lastHeard,at=seen?m.lastSeen:m.lastHeard,point=seen?m.known:m.lastHeardPoint;
    if(!point||at<0||mate.own&&at<=mate.own.at)return;
    mate.own={x:point.x,y:point.y,z:point.z,at};
    if(at<mate.sentAt+SHARE_EVERY)return;
    mate.sentAt=at;this.messages.push({...mate.own,by:i,due:time+SHARE_DELAY});
  }
  /** Marks the places a bot can see from where it is: a few of them for one bot a tick. */
  private lookAround(time:number,targets:readonly Target[],memories:readonly DefenderMemory[],alive:(i:number)=>boolean){
    const {spots,clear}=this.world;this.turn=(this.turn+1)%this.mates.length;
    if(!alive(this.turn))return;
    const p=targets[this.turn].position,{face}=memories[this.turn],eye={x:p.x,y:p.y+EYE,z:p.z};
    for(let k=0;k<SPOTS_PER_TICK;k++){
      this.look=(this.look+1)%spots.length;
      const s=spots[this.look],dx=s.x-p.x,dz=s.z-p.z,d=Math.hypot(dx,dz);
      if(d<2.5||d<SIGHT&&dx*face.x+dz*face.z>.35*d&&clear(eye,{x:s.x,y:s.y+CHEST,z:s.z}))this.seenAt[this.look]=time;
    }
  }
  private lastKnown(mate:Mate):Sighting|null{const {own,told}=mate;return own&&(!told||own.at>=told.at)?own:told;}
  protected partner(i:number,targets:readonly Target[]):Mate|null{
    const j=this.mates.findIndex((m,k)=>k!==i&&m.group===this.mates[i].group&&m.released&&targets[k].active);
    return j<0?null:this.mates[j];
  }

  /** Where one bot's feet go this tick. Returns the share of its speed it uses. */
  guide(i:number,targets:readonly Target[],m:DefenderMemory,feet:FootworkController,time:number):number{
    const mate=this.mates[i],t=targets[i];
    if(!mate.started){mate.started=true;return 1;}
    if(m.visible>0||feet.phase==='fight'){
      // A bot the player found on its post is in the round from then on.
      mate.released=mate.fought=true;mate.going=false;mate.goal=null;mate.smoother=null;return 1;
    }
    if(!mate.released)return 1;
    const last=this.lastKnown(mate);
    if(mate.fought){
      // The player got away: some go after them at once, some wait for them to come back out.
      mate.fought=false;feet.travel([{x:t.position.x,y:t.position.y,z:t.position.z}]);
      mate.lookUntil=time+(this.rng.next()<.25+m.profile.tactics*.4?.1:this.rng.range(1.2,3.2));mate.turnAt=mate.lookUntil;
      if(last)this.face(m,t.position,last);
      return 1;
    }
    const news=last&&time-last.at<FRESH&&last.at>mate.followed&&this.heeds(i,last)?last:null;
    if(mate.smoother){
      const path=mate.smoother.step(this.world.grid);
      if(path){mate.smoother=null;mate.path=path;mate.corner=0;mate.going=true;mate.mark={x:t.position.x,z:t.position.z,at:time};feet.travel(path);}
    }else if(mate.going&&(feet.phase!=='travel'||this.stopShort(i,targets,time))){
      if(feet.phase==='travel')feet.travel([{x:t.position.x,y:t.position.y,z:t.position.z}]);
      mate.going=false;if(mate.lead!==null)mate.followed=Math.max(mate.followed,mate.lead);
      mate.goal=null;mate.lookUntil=time+this.rng.range(.35,1.1);mate.turnAt=time;
    }else if(mate.going?news&&time>=mate.replanAt&&mate.goal&&flat(news,mate.goal)>MOVED:time>=mate.lookUntil&&m.gun.reloadingUntil===null)this.depart(i,targets,time,news);
    if(!mate.going){this.lookRound(mate,m,time);return 1;}
    this.watchPath(mate,m,t.position,news);
    return this.pace(i,targets);
  }
  /** A mate already stands where it is going, or it has hardly moved for a while. */
  private stopShort(i:number,targets:readonly Target[],time:number){
    const mate=this.mates[i],p=targets[i].position,{goal,mark}=mate;
    if(goal&&flat(p,goal)<1.6&&targets.some((o,j)=>j!==i&&o.enabled&&o.active&&flat(o.position,goal)<1.1))return true;
    if(time<mark.at+STALL)return false;
    const stuck=flat(p,mark)<.7;mate.mark={x:p.x,z:p.z,at:time};return stuck;
  }
  /** Whether a bot goes to where the player was last noticed. A training with a place to be in overrides this. */
  protected heeds(_i:number,_last:Sighting):boolean{return true;}
  /** Chooses the next place and starts on the way there. At most one search for a path a tick. */
  private depart(i:number,targets:readonly Target[],time:number,news:Sighting|null){
    if(this.pathAt===time)return;this.pathAt=time;
    const mate=this.mates[i],from=targets[i].position,partner=this.partner(i,targets),together=partner&&partner.goal&&partner.lead===null?partner.goal:null;
    const arrived=together!==null&&flat(from,together)<4;
    // First at the place of the two: waits for a partner that is nearly there, not for one still far away.
    if(!news&&arrived&&flat(targets[this.mates.indexOf(partner!)].position,together)<WAIT_FOR){mate.lookUntil=time+.4;return;}
    const goal=news??(together&&!arrived?together:this.nextSpot(i,from,time,partner&&!arrived?targets[this.mates.indexOf(partner)].position:from));
    if(!goal){this.stay(i,time);return;}
    mate.replanAt=time+REPLAN_EVERY;
    // Two that go to one place come from two sides where the map has them.
    const avoid=this.avoid(i)??(partner?.goal&&partner.path.length&&flat(partner.goal,goal)<4?partner.path.filter(p=>flat(p,goal)>5&&flat(p,from)>4):undefined);
    const path=this.world.grid.path(from,goal,avoid?.length?avoid:undefined);
    if(!path||path.length<2){if(news)mate.followed=news.at;mate.goal=null;mate.lookUntil=time+.4;return;}
    mate.goal={x:goal.x,y:goal.y,z:goal.z};mate.lead=news?.at??null;mate.smoother=new PathSmoother(path);
  }
  /** The bot is where it wants to be, with nothing new to look into. */
  protected stay(i:number,time:number){this.mates[i].lookUntil=time+.4;}
  /** Places a bot goes round, before those on its partner's way. */
  protected avoid(_i:number):readonly Vec3[]|undefined{return undefined;}
  /** The place nobody has looked at for longest, not too far for either of a pair, near the last trace of the player, and not where a mate is going. Null: stay. */
  protected nextSpot(i:number,from:Vec3,time:number,other:Vec3):Vec3|null{
    const {spots}=this.world,last=this.lastKnown(this.mates[i]),age=last?time-last.at:Infinity;let best=spots[0],top=-Infinity;
    for(let k=0;k<spots.length;k++){
      // Never the place it already stands on: that would win whenever everything near was looked at lately.
      const s=spots[k],away=flat(s,from),luck=this.rng.range(0,6);if(away<4)continue;
      let score=Math.min(UNSEEN,time-this.seenAt[k])-Math.max(away,flat(s,other))*.45+luck;
      if(last&&age<TRAIL)score+=30*Math.max(0,1-flat(s,last)/(9+age*1.2));
      for(let j=0;j<this.mates.length;j++){const mate=this.mates[j];if(j!==i&&mate.goal&&mate.group!==this.mates[i].group&&flat(mate.goal,s)<12)score-=18;}
      if(score>top){top=score;best=s;}
    }
    return best;
  }
  private pace(i:number,targets:readonly Target[]){
    const mate=this.mates[i],partner=this.partner(i,targets),j=partner?this.mates.indexOf(partner):-1;
    if(!partner?.goal||!partner.going||!mate.goal||flat(partner.goal,mate.goal)>4)return 1;
    return flat(targets[i].position,mate.goal)<flat(targets[j].position,partner.goal)-LEAD?LEAD_PACE:1;
  }
  protected face(m:DefenderMemory,from:Vec3,to:{x:number;z:number}){const d=flat(from,to);if(d>.3)m.holdingFace={x:(to.x-from.x)/d,y:0,z:(to.z-from.z)/d};}
  /** On the way: the crosshair on the corner ahead, or on the last trace of the player once it is near. */
  private watchPath(mate:Mate,m:DefenderMemory,at:Vec3,news:Sighting|null){
    const {path}=mate;while(mate.corner<path.length-1&&flat(path[mate.corner],at)<2)mate.corner++;
    if(this.plan.preaim&&news&&flat(news,at)<14)this.face(m,at,news);else if(flat(path[mate.corner],at)>.6)this.face(m,at,path[mate.corner]);
  }
  /** Standing: looks to one side and the other. */
  private lookRound(mate:Mate,m:DefenderMemory,time:number){
    if(time<mate.turnAt)return;
    mate.turnAt=time+this.rng.range(.35,.7);
    const turn=this.rng.range(-1.3,1.3),s=Math.sin(turn),c=Math.cos(turn),{x,z}=m.holdingFace;m.holdingFace={x:x*c+z*s,y:0,z:z*c-x*s};
  }
  /** After a bot has moved: out of the way of the others. `ground` is the floor a bot can stand on there. */
  makeRoom(i:number,targets:readonly Target[],dt:number,ground:(x:number,z:number,y:number)=>number|null){
    const t=targets[i],{position:p,previous:from}=t;
    const inside=(x:number,z:number)=>targets.some((o,j)=>j!==i&&o.enabled&&o.active&&Math.abs(o.position.y-p.y)<1.8&&flat(o.position,{x,z})<BOT_ROOM-1e-9);
    if(!inside(p.x,p.z))return;
    // Everybody passes on the same side, so two that meet in a corridor get past each other.
    const dx=p.x-from.x,dz=p.z-from.z,d=Math.hypot(dx,dz);
    if(d>1e-6)for(const [ahead,side] of SIDESTEPS){
      const x=from.x+dx*ahead-dz*side,z=from.z+dz*ahead+dx*side,y=ground(x,z,from.y);
      if(y!==null&&!inside(x,z)){p.set(x,y,z);t.velocity.set((x-from.x)/dt,0,(z-from.z)/dt);return;}
    }
    p.copy(from);t.velocity.set(0,0,0);
  }
}
/** Ways round somebody, as shares of the step ahead and to the side. */
const SIDESTEPS=[[.8,.6],[.5,.86],[0,1],[-.5,.86],[0,-1]] as const;

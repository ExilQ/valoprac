import type {DefenderMemory} from '../../engine/tactical/DefenderAI';
import type {FootworkController} from '../../engine/tactical/footwork/FootworkController';
import type {Target} from '../../engine/targets/Target';
import type {Vec3} from '../../engine/types';
import {flat,SquadMind,type Mate,type Sighting,type SquadPlan,type SquadWorld} from '../squad/SquadMind';

/**
 * The bots of smoke and flash rounds (docs/SMOKE_FLASH.md): each waits out of sight, then walks its one way, past the smoke,
 * through it or round the corner of the flash. From there on it looks for the player like any group, and like every group it is never given them.
 */
export interface SmokePlan extends SquadPlan {/** Where each bot walks to, and seconds until it sets off. */to:Vec3[];after:number[];/** Middle of a smoke the bots walk round. */round?:Vec3;}
/** The end of the way counts as reached this near (m). */
const REACHED=1.5;

export class SmokeMind extends SquadMind {
  private readonly startedAt:number;private readonly passed:boolean[];
  private readonly way!:SmokePlan;
  constructor(count:number,plan:SmokePlan,world:SquadWorld,time:number){
    super(count,plan,world,time);
    // Follows from the session option and the seed, so it stays out of the replay checksum like the map.
    Object.defineProperty(this,'way',{value:plan,enumerable:false});
    this.startedAt=time;this.passed=this.mates.map(()=>false);
    this.mates.forEach((m,i)=>{m.group=i;m.released=false;});
  }
  protected override partner():Mate|null{return null;}
  protected override release(time:number,alive:(i:number)=>boolean){
    this.mates.forEach((m,i)=>{if(!m.released&&alive(i)&&time>=this.startedAt+this.way.after[i]){m.released=true;m.lookUntil=time;}});
  }
  protected override heeds(i:number,_last:Sighting){return this.passed[i];}
  protected override avoid(i:number){return this.way.round&&!this.passed[i]?[this.way.round]:undefined;}
  protected override nextSpot(i:number,from:Vec3,time:number,other:Vec3):Vec3|null{return this.passed[i]?super.nextSpot(i,from,time,other):this.way.to[i];}
  override guide(i:number,targets:readonly Target[],m:DefenderMemory,feet:FootworkController,time:number):number{
    const mate=this.mates[i],pace=super.guide(i,targets,m,feet,time);
    // A fight on the way ends it: from then on the bot goes after what it knows.
    if(mate.fought||mate.released&&flat(targets[i].position,this.way.to[i])<REACHED)this.passed[i]=true;
    return mate.released?pace:0;
  }
}

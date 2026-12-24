import type {DefenderMemory} from '../../engine/tactical/DefenderAI';
import type {FootworkController} from '../../engine/tactical/footwork/FootworkController';
import type {Target} from '../../engine/targets/Target';
import type {Vec3} from '../../engine/types';
import {flat,SquadMind,type Mate,type Sighting,type SquadPlan,type SquadWorld} from '../squad/SquadMind';

/**
 * The bots of site rounds (docs/SITE_ROUNDS.md): a group with a place to be in.
 *  - Defence: each bot passes its way in, then one sets the beacon up while the others look round the site.
 *  - Retake: each bot holds its post, and goes back to it after a fight.
 * Like every group it is never given the player. The sound of the beacon being switched off tells where the beacon is, which the bots know.
 */
export interface SitePlan extends SquadPlan {
  /** Middle of the site, and how far from it (m) a bot follows a trace of the player. */
  centre:Vec3;follow:number;
  /** Defence. Points each bot passes one after the other, the last of them the way in; seconds until it sets off; where the beacon goes. */
  entry?:{ways:Vec3[][];after:number[];plant:Vec3;/** The bots that come in keep quiet on the way. */quiet:boolean;
    /** Places inside the zone, which a bot goes round until it comes in. */inside:readonly Vec3[]};
  /** Retake. The posts and what each one watches; whether they come out when they hear the beacon being switched off. */
  posts?:{at:Vec3[];watch:Vec3[];listen:boolean};
}
/** A point on the way counts as passed this near (m). */
const PASSED=2.5,/** Near enough to the spot to set the beacon up. */AT_PLANT=1.3,/** Back on the post. */AT_POST=1.2,/** Share of the run speed that makes no sound. */QUIET=.48;
/** Seconds between two looks at who should set the beacon up, and until the next bot comes when nobody is left. */
const CHOOSE_EVERY=1.5,RELIEF=1.2;
/** How far (m) the switching off is heard. */
const DEFUSE_HEARD=30;

export class SiteMind extends SquadMind {
  /** The bot setting the beacon up right now. */
  planting:number|null=null;
  private carrier:number|null=null;private chooseAt=0;private readonly passed:number[];private readonly startedAt:number;private emptySince=-1;private kneltAt=0;
  /** Someone has come as far as the way in (seconds), for the results. */
  arrivedAt:number|null=null;
  private readonly site!:SitePlan;
  constructor(count:number,plan:SitePlan,world:SquadWorld,time:number){
    super(count,plan,world,time);
    // Follows from the session option and the seed, so it stays out of the replay checksum like the map.
    Object.defineProperty(this,'site',{value:plan,enumerable:false});
    this.startedAt=time;this.passed=this.mates.map(()=>0);
    this.mates.forEach((m,i)=>{m.group=i;m.released=!!plan.entry&&plan.entry.after[i]<=0;});
  }
  /** Bots that have come in, for the tests. */
  get inside(){const ways=this.site.entry?.ways;return ways?this.passed.filter((n,i)=>n>=ways[i].length).length:0;}
  protected override partner():Mate|null{return null;}
  protected override release(time:number,alive:(i:number)=>boolean){
    const {entry}=this.site;if(!entry)return;
    const out=this.mates.some((m,i)=>m.released&&alive(i));if(out)this.emptySince=-1;else if(this.emptySince<0)this.emptySince=time;
    this.mates.forEach((m,i)=>{if(!m.released&&time>=this.startedAt+entry.after[i])m.released=true;});
    if(!out&&time>=this.emptySince+RELIEF){const next=this.mates.find((m,i)=>!m.released&&alive(i));if(next)next.released=true;}
  }
  override think(time:number,targets:readonly Target[],memories:readonly DefenderMemory[]){
    super.think(time,targets,memories);
    const {entry}=this.site;if(!entry)return;
    const alive=(i:number)=>targets[i].enabled&&targets[i].active;
    for(let i=0;i<this.mates.length;i++){
      const way=entry.ways[i];if(!alive(i)||this.passed[i]>=way.length)continue;
      const near=flat(targets[i].position,way[this.passed[i]]);
      if(this.passed[i]===way.length-1&&near<6)this.arrivedAt??=time;
      if(near<PASSED)this.passed[i]++;
    }
    if(this.planting!==null&&!alive(this.planting))this.planting=null;
    if(this.carrier!==null&&!alive(this.carrier)){this.carrier=null;this.chooseAt=time;}
    if(this.planting!==null||time<this.chooseAt)return;
    this.chooseAt=time+CHOOSE_EVERY;
    let best:number|null=null,distance=Infinity;
    for(let i=0;i<this.mates.length;i++){
      if(!alive(i)||this.passed[i]<entry.ways[i].length||memories[i].visible>0)continue;
      const d=flat(targets[i].position,entry.plant)-(i===this.carrier?3:0);if(d<distance){distance=d;best=i;}
    }
    if(best===null||best===this.carrier)return;
    // Drops what it was about to look at.
    this.carrier=best;const mate=this.mates[best];mate.going=false;mate.smoother=null;mate.goal=null;mate.lookUntil=time;
  }
  protected override heeds(i:number,last:Sighting){
    const {entry,posts,centre,follow}=this.site;
    if(entry&&(this.passed[i]<entry.ways[i].length||i===this.carrier))return false;
    return (!posts||posts.listen)&&flat(last,centre)<follow;
  }
  protected override avoid(i:number){const {entry}=this.site;return entry&&this.passed[i]<entry.ways[i].length?entry.inside:undefined;}
  protected override nextSpot(i:number,from:Vec3,time:number,other:Vec3):Vec3|null{
    const {entry,posts}=this.site;
    if(posts)return flat(from,posts.at[i])>AT_POST?posts.at[i]:null;
    if(entry&&this.passed[i]<entry.ways[i].length)return entry.ways[i][this.passed[i]];
    if(entry&&i===this.carrier)return flat(from,entry.plant)>AT_PLANT?entry.plant:null;
    return super.nextSpot(i,from,time,other);
  }
  override guide(i:number,targets:readonly Target[],m:DefenderMemory,feet:FootworkController,time:number):number{
    const {entry,posts}=this.site,mate=this.mates[i],t=targets[i];
    if(this.planting===i){
      // Seen the player, or hit: up again, and what was done is lost.
      if(m.visible<=0&&(t.tag?.at??-100)<this.kneltAt)return 1;
      this.planting=null;mate.lookUntil=time+this.rng.range(.8,1.6);
    }
    if(feet.kneel)delete feet.kneel;
    const out=mate.released,pace=super.guide(i,targets,m,feet,time);
    if(entry){
      if(this.planting===i)feet.kneel=true;
      return entry.quiet&&this.passed[i]<entry.ways[i].length&&entry.ways[i].length===1?Math.min(pace,QUIET):pace;
    }
    // Back on the post: takes up its angle again.
    if(posts&&out&&!mate.released){this.face(m,t.position,posts.watch[i]);feet.travel([{x:t.position.x,y:t.position.y,z:t.position.z}]);
    }
    return pace;
  }
  /** At the place of the beacon: starts on it. Back on the post: waits there again. */
  protected override stay(i:number,time:number){
    super.stay(i,time);
    if(this.site.posts)this.mates[i].released=false;else if(i===this.carrier){this.planting=i;this.kneltAt=time;}
  }
  /** The beacon is being switched off, and can be heard. Difficult bots come out one after the other. */
  hearDefuse(at:Vec3,time:number,targets:readonly Target[]){
    if(!this.site.posts?.listen)return;
    this.mates.forEach((mate,i)=>{
      const t=targets[i];if(!t.enabled||!t.active||flat(t.position,at)>DEFUSE_HEARD)return;
      mate.told={x:at.x,y:at.y,z:at.z,at:time};
      if(!mate.released){mate.released=true;mate.lookUntil=time+this.rng.range(.2,1.4);}
    });
  }
}

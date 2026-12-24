import {SeededRandom} from '../../engine/simulation/random';
import type {Settings,Vec3} from '../../engine/types';
import {SKILL_LEVEL} from '../squad/skillLevel';
import {placeOf} from '../squad/starts';
import {SquadRounds,type SquadResult,type SquadSample} from '../squad/SquadRounds';
import type {SitePlan} from './SiteMind';
import {inZone,SITE_LAYOUTS,zoneCentre,type SiteLayout} from './siteLayouts';
import {DEFUSE_KEPT,DEFUSE_REACH,DEFUSE_TIME,PLANT_TIME,SITE_RULES,type SiteEnd,type SiteLive,type SiteOptions,type SiteRecord,type SiteRound,type SiteSound,type SiteSoundKind} from './siteTypes';

/** From this difficulty on (0-1) the bots make noise on one side and come in on the other, and come out when they hear the beacon. */
export const TRICKS_FROM=.5;
/** Share of the difficult rounds with noise on the wrong side: often enough to doubt every sound, never certain. */
const FEINTS=.6;
/** Seconds between two bots setting off, from the easiest to the hardest. */
const STAGGER=[5,.8] as const;
/** The bot that makes noise is on its own this long (s) before the first of the others sets off quietly. */
const FEINT_LEAD=1;
/** The player has looked at the way in: within this angle (radians) of it, for this long (s). */
const NOTICE_ANGLE=28*Math.PI/180,NOTICE_TIME=.3;
/** Letting go sooner than this (s) is not a cut. */
const TOUCH=.3;
const hundredth=(v:number)=>Math.round(v*100)/100;
export interface SiteStart {player:Vec3;/** Radians. */yaw:number;bots:Vec3[];/** What each bot looks at first. */watch:Vec3[];plan:SitePlan;beacon:Vec3;}
export interface SiteSample extends SquadSample {/** Where the player looks (radians). */yaw:number;/** When a bot first came to the way in. */arrivedAt:number|null;}
type Extra=Omit<SiteRound,'index'|'result'|'duration'|'one'|'many'|'downs'|'fall'>;

/** The rounds of one session of site defence or retake: what comes next, the beacon, and what the results need. */
export class SiteSession extends SquadRounds {
  private readonly rng:SeededRandom;private readonly bags:Record<'way'|'place'|'beacon',number[]>={way:[],place:[],beacon:[]};
  private readonly extras:Extra[]=[];
  private from=0;private work=0;private kept=false;private busy=false;private near=false;private cuts=0;private contact:number|null=null;private noticed:number|null=null;private looking=0;
    private arrivedAt:number|null=null;private clearedAt:number|null=null;
  private startedWork:number|null=null;private signalAt=0;private workAt=0;private way:0|1=0;private feint=false;
  /** Where the beacon stands, or will be set up. */
  beacon:Vec3={x:0,y:0,z:0};
  private readonly layout!:SiteLayout;
  constructor(private readonly map:string,readonly options:SiteOptions,seed:number){
    super(SITE_RULES[options.task],options.bots);this.rng=new SeededRandom(seed);
    Object.defineProperty(this,'layout',{value:SITE_LAYOUTS[map],enumerable:false});
  }
  get defending(){return this.options.task==='defend';}
  /** The zone and the ways in, for the marks on the ground. */
  get site(){return this.layout;}
  /** Every entry once, in a new order, before any comes again. */
  private draw(bag:'way'|'place'|'beacon',list:readonly number[]){
    const left=this.bags[bag];
    if(!left.length)left.push(...this.shuffled(list));
    return left.pop()!;
  }
  private shuffled(list:readonly number[]){
    const out=[...list];for(let i=out.length-1;i>0;i--){const j=Math.floor(this.rng.next()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
    return out;
  }
  /** The next round. `inside`: places in the zone, for bots that go round it. */
  next(skill:Settings['defenderSkill'],difficulty:number|undefined,inside:readonly Vec3[]):SiteStart{
    const {layout}=this,level=difficulty??SKILL_LEVEL[skill],tricks=level>=TRICKS_FROM,centre=zoneCentre(layout),n=this.options.bots,all=(count:number)=>Array.from({length:count},(_,i)=>i);
    const base={group:1,gap:0,preaim:level>=.25,seed:Math.floor(this.rng.next()*4294967296),centre};
    if(this.defending){
      // Both ways twice in every four rounds.
      this.way=this.draw('way',[0,0,1,1]) as 0|1;this.feint=tricks&&this.rng.next()<FEINTS;
      const hold=layout.holds[this.draw('place',all(layout.holds.length))],plant=placeOf(layout.plants[this.draw('beacon',all(layout.plants.length))]);
      const way=layout.ways[this.way],other=layout.ways[1-this.way],at=placeOf(way.at),order=this.shuffled(all(5)),gap=STAGGER[0]+(STAGGER[1]-STAGGER[0])*level;
      const bots=order.slice(0,n).map(i=>placeOf(way.from[i])),ways=bots.map(()=>[at]),after=bots.map((_,i)=>i*gap);
      if(this.feint){
        const [a,b]=other.noise.map(placeOf);bots[0]=placeOf(other.from[order[0]]);ways[0]=[a,b,at];
        for(let i=1;i<n;i++)after[i]=FEINT_LEAD+(i-1)*gap;
      }
      this.beacon=plant;
      return{player:placeOf(hold.at),yaw:hold.yaw*Math.PI/180,bots,watch:ways.map(list=>list[0]),beacon:plant,plan:{...base,follow:16,entry:{ways,after,plant,quiet:this.feint,inside}}};
    }
    this.feint=false;
    const player=placeOf(layout.returns[this.draw('place',all(layout.returns.length))]),beacon=placeOf(layout.beacons[this.draw('beacon',all(layout.beacons.length))]);
    const at=this.shuffled(all(layout.posts.length)).slice(0,n).map(i=>placeOf(layout.posts[i])),watch=at.map((_,i)=>placeOf(layout.ways[i%2].at));
    this.beacon=beacon;
    return{player,yaw:Math.atan2(player.x-beacon.x,player.z-beacon.z),bots:at,watch,beacon,plan:{...base,follow:14,posts:{at,watch,listen:tricks}}};
  }
  override begin(time:number){
    super.begin(time);this.from=time;this.work=0;this.kept=false;this.busy=false;this.near=false;this.cuts=0;this.contact=null;this.noticed=null;this.looking=0;this.arrivedAt=null;
      this.clearedAt=null;this.startedWork=null;this.signalAt=time+1;this.workAt=0;
  }
  private remaining(time:number){return Math.max(0,this.rules.limit-(time-this.from));}
  observe(s:SiteSample){
    this.sample(s);if(!this.running)return;
    if(s.watching>0)this.contact??=s.time-this.from;
    this.arrivedAt=s.arrivedAt;
    if(!this.defending||this.noticed!==null||s.arrivedAt===null)return;
    const [x,,z]=this.layout.ways[this.way].at,turn=Math.atan2(s.x-x,s.z-z)-s.yaw,off=Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)));
    this.looking=off<NOTICE_ANGLE?this.looking+s.dt:0;
    if(this.looking>=NOTICE_TIME)this.noticed=Math.max(0,s.time-NOTICE_TIME-s.arrivedAt);
  }
  override down(time:number,watchers:number){if(this.running)this.contact??=time-this.from;super.down(time,watchers);}
  /** The last bot has fallen in a retake: the beacon is still on. */
  cleared(time:number){this.clearedAt??=time;if(!this.busy)this.startedWork=null;}
  /** One tick of a bot setting the beacon up, or of nobody doing so. True when it is done. */
  plant(on:boolean,dt:number,time:number,say:(sound:SiteSound)=>void):boolean{
    if(!this.running)return false;
    if(!on){if(this.busy){this.cuts++;this.work=0;}this.busy=false;return false;}
    if(!this.busy){this.busy=true;this.work=0;this.workAt=time;}
    if(time+1e-9>=this.workAt){this.workAt=time+.5;this.say('plant',time,say);}
    this.work+=dt;if(this.work<PLANT_TIME-1e-9)return false;
    this.say('done',time,say);return true;
  }
  /** One tick of the player at the beacon. `use`: the key is down; `ready`: alive, on the ground. Returns whether the player is held there. */
  defuse(use:boolean,ready:boolean,at:Vec3,dt:number,time:number,say:(sound:SiteSound)=>void):'no'|'busy'|'done'{
    if(!this.running||this.defending)return 'no';
    const {beacon}=this;this.near=ready&&Math.hypot(at.x-beacon.x,at.z-beacon.z)<=DEFUSE_REACH&&Math.abs(at.y-beacon.y)<1;
    if(time+1e-9>=this.signalAt){const left=this.remaining(time);this.signalAt=time+(left>15?1:left>7?.5:.25);this.say('signal',time,say);}
    if(!use||!this.near){this.letGo();return 'no';}
    if(!this.busy){this.busy=true;this.workAt=time;this.startedWork??=time;}
    if(time+1e-9>=this.workAt){this.workAt=time+.5;this.say('defuse',time,say);}
    this.work+=dt;if(this.work>=DEFUSE_KEPT)this.kept=true;
    if(this.work<DEFUSE_TIME-1e-9)return 'busy';
    this.say('done',time,say);return 'done';
  }
  private letGo(){
    if(!this.busy)return;this.busy=false;
    if(this.work-(this.kept?DEFUSE_KEPT:0)>=TOUCH)this.cuts++;
    this.work=this.kept?DEFUSE_KEPT:0;
  }
  private say(kind:SiteSoundKind,time:number,say:(sound:SiteSound)=>void){say({kind,time,position:{...this.beacon}});}
  close(end:SiteEnd,time:number){
    if(!this.running)return;
    // Stopped by the player, or by the bots: not by the clock.
    if(end===(this.defending?'clear':'fell'))this.letGo();this.busy=false;
    const idle=this.clearedAt===null?null:hundredth(Math.max(0,(this.startedWork===null?time:Math.max(this.startedWork,this.clearedAt))-this.clearedAt));
    // Looking there when the round ended: that counts, however short.
    if(this.noticed===null&&this.looking>0&&this.arrivedAt!==null)this.noticed=Math.max(0,time-this.looking-this.arrivedAt);
    this.extras.push({end,left:hundredth(this.remaining(time)),contact:this.contact===null?null:hundredth(this.contact),cuts:this.cuts,
      ...(this.defending?{way:this.way,feint:this.feint,...(this.arrivedAt===null?{}:{noticed:this.noticed===null?null:hundredth(this.noticed)})}:{idle})});
    const won:SquadResult=end==='clear'||end==='held'||end==='defused'?'win':end==='late'?'timeout':'loss';
    super.finish(won,time);
  }
  siteLive():SiteLive{return{task:this.options.task,progress:Math.min(1,this.work/(this.defending?PLANT_TIME:DEFUSE_TIME)),near:this.near&&this.running,busy:this.busy,kept:this.kept,
    end:this.running?null:this.extras.at(-1)?.end??null};}
  /** The beacon can be seen: always in a retake, from the first moment of the set-up in a defence. */
  get shown(){return !this.defending||this.work>0;}
  record():SiteRecord{return{version:1,task:this.options.task,map:this.map,bots:this.bots,rounds:this.snapshot().map((round,i)=>({...round,...this.extras[i]}))};}
}
export const spotsInside=(spots:readonly Vec3[],map:string,margin=0)=>spots.filter(p=>inZone(SITE_LAYOUTS[map],p,margin));

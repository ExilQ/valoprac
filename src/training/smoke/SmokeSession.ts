import {SeededRandom} from '../../engine/simulation/random';
import type {Smoke} from '../../engine/tactical/smoke';
import type {Settings,Vec3} from '../../engine/types';
import {angleDegrees,direction} from '../exercises/gaze';
import {SKILL_LEVEL} from '../squad/skillLevel';
import {placeOf} from '../squad/starts';
import {SquadRounds,type SquadResult,type SquadSample} from '../squad/SquadRounds';
import type {SmokePlan} from './SmokeMind';
import {SMOKE_LANES,smokeOf,type SmokeLane} from './smokeLanes';
import {SMOKE_RULES,type FlashSound,type SmokeLive,type SmokeOptions,type SmokeRecord,type SmokeRound} from './smokeTypes';

/** The first bot sets off, or the flash comes round its corner, this long (s) after the start of the round. */
const SET_OFF=[1.5,4.5] as const,THROW_AT=[1.4,4] as const;
/** From the easiest to the hardest: seconds between two bots, of a flash in the air, and from the flash to the bot behind it. */
const STAGGER=[4,.6] as const,FUSE=[1,.55] as const,FOLLOW=[.5,0] as const;
/** Degrees between the view and a flash: all of it gets into the eyes up to the first, none from the second on. */
export const FLASH_FULL=50,FLASH_NONE=100;
/** Seconds a full flash blinds, and takes to fade; seconds until it is at its height. */
export const BLIND_HOLD=1.1,BLIND_FADE=.9;
const BLIND_RISE=.05;
const mix=([a,b]:readonly [number,number],t:number)=>a+(b-a)*t,hundredth=(v:number)=>Math.round(v*100)/100;

export interface SmokeStart {player:Vec3;/** Radians. */yaw:number;bots:Vec3[];/** What each bot looks at first. */watch:Vec3[];plan:SmokePlan;}
interface Flash {throwAt:number;popAt:number;from:Vec3;at:Vec3;}
export interface Gaze {eye:Vec3;/** Radians. */yaw:number;pitch:number;}
export interface SmokeSample extends SquadSample {/** Bots the player could see: neither a wall nor smoke is between. */inView:number;gaze:Gaze;}
type Extra=Omit<SmokeRound,'index'|'result'|'duration'|'one'|'many'|'downs'|'fall'>;

/** How much of a flash gets into the eyes (0-1), when nothing stands between. */
export function flashExposure({eye,yaw,pitch}:Gaze,at:Vec3){
  const d=Math.hypot(at.x-eye.x,at.y-eye.y,at.z-eye.z);if(d<1e-6)return 1;
  const angle=angleDegrees(direction(yaw,pitch),{x:(at.x-eye.x)/d,y:(at.y-eye.y)/d,z:(at.z-eye.z)/d});
  return Math.max(0,Math.min(1,(FLASH_NONE-angle)/(FLASH_NONE-FLASH_FULL)));
}
/** How blind the player is (0-1) this long (s) after a flash of which `exposure` got into the eyes. */
export function blindness(exposure:number,after:number){
  if(exposure<=0||after<0)return 0;
  const top=Math.min(1,exposure*1.4),hold=BLIND_HOLD*exposure;
  if(after<BLIND_RISE)return top*after/BLIND_RISE;
  return after<=hold?top:top*Math.max(0,1-(after-hold)/(BLIND_FADE*exposure));
}

/** The rounds of one session with smoke or flashes: what comes next, the flash itself, and what the results need. */
export class SmokeSession extends SquadRounds {
  private readonly rng:SeededRandom;private bag:number[]=[];private readonly extras:Extra[]=[];
  private from=0;private seenAt:number|null=null;private react:number|null=null;private inView=0;private shots=0;private wasted=0;private blind=0;
  private thrown=false;private popped=false;private exposure=0;private answer:number|null=null;
  /** The flash of this round, in seconds into it. */
  private flash:Flash|null=null;
  private readonly lanes!:readonly SmokeLane[];
  /** The smoke of this round. */
  smoke:Smoke|null=null;
  constructor(private readonly map:string,readonly options:SmokeOptions,seed:number){
    super(SMOKE_RULES,options.bots);this.rng=new SeededRandom(seed);
    Object.defineProperty(this,'lanes',{value:SMOKE_LANES[map][options.task],enumerable:false});
  }
  private shuffled(count:number){
    const out=Array.from({length:count},(_,i)=>i);for(let i=out.length-1;i>0;i--){const j=Math.floor(this.rng.next()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
    return out;
  }
  next(skill:Settings['defenderSkill'],difficulty:number|undefined):SmokeStart{
    // Every place once, in a new order, before any comes again.
    if(!this.bag.length)this.bag=this.shuffled(this.lanes.length);
    const lane=this.lanes[this.bag.pop()!],level=difficulty??SKILL_LEVEL[skill],player=placeOf(lane.player),routes=this.shuffled(lane.routes.length).slice(0,this.options.bots).map(i=>lane.routes[i]);
    this.smoke=smokeOf(lane)??null;this.flash=null;
    let first:number;
    if(lane.pops){
      const throwAt=this.rng.range(...THROW_AT),popAt=throwAt+mix(FUSE,level);
      this.flash={throwAt,popAt,from:placeOf(lane.corner!),at:placeOf(lane.pops[Math.floor(this.rng.next()*lane.pops.length)])};
      first=popAt+mix(FOLLOW,level);
    }else first=this.rng.range(...SET_OFF);
    const to=routes.map(r=>placeOf(r.to));
    return{player,yaw:lane.yaw*Math.PI/180,bots:routes.map(r=>placeOf(r.from)),watch:to,
      plan:{group:1,gap:0,preaim:level>=.25,seed:Math.floor(this.rng.next()*4294967296),to,
        after:to.map((_,i)=>first+i*mix(STAGGER,level)),...(this.options.task==='edge'?{round:placeOf(lane.smoke!)}:{})}};
  }
  override begin(time:number){
    super.begin(time);this.from=time;this.seenAt=null;this.react=null;this.inView=0;this.shots=0;this.wasted=0;this.blind=0;this.thrown=false;this.popped=false;this.exposure=0;this.answer=null;
  }
  observe(s:SmokeSample,open:(a:Vec3,b:Vec3)=>boolean,say:(sound:FlashSound)=>void){
    this.sample(s);if(!this.running)return;
    this.inView=s.inView;if(s.inView>0)this.seenAt??=s.time;
    const {flash}=this,at=s.time-this.from;if(!flash)return;
    if(!this.thrown&&at>=flash.throwAt){this.thrown=true;say({kind:'throw',time:s.time,position:{...flash.from}});}
    if(!this.popped&&at>=flash.popAt){this.popped=true;this.exposure=open(s.gaze.eye,flash.at)?flashExposure(s.gaze,flash.at):0;say({kind:'pop',time:s.time,position:{...flash.at}});}
  }
  /** The player fired. `struck`: a bot was hit. */
  shot(time:number,struck:boolean){
    if(!this.running)return;
    this.shots++;if(!struck){this.wasted++;if(!this.inView)this.blind++;}
    if(this.seenAt!==null)this.react??=time-this.seenAt;
    if(this.flash&&this.popped&&(this.inView||struck))this.answer??=time-this.from-this.flash.popAt;
  }
  override finish(result:SquadResult,time:number){
    if(!this.running)return;
    this.extras.push({shots:this.shots,wasted:this.wasted,blind:this.blind,...(this.seenAt===null?{}:{react:this.react===null?null:hundredth(this.react)}),
      ...(this.popped?{flash:{exposure:hundredth(this.exposure),answer:this.answer===null?null:hundredth(this.answer)}}:{})});
    super.finish(result,time);
  }
  /** Where the flash is in the air, on its way from the corner; null before and after. */
  flying(time:number):Vec3|null{
    const {flash}=this,at=time-this.from;if(!flash||!this.running||at<flash.throwAt||at>=flash.popAt)return null;
    const k=(at-flash.throwAt)/(flash.popAt-flash.throwAt),{from,at:to}=flash;
    return{x:from.x+(to.x-from.x)*k,y:from.y+(to.y-from.y)*k,z:from.z+(to.z-from.z)*k};
  }
  /** How blind the player is right now (0-1). */
  blindAt(time:number){return this.flash&&this.popped?blindness(this.exposure,time-this.from-this.flash.popAt):0;}
  smokeLive():SmokeLive{return{task:this.options.task,last:this.running||!this.rounds.length?null:this.record().rounds.at(-1)!};}
  record():SmokeRecord{
    const rounds=this.snapshot().map((round,i)=>({...round,...structuredClone(this.extras[i])}));
    return{version:1,task:this.options.task,map:this.map,bots:this.options.bots,rounds};
  }
}

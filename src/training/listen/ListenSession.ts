import type {Vec3} from '../../engine/types';
import {listenPlan,type PlannedQuestion} from './listenPlan';
import {LISTEN_ANSWER_SECONDS,LISTEN_QUESTIONS,MAX_REPLAYS,asksDistance,asksFloor,wrapDegrees,
  type ListenBand,type ListenFloor,type ListenLive,type ListenOptions,type ListenPhase,type ListenRecord,type ListenResult,type ListenSound,type ListenSource} from './listenTypes';

const DEG=180/Math.PI;
/** Seconds the answer stays on screen, and how soon a shot may skip it. */
export const REVEAL_SECONDS=3.2,REVEAL_SKIP=.6;
/** Full points up to this error, none from the second value on. */
export const CLEAN_ERROR=10,LOST_ERROR=60;
/** The mirror image must fit the answer this much better before it counts as front taken for back. */
const MIRROR_MARGIN=30;
interface Given {/** World yaw and pitch of the shot. */yaw:number;pitch:number;band:ListenBand|null;floor:ListenFloor|null;/** Facing when the sound last began. */facing:number;}
export interface ListenView {time:number;yaw:number;pitch:number;feet:Vec3;}

/** How far an answer is off, reading a front/back mix-up as its mirror image. */
export function directionError(bearing:number,answer:number){
  const plain=Math.abs(wrapDegrees(answer-bearing)),mirror=Math.abs(wrapDegrees(answer-(180-bearing)));
  const mirrored=Math.cos(answer/DEG)*Math.cos(bearing/DEG)<0&&plain-mirror>MIRROR_MARGIN;
  return {error:mirrored?mirror:plain,plain,mirrored};
}
export const directionPoints=(error:number)=>100*Math.max(0,Math.min(1,(LOST_ERROR-error)/(LOST_ERROR-CLEAN_ERROR)));

/**
 * One run of the hearing drill. It owns the questions, the answers and the clock, and is part of the replay checksum.
 * Nothing in the simulation stands where a sound is: the position leaves this class only as a sound and, once the
 * question is answered, as a mark.
 */
export class ListenSession {
  private readonly plan:PlannedQuestion[];
  readonly record:ListenRecord;
  private index=0;private phase:ListenPhase='wait';private phaseAt:number;
  /** When the sound of this question last began, and what of it has been played. */
  private soundAt=-1;private played=0;private heard=false;private replays=0;private firstAt=0;private shotAt=0;
  /** Facing at the first sound, which places the question, and at the latest one. */
  private facing=0;private turned=0;private origin:Vec3={x:0,y:0,z:0};
  private deadline=0;private given:Given[]=[];private soundId=0;
  /** Sounds asked and answers finished so far, for the marks on the replay's time line. */
  asked=0;answered=0;done=false;
  constructor(seed:number,readonly options:ListenOptions,time=0){
    this.plan=listenPlan(seed,options.stage);this.phaseAt=time+this.plan[0].wait;
    this.record={version:1,...(options.stage?{stage:options.stage}:{}),goal:LISTEN_QUESTIONS,results:[]};
  }
  private get question(){return this.plan[this.index];}
  get revealing(){return this.phase==='reveal';}
  /** One tick. Returns the sounds that start in it. */
  step(view:ListenView,shoot:boolean,again:boolean):ListenSound[]{
    const {time}=view;if(this.done)return[];
    if(this.phase==='wait'){if(time+1e-9<this.phaseAt)return[];this.asked++;this.firstAt=time;this.start(view);}
    else if(this.phase==='reveal'){
      if(time+1e-9>=this.phaseAt+REVEAL_SECONDS||shoot&&time>=this.phaseAt+REVEAL_SKIP)this.next(time);
      return[];
    }
    else if(this.heard){
      if(time>=this.deadline)this.close(time);
      // A second shot corrects the first until its number keys are pressed.
      else if(shoot)this.shoot(view);
      else if(again&&this.replays<MAX_REPLAYS){this.replays++;this.start(view);}
    }
    return this.sound(time);
  }
  /** The mirror image of a sound depends on where the player looks when it begins, so each replay takes the view again. */
  private start({time,yaw,feet}:ListenView){
    if(!this.replays){this.facing=yaw;this.origin={...feet};}
    this.turned=yaw;this.soundAt=time;this.played=0;
    if(this.heard)this.deadline=time+LISTEN_ANSWER_SECONDS;else this.phase='listen';
  }
  private sound(time:number):ListenSound[]{
    const {sounds,material,weapon}=this.question,out:ListenSound[]=[];
    if(this.soundAt<0)return out;
    while(this.played<sounds.length&&time+1e-9>=this.soundAt+sounds[this.played].at){
      const s=sounds[this.played++];out.push({kind:s.kind,id:++this.soundId,source:s.source,time,position:this.place(s.right,s.ahead,s.up,s.kind),material,weapon});}
    if(this.played===sounds.length&&out.length){this.deadline=time+LISTEN_ANSWER_SECONDS;
      if(!this.heard){this.heard=true;this.phase='direction';}}
    return out;
  }
  /** Feet for steps and landings, hands for a reload or a shot. `origin` is where the player stands. */
  private place(right:number,ahead:number,up:number,kind:ListenSound['kind']):Vec3{
    const sin=Math.sin(this.facing),cos=Math.cos(this.facing),{x,y,z}=this.origin,height=kind==='step'||kind==='landing'?.05:1.3;
    return {x:x+cos*right-sin*ahead,y:y+up+height,z:z-sin*right-cos*ahead};
  }
  private shoot({time,yaw,pitch}:ListenView){
    this.shotAt=time;
    if(this.phase==='direction'){
      this.given.push({yaw,pitch,band:null,floor:null,facing:this.turned});this.deadline=time+LISTEN_ANSWER_SECONDS;
      if(asksDistance(this.question.stage))this.phase='distance';else this.close(time);
    }else Object.assign(this.given[this.given.length-1],{yaw,pitch,facing:this.turned});
  }
  /** Number keys: how far, then which floor. Returns whether the key was an answer. */
  answer(key:number,time:number):boolean{
    if(!Number.isInteger(key)||key<1||key>3||this.done||!this.heard)return false;
    const last=this.given[this.given.length-1],{stage,people}=this.question;
    if(this.phase==='distance'){last.band=key as ListenBand;if(asksFloor(stage)){this.phase='floor';return true;}}
    else if(this.phase==='floor')last.floor=key as ListenFloor;
    else return false;
    if(this.given.length<people.length){this.phase='direction';this.deadline=time+LISTEN_ANSWER_SECONDS;}else this.close(time);
    return true;
  }
  /** Books the question: complete, or whatever was answered when time ran out. */
  private close(time:number){
    const {stage,people}=this.question,first=people[0],pair=people[1],[a,b]=this.given;
    // The bearings are stored against the first facing; an answer is judged against the facing its sound had.
    const off=(p:PlannedQuestion['people'][number],g:Given)=>{
      const turn=(this.facing-g.facing)*DEG,bearing=wrapDegrees(p.bearing-turn),answer=wrapDegrees((g.facing-g.yaw)*DEG);
      return {...directionError(bearing,answer),answer:wrapDegrees(answer+turn)};
    };
    // Two people may be answered in either order; the pairing that fits best counts.
    const swap=!!pair&&!!a&&(b?off(first,b).plain+off(pair,a).plain<off(first,a).plain+off(pair,b).plain:off(pair,a).plain<off(first,a).plain);
    const given=swap?[b,a]:[a,b];
    const sources=people.map((p,i):ListenSource=>{
      const g=given[i],base={kind:p.kind,bearing:p.bearing,distance:p.distance,band:p.band,floor:p.floor};
      if(!g)return {...base,answer:null,error:null,mirrored:false};
      const {error,mirrored,answer}=off(p,g);
      return {...base,answer:{bearing:answer,band:g.band,floor:g.floor},error,mirrored};
    });
    const result:ListenResult={index:this.index,stage,replays:this.replays,seconds:this.given.length?this.shotAt-this.firstAt:null,sources,
      points:sources.reduce((sum,s)=>sum+this.points(s),0)/sources.length};
    this.record.results.push(result);this.answered++;this.phase='reveal';this.phaseAt=time;
  }
  /** Direction counts twice, distance and floor once each where they are asked. */
  private points(s:ListenSource){
    const {stage}=this.question,parts=[s.error===null?0:directionPoints(s.error)];parts.push(parts[0]);
    if(asksDistance(stage))parts.push(s.answer?.band===s.band?100:0);
    if(asksFloor(stage))parts.push(s.answer?.floor===s.floor?100:0);
    return parts.reduce((x,y)=>x+y,0)/parts.length;
  }
  private next(time:number){
    if(this.index+1>=this.plan.length){this.done=true;return;}
    this.index++;this.phase='wait';this.phaseAt=time+this.question.wait;this.soundAt=-1;this.played=0;this.heard=false;this.replays=0;this.given=[];
  }
  /** Where the people stood, only while the answer is being shown. */
  revealed():Vec3[]{
    if(this.phase!=='reveal')return[];
    return this.question.people.map((_,i)=>{const s=this.question.sounds.filter(sound=>sound.source===i).at(-1)!;
      return this.place(s.right,s.ahead,s.up,'landing');});
  }
  /** The player's own shots at this question. */
  aims(){return this.given.map(({yaw,pitch})=>({yaw,pitch}));}
  live(time:number):ListenLive{
    const {phase,question:{stage,people}}=this,answering=phase==='direction'||phase==='distance'||phase==='floor';
    return {index:this.index,goal:this.plan.length,stage,phase,person:Math.min(people.length,Math.max(1,this.given.length+(phase==='direction'?1:0))),people:people.length,
      left:answering?Math.max(0,this.deadline-time):0,replaysLeft:answering?MAX_REPLAYS-this.replays:0,
      ...(phase==='reveal'?{result:structuredClone(this.record.results.at(-1)!)}:{})};
  }
  snapshot():ListenRecord{return structuredClone(this.record);}
}

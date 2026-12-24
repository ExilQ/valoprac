/** Reads a match recording at any time, and works out what the rounds show. */
import type {RemoteSample} from '../link';
import {WIRE_WEAPONS} from '../protocol';
import type {ReplayProgress} from '../../engine/replay/types';
import type {Vec3,WeaponId} from '../../engine/types';
import {aimError} from '../../training/duel/duel';
import {AIRBORNE,ALIVE,matchDuration,PLAYING,RECORDING_HZ,RELOADING,UNITS,WEAPON_SHIFT,type MatchRecording,type MatchRound,type Track} from './format';

/** Farther than this between two samples is a new round or a pause, never a step: do not glide there (m). */
const JUMP=1.5;
const EYE_STANDING=1.64,EYE_CROUCHED=1.12;
export interface MatchPose extends RemoteSample {reloading:boolean;aim:number;zoom:number;health:number;}

export const eyeOf=(p:Pick<RemoteSample,'position'|'crouch'>):Vec3=>({x:p.position.x,y:p.position.y+EYE_STANDING+(EYE_CROUCHED-EYE_STANDING)*p.crouch,z:p.position.z});
export const viewOf=(p:Pick<RemoteSample,'yaw'|'pitch'>):Vec3=>({x:-Math.sin(p.yaw)*Math.cos(p.pitch),y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)});

export function poseAt(r:MatchRecording,who:'me'|'foe',time:number):MatchPose{
  const t:Track=r[who],own=who==='me'?r.me:null,at=Math.min(r.count-1,Math.max(0,time*RECORDING_HZ)),i=Math.min(r.count-2,Math.floor(at)),j=i+1;
  const place=(n:number)=>({x:t.x[n]/UNITS.position,y:t.y[n]/UNITS.position,z:t.z[n]/UNITS.position}),a=place(i),b=place(j);
  const step=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)<JUMP,k=step?at-i:at-i<1?0:1,near=k<.5?i:j,mix=(c:readonly number[])=>c[i]+(c[j]-c[i])*k;
  const state=t.state[near],turn=(t.yaw[j]-t.yaw[i])<<16>>16,speed=step?RECORDING_HZ:0;
  return {life:0,position:{x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k},velocity:{x:(b.x-a.x)*speed,y:(b.y-a.y)*speed,z:(b.z-a.z)*speed},
    yaw:(t.yaw[i]+turn*k)/UNITS.yaw,pitch:mix(t.pitch)/UNITS.pitch,crouch:mix(t.crouch)/UNITS.crouch,
    alive:!!(state&ALIVE),playing:!!(state&PLAYING),air:!!(state&AIRBORNE),reloading:!!(state&RELOADING),weapon:WIRE_WEAPONS[state>>WEAPON_SHIFT] as WeaponId,
    aim:own?mix(own.aim)/UNITS.aim:0,zoom:own?mix(own.zoom)/UNITS.zoom:1,health:own?own.health[near]:0};
}

/** The clock the shared replay transport drives: any time can be shown at once. */
export class MatchPlayer {
  time=0;readonly duration:number;readonly ticks:number;
  constructor(recording:MatchRecording){this.duration=matchDuration(recording);this.ticks=Math.floor(this.duration*120+1e-6);}
  get ended(){return this.time>=this.duration-1e-9;}
  private progress():ReplayProgress{return {tick:Math.round(this.time*120),time:this.time,ended:this.ended,commands:0};}
  advanceToTick(tick:number){this.time=tick>=this.ticks?this.duration:Math.max(0,tick/120);return this.progress();}
  async seek(seconds:number){this.time=Math.min(this.duration,Math.max(0,seconds));return this.progress();}
}

type Side='me'|'foe';
export interface RoundInsight extends MatchRound {
  index:number;
  /** Who had the other on its screen first ('both' within SAME_MOMENT), and when. */
  sawFirst:Side|'both'|null;sawAt:number|null;
  firstShot:Side|null;firstShotAt:number|null;
  /** Where I stood when the round ended, and how far away the other player was. */
  place:Vec3;distance:number;}
/** Half the picture's width and height (degrees) at the game's 103° field of view on a 16:9 screen. */
const HALF_WIDTH=51.5,HALF_HEIGHT=35.3;
/** Sightings closer than this are the same moment: arrival times are not more exact than that (s). */
export const SAME_MOMENT=.1;
const HEAD_ABOVE_EYE=.04;

function onScreen(viewer:MatchPose,other:MatchPose,visible:(a:Vec3,b:Vec3)=>boolean){
  if(!viewer.alive||!other.alive)return false;
  const eye=eyeOf(viewer),head=eyeOf(other);head.y+=HEAD_ABOVE_EYE;
  const e=aimError(eye,viewOf(viewer),head);
  return Math.abs(e.yaw)<=HALF_WIDTH&&Math.abs(e.pitch)<=HALF_HEIGHT&&visible(eye,head);
}
/** `visible`: whether nothing in the arena stands between two points. */
export function matchRounds(r:MatchRecording,visible:(a:Vec3,b:Vec3)=>boolean):RoundInsight[]{
  return r.rounds.map((round,n)=>{
    let mine:number|null=null,theirs:number|null=null;
    const last=Math.floor(round.end*RECORDING_HZ);
    for(let i=Math.ceil(round.start*RECORDING_HZ);i<=last&&(mine===null||theirs===null);i++){
      const time=i/RECORDING_HZ;
      if(mine!==null&&time-mine>SAME_MOMENT||theirs!==null&&time-theirs>SAME_MOMENT)break;
      const me=poseAt(r,'me',time),foe=poseAt(r,'foe',time);
      if(mine===null&&onScreen(me,foe,visible))mine=time;
      if(theirs===null&&onScreen(foe,me,visible))theirs=time;
    }
    // Saved times are rounded: the shot that ended the round may be a moment after it.
    const shot=r.shots.find(s=>s.time>=round.start&&s.time<=round.end+1/RECORDING_HZ);
    // One sample before the end: the last one may already be the next life.
    const end=Math.max(round.start,round.end-1/RECORDING_HZ),me=poseAt(r,'me',end),foe=poseAt(r,'foe',end);
    return {...round,index:n+1,sawFirst:mine===null?theirs===null?null:'foe':theirs===null?'me':Math.abs(mine-theirs)<=SAME_MOMENT?'both':mine<theirs?'me':'foe',
      sawAt:mine===null?theirs:theirs===null?mine:Math.min(mine,theirs),firstShot:shot?shot.mine?'me':'foe':null,firstShotAt:shot?.time??null,
      place:me.position,distance:Math.hypot(me.position.x-foe.position.x,me.position.z-foe.position.z)};
  });
}
/** Rounds in which I was first, and how many of them I won. */
export function firstWins(rounds:readonly RoundInsight[],key:'sawFirst'|'firstShot'){
  const first=rounds.filter(r=>r[key]==='me');return {first:first.length,won:first.filter(r=>r.won).length};
}

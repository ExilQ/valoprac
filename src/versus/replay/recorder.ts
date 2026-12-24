/**
 * Records a real-time 1:1 while it is played: a few numbers every fourth tick and every shot. Packing and
 * saving happen after the match. The other player is recorded as shown here, not as it was on its own screen.
 */
import type {Simulation} from '../../engine/simulation/Simulation';
import {WIRE_WEAPONS} from '../protocol';
import type {VersusOpponent} from '../opponent';
import {AIRBORNE,ALIVE,MAX_ROUNDS,MAX_SAMPLES,MAX_SHOTS,PLAYING,RECORDING_HZ,RELOADING,UNITS,WEAPON_SHIFT,matchDuration,type MatchRecording,type MatchShot,type Track} from './format';

const TICKS=120/RECORDING_HZ;
type Growing<T>={[K in keyof T]:number[]};
const track=():Growing<Track>=>({x:[],y:[],z:[],yaw:[],pitch:[],crouch:[],state:[]});
interface Pose {position:{x:number;y:number;z:number};yaw:number;pitch:number;crouch:number;}
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
const PLACE=500*UNITS.position,PITCH=2*UNITS.pitch;
function push(to:Growing<Track>,p:Pose,state:number){
  to.x.push(clamp(Math.round(p.position.x*UNITS.position),-PLACE,PLACE));to.y.push(clamp(Math.round(p.position.y*UNITS.position),-PLACE,PLACE));
  to.z.push(clamp(Math.round(p.position.z*UNITS.position),-PLACE,PLACE));
  // Sixteen bits are one full turn, so the wrap is exact.
  to.yaw.push(Math.round(p.yaw*UNITS.yaw)<<16>>16);to.pitch.push(clamp(Math.round(p.pitch*UNITS.pitch),-PITCH,PITCH));
  to.crouch.push(clamp(Math.round(p.crouch*UNITS.crouch),0,UNITS.crouch));to.state.push(state);
}

export class MatchRecorder {
  private readonly me={...track(),aim:[] as number[],zoom:[] as number[],health:[] as number[]};
  private readonly foe=track();private readonly shots:MatchShot[]=[];
  private start:number|null=null;private ticks=0;
  /** Where the other player was last shown; it stays there while nothing arrives. */
  private last:Pose={position:{x:0,y:0,z:0},yaw:0,pitch:0,crouch:0};private lastWeapon=0;
  constructor(private readonly sim:Simulation,private readonly opponent:VersusOpponent){}
  /** Call after every simulation tick. */
  sample(){
    const s=this.sim,o=this.opponent;
    // The wait for the other player is not part of the match.
    if(!o.started||this.ticks++%TICKS||this.me.x.length>=MAX_SAMPLES)return;
    this.start??=s.time;
    const m=s.movement,shown=o.shown,target=s.targets[0];
    push(this.me,{position:m.position,yaw:s.viewYaw,pitch:s.viewPitch,crouch:m.crouch},
      WIRE_WEAPONS.indexOf(s.weaponId)<<WEAPON_SHIFT|(o.alive?ALIVE:0)|(m.grounded?0:AIRBORNE)|PLAYING|(s.weapon.reloadingUntil===null?0:RELOADING));
    this.me.aim.push(clamp(Math.round((s.weaponId==='operator'?s.weapon.scopeAmount:s.adsAmount)*UNITS.aim),0,UNITS.aim));
    this.me.zoom.push(clamp(Math.round(s.scopeZoom*UNITS.zoom),UNITS.zoom/2,20*UNITS.zoom));this.me.health.push(clamp(Math.ceil(o.health),0,150));
    if(shown){this.last=shown;this.lastWeapon=WIRE_WEAPONS.indexOf(shown.weapon);}
    push(this.foe,this.last,this.lastWeapon<<WEAPON_SHIFT|(shown&&target.active?ALIVE:0)|(shown?.air?AIRBORNE:0)|(shown?.playing?PLAYING:0));
  }
  shot(shot:MatchShot){
    if(this.start===null||this.shots.length>=MAX_SHOTS)return;
    this.shots.push({...shot,time:Math.max(this.shots.at(-1)?.time??0,shot.time-this.start)});
  }
  /** The recording, or null when no round was finished: nothing worth watching. */
  finish(createdAt:number,wins:number,losses:number):MatchRecording|null{
    const start=this.start,count=this.me.x.length;if(start===null||count<2)return null;
    const end=matchDuration({count}),at=(time:number)=>clamp(time-start,0,end);
    const rounds=(this.sim.duel?.record.rounds??[]).slice(0,MAX_ROUNDS).filter(r=>r.end-start<=end+1/RECORDING_HZ).map(r=>({start:at(r.start),end:at(r.end),won:r.result==='win'}));
    if(!rounds.length)return null;
    return {createdAt,setup:{...this.opponent.setup},wins,losses,start,count,me:this.me,foe:this.foe,shots:this.shots.map(s=>s.time>end?{...s,time:end}:s),rounds};
  }
}

/**
 * Puts a recorded match on the ordinary training renderer. A Simulation that never takes a step holds the
 * recorded poses: the camera reads this player from it, target 0 is the other player as in a live match,
 * and target 1 is this player's own body while the camera is elsewhere.
 */
import {Vector3} from 'three';
import {Simulation} from '../../engine/simulation/Simulation';
import {visibleBetween} from '../../engine/tactical/levels';
import {DEFAULT_SETTINGS} from '../../config/settings';
import {type Settings,type ShotEvent,type Vec3} from '../../engine/types';
import {poseHeld,VersusOpponent} from '../opponent';
import type {MatchRecording,MatchShot} from './format';
import {poseAt,viewOf,type MatchPose} from './playback';

export type MatchCamera='first-person'|'opponent'|'top-down';
/** The renderer compares ages with times like -100, so the stage's clock starts well above zero. */
const CLOCK=1000;

export class MatchStage {
  readonly simulation:Simulation;me:MatchPose;foe:MatchPose;
  private readonly opponent:VersusOpponent;private last=-1;private nextShot=0;private lives=0;private readonly head=new Vector3();
  constructor(readonly recording:MatchRecording,settings:Settings){
    this.me=poseAt(recording,'me',0);this.foe=poseAt(recording,'foe',0);
    this.simulation=new Simulation('free',this.me.weapon,{...settings,practiceMap:recording.setup.map,drill:'none',analysisWall:false,movementTools:DEFAULT_SETTINGS.movementTools});
    // The body comes back exactly when the recording says it is alive again.
    this.opponent=new VersusOpponent({role:'host',setup:recording.setup,present:()=>true,
      sample:()=>({...this.foe,life:this.foe.alive&&!this.simulation.targets[0].active?++this.lives:this.lives})},this.simulation.level!);
    this.simulation.attachVersus(this.opponent);this.show(0,'first-person',true);
  }
  readonly visible=(a:Vec3,b:Vec3)=>visibleBetween(this.simulation.obstacles,a,b,this.simulation.rules);
  /** Shows the match at `time`; returns the shots fired since the last call, none after a jump in time. */
  show(time:number,camera:MatchCamera,jumped=false):MatchShot[]{
    const r=this.recording,s=this.simulation,m=s.movement,now=CLOCK+time;jumped||=time<this.last;
    const me=this.me=poseAt(r,'me',time);this.foe=poseAt(r,'foe',time);s.time=now;
    if(jumped)for(const t of s.targets.slice(0,2)){t.active=false;t.deadAt=-100;t.gaitClock=now;}
    m.position.set(me.position.x,me.position.y,me.position.z);m.previous.copy(m.position);m.velocity.set(me.velocity.x,me.velocity.y,me.velocity.z);
    m.speed=Math.hypot(me.velocity.x,me.velocity.z);m.grounded=!me.air;m.crouch=me.crouch;
    m.eyeHeight=m.previousEyeHeight=m.profile.standingEyeHeight+(m.profile.crouchingEyeHeight-m.profile.standingEyeHeight)*me.crouch;
    s.yaw=me.yaw;s.pitch=me.pitch;
    if(me.weapon!==s.weaponId||jumped){const drawn=me.weapon!==s.weaponId&&!jumped;s.weaponId=me.weapon;const w=s.weapon=s.weapons[me.weapon];
      w.equipUntil=drawn?now+w.profile.equipTime:0;w.lastShot=-100;}
    s.previousAdsAmount=s.adsAmount=me.aim;s.ads=me.aim>.5;
    if(me.weapon==='operator'){s.weapon.scopeAmount=me.aim;s.weapon.scopeZoom=me.zoom;s.weapon.scopeLevel=me.aim<.05?0:me.zoom>3?2:1;}
    this.opponent.stepTarget(s.targets,now);this.showSelf(me,camera!=='first-person',now);
    if(jumped)this.nextShot=r.shots.findIndex(x=>x.time>time);
    if(this.nextShot<0)this.nextShot=r.shots.length;
    const fired:MatchShot[]=[];
    while(this.nextShot<r.shots.length&&r.shots[this.nextShot].time<=time)fired.push(r.shots[this.nextShot++]);
    if(fired.some(x=>x.mine&&x.weapon===me.weapon))s.weapon.lastShot=now;
    this.last=time;return fired;
  }
  private showSelf(me:MatchPose,shown:boolean,now:number){
    const t=this.simulation.targets[1];if(!shown){t.active=false;t.deadAt=-100;this.opponent.self=null;return;}
    t.enabled=true;
    if(me.alive&&!t.active){t.scale=1;t.spawn(me.position.x,me.position.z,now,me.position.y);}
    if(!me.alive&&t.active)t.eliminate(now);
    t.position.copy(this.simulation.movement.position);t.previous.copy(t.position);t.velocity.copy(this.simulation.movement.velocity);t.crouch=me.crouch;t.airborne=me.air;
    this.opponent.self=poseHeld(t,me,now,this.opponent.self);
  }
  /** The other player's eyes and where it looks. */
  opponentView(){this.simulation.targets[0].headPosition(this.head);return {eye:{x:this.head.x,y:this.head.y,z:this.head.z},direction:viewOf(this.foe)};}
  /** What the renderer needs of a training shot to draw one of this player's. */
  ownShot(shot:MatchShot):ShotEvent{
    const o=shot.origin,p=shot.impact,length=Math.hypot(p.x-o.x,p.y-o.y,p.z-o.z)||1,zero={x:0,y:0,z:0};
    return {timestamp:this.simulation.time,weapon:shot.weapon as ShotEvent['weapon'],shotIndex:0,magazineShot:0,firstShot:true,position:this.simulation.movement.position,velocity:zero,
      direction:{x:(p.x-o.x)/length,y:(p.y-o.y)/length,z:(p.z-o.z)/length},aim:{yaw:this.me.yaw,pitch:this.me.pitch},recoil:{pitch:0,yaw:0},
      spread:{base:0,movement:0,bloom:0,air:0,total:0,x:0,y:0},hit:shot.zone==='body'?'torso':shot.zone==='miss'?'wall':shot.zone,impact:p,targetId:null,targetPosition:null,targetState:null,
      targetGeneration:null,playerCompensation:{pitch:0,yaw:0},accurate:true,releaseTime:null,thresholdDelta:null,brakingKind:null,initialSpeed:null,brakingDuration:null,
      decelerationDuration:null,movementDirection:{x:0,z:0},angularError:null};
  }
}

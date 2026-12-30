/**
 * 13.10 real-time 1:1: the other player inside this player's simulation.
 *
 * It takes the duel bot's place: target 0 of the duel arena follows the
 * other player's interpolated state instead of the defender AI. This side
 * keeps this player's own health; the other player's shots arrive as damage
 * (Simulation.versusHit) and the other player's deaths as messages
 * (Simulation.versusOpponentDied).
 *
 * The other player is outside the fixed-step input record, so a versus session
 * has no training replay. It keeps a recording of both players' positions and
 * shots instead (replay/recorder.ts).
 */
import type {Target} from '../engine/targets/Target';
import {usesWeaponHold} from '../engine/targets/characterProfile';
import {poseWeaponHold,releaseWeaponHold} from '../engine/targets/weaponHold';
import {ARSENAL_SPECS} from '../config/arsenal';
import type {TacticalLevel} from '../engine/tactical/levels';
import type {LegacyGunId,Vec3,WeaponId} from '../engine/types';
import type {EndReason,RemoteSample,VersusFeed} from './link';
import type {VersusReport} from './report';
import {DEFAULT_SETUP,type MatchSetup} from './rules';

export const VERSUS_HEALTH=150;
export interface VersusLive {waiting:boolean;opponentPaused:boolean;
  /** Quick match: the other player left for good (optional so older HUD snapshots still read). */
  opponentLeft?:boolean;
  /** This player lost the connection to the relay, so the match cannot go on. */
  connectionLost?:boolean;
  /** 13.70: this player's connection broke and it is coming back; or the other player's did. */
  reconnecting?:boolean;opponentAway?:boolean;
  /** Round trip to the other player (ms). */
  latency?:number|null;
  setup?:MatchSetup;}
/** The gun target 0 shows the other player holding: its weapon's silhouette class, hold (1 = aimed) and aim pitch. */
export interface VersusHeld {weapon:LegacyGunId;pose:number;pitch:number;}
/** Third-person silhouette for a weapon: sidearms as the pistol, snipers as the bolt rifle, the rest as the rifle; none for the knife. */
export function heldSilhouette(weapon:WeaponId):LegacyGunId|null{
  if(weapon==='knife')return null;
  if(weapon==='rifleA'||weapon==='rifleB'||weapon==='sheriff'||weapon==='operator')return weapon;
  const category=ARSENAL_SPECS[weapon].category;return category==='sidearm'?'sheriff':category==='sniper'?'operator':'rifleA';
}
/** Running lowers a held gun toward low ready (pose 1 is aimed, 0 low ready). */
const RUN_POSE=.75;

/** Turns body `t` to where a player looks and puts its gun in both hands; returns the gun it now holds. */
export function poseHeld(t:Target,s:Pick<RemoteSample,'yaw'|'pitch'|'velocity'|'weapon'>,time:number,was:VersusHeld|null):VersusHeld|null{
  // A player's view yaw looks along (-sin, -cos); a body faces atan2(x, z).
  t.lookYaw=Math.atan2(-Math.sin(s.yaw),-Math.cos(s.yaw));
  // 13.10: the other player holds its gun with both hands and aims it where it looks (it used to show
  // empty swinging arms), like a duel defender; the arm hit boxes follow the hold.
  const gun=heldSilhouette(s.weapon),speed=Math.hypot(s.velocity.x,s.velocity.z);
  const held=gun?{weapon:gun,pose:1-(1-RUN_POSE)*Math.min(1,speed/5.4),pitch:s.pitch}:null;
  t.updatePose(time,false);
  if(!usesWeaponHold(t.characterGeometry)){/* Older bodies have no two-handed hold. */}
  else if(held)poseWeaponHold(t,held.weapon,held.pose,held.pitch,0);
  else if(was)releaseWeaponHold(t);
  t.root.updateMatrixWorld(true);
  return held;
}

export class VersusOpponent {
  /** This player's health and life (a life ends at a death or a round reset). */
  health=VERSUS_HEALTH;life=0;
  /** The other player's life that target 0 shows (-1 before its first state). */
  remoteLife=-1;
  /** Sim time of the other player's last shot (duel recorder). */
  lastShotTime:number|null=null;
  /** Before the other player first arrives, this player waits at its spawn. */
  started=false;
  /** 13.10: the gun target 0 holds, or null (knife out, or nothing shown). */
  held:VersusHeld|null=null;
  /** The other player's state behind target 0 this tick, or null while nothing arrives. */
  shown:RemoteSample|null=null;
  /** Match replay only: target 1 stands in for this player when the camera is not in its eyes. */
  self:VersusHeld|null=null;
  readonly spawn:Vec3;readonly yaw:number;readonly setup:MatchSetup;
  /** Why the match stopped early, once it did. */
  endReason:EndReason|null=null;
  constructor(readonly feed:VersusFeed,level:TacticalLevel,private readonly clock:()=>number=()=>performance.now()){
    // The duel arenas are point-symmetric: the guest starts at the bot's post, turned around.
    const post=level.angles[0]?.position??level.spawn,entry=level.entryYaw??0;
    this.spawn=feed.role==='host'?{...level.spawn}:{...post};
    this.setup=feed.setup??DEFAULT_SETUP;
    this.yaw=feed.role==='host'?entry:entry+Math.PI;
  }
  get role(){return this.feed.role;}
  ready(){return this.feed.present(this.clock());}
  get alive(){return this.health>0;}
  /** A new round: full health, next life. */
  respawn(){this.life++;this.health=VERSUS_HEALTH;}
  /** Applies damage from the other player's shot aimed at life `life`; true when it counted. */
  damage(amount:number,life:number){
    if(life!==this.life||!this.alive||!(amount>0))return false;
    this.health=Math.max(0,this.health-amount);return true;
  }
  /** Moves target 0 to where the other player is shown; the others stay off. */
  stepTarget(targets:readonly Target[],time:number){
    for(let i=1;i<targets.length;i++){targets[i].enabled=false;targets[i].active=false;}
    const t=targets[0];if(!t)return;
    t.previous.copy(t.position);t.enabled=true;
    const now=this.clock(),s=this.shown=this.ready()?this.feed.sample(now):null;
    if(!s){t.active=false;return;}
    if(s.life!==this.remoteLife){this.remoteLife=s.life;if(s.alive){t.scale=1;t.spawn(s.position.x,s.position.z,time,s.position.y);}}
    if(!s.alive&&t.active)t.eliminate(time);
    t.position.set(s.position.x,s.position.y,s.position.z);t.velocity.set(s.velocity.x,s.velocity.y,s.velocity.z);t.crouch=s.crouch;t.airborne=s.air;
    this.held=poseHeld(t,s,time,this.held);
  }
  live():VersusLive{const now=this.clock(),s=this.feed.sample(now);
    return {waiting:!this.ready(),opponentPaused:!!s&&!s.playing,...(this.feed.gone?.()?{opponentLeft:true}:{}),...(this.feed.lost?.()?{connectionLost:true}:{}),
      ...(this.feed.rejoining?.()?{reconnecting:true}:{}),...(this.feed.away?.()?{opponentAway:true}:{}),
      ...(this.feed.latency?{latency:this.feed.latency(now)}:{}),...(this.feed.setup?{setup:this.setup}:{})};}
  report(wins:number,losses:number):VersusReport{
    const firstTo=this.setup.first,outcome=wins>=firstTo?'win':losses>=firstTo?'loss':'void';
    return {role:this.role,wins,losses,firstTo,complete:outcome!=='void',outcome,...(outcome==='void'?{reason:this.endReason??'quit'}:{}),setup:{...this.setup}};
  }
}

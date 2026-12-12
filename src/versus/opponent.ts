/**
 * 13.10 real-time 1:1: the other player inside this player's simulation.
 *
 * It takes the duel bot's place: target 0 of the duel arena follows the
 * other player's interpolated state instead of the defender AI. This side
 * keeps this player's own health; the other player's shots arrive as damage
 * (Simulation.versusHit) and the other player's deaths as messages
 * (Simulation.versusOpponentDied).
 *
 * Nothing here is replayable: the other player is outside the fixed-step
 * input record, so a versus session keeps no replay.
 */
import type {Target} from '../engine/targets/Target';
import type {TacticalLevel} from '../engine/tactical/levels';
import type {Vec3} from '../engine/types';
import type {VersusFeed} from './link';
import {VERSUS_FIRST_TO,type Role} from './protocol';

export const VERSUS_HEALTH=150;
export interface VersusReport {role:Role;wins:number;losses:number;firstTo:number;complete:boolean;}
export interface VersusLive {waiting:boolean;opponentPaused:boolean;}

export class VersusOpponent {
  /** This player's health and life (a life ends at a death or a round reset). */
  health=VERSUS_HEALTH;life=0;
  /** The other player's life that target 0 shows (-1 before its first state). */
  remoteLife=-1;
  /** Sim time of the other player's last shot (duel recorder). */
  lastShotTime:number|null=null;
  /** Before the other player first arrives, this player waits at its spawn. */
  started=false;
  readonly spawn:Vec3;readonly yaw:number;readonly firstTo=VERSUS_FIRST_TO;
  constructor(readonly feed:VersusFeed,level:TacticalLevel,private readonly clock:()=>number=()=>performance.now()){
    // The duel arenas are point-symmetric: the guest starts at the bot's post, turned around.
    const post=level.angles[0]?.position??level.spawn,entry=level.entryYaw??0;
    this.spawn=feed.role==='host'?{...level.spawn}:{...post};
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
    const now=this.clock(),s=this.ready()?this.feed.sample(now):null;
    if(!s){t.active=false;return;}
    if(s.life!==this.remoteLife){this.remoteLife=s.life;if(s.alive){t.scale=1;t.spawn(s.position.x,s.position.z,time,s.position.y);}}
    if(!s.alive&&t.active)t.eliminate(time);
    t.position.set(s.position.x,s.position.y,s.position.z);t.velocity.set(s.velocity.x,s.velocity.y,s.velocity.z);t.crouch=s.crouch;
    // A player's view yaw looks along (-sin, -cos); a body faces atan2(x, z).
    t.lookYaw=Math.atan2(-Math.sin(s.yaw),-Math.cos(s.yaw));
    t.updatePose(time);
  }
  live():VersusLive{const now=this.clock(),s=this.feed.sample(now);return {waiting:!this.ready(),opponentPaused:!!s&&!s.playing};}
  report(wins:number,losses:number):VersusReport{return {role:this.role,wins,losses,firstTo:this.firstTo,complete:wins>=this.firstTo||losses>=this.firstTo};}
}

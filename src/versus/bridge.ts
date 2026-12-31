/**
 * 13.10 real-time 1:1: connects a training runtime to a match. It puts the
 * other player into the simulation, sends this player's state, shots and
 * deaths, and turns the other player's shots into tracers, sounds and damage.
 */
import {splitVitals} from '../engine/combat/vitals';
import {incomingCue} from '../engine/audio/incoming';
import type {DamageFeed} from '../engine/combat/vitals';
import type {TrainingAudio} from '../engine/audio/Audio';
import type {RangeRenderer} from '../engine/rendering/RangeRenderer';
import type {Simulation} from '../engine/simulation/Simulation';
import type {MeleeEvent,ShotEvent,Vec3} from '../engine/types';
import type {VersusLink} from './link';
import {tagSlow} from '../config/combat';
import {ALL_WEAPONS} from '../config/weapons';
import {VERSUS_HEALTH,VersusOpponent} from './opponent';
import {MatchRecorder} from './replay/recorder';
import {ShotGuard} from './shotGuard';
import {GodModeWatch,lineOfFire} from './hitCheck';
import type {EndReason} from './link';
import {countsHit} from './rules';
import {MAX_SHOT_DAMAGE,wireVec,wireZone,type ShotMessage,type StateMessage} from './protocol';

export interface VersusView {audio:TrainingAudio;renderer:RangeRenderer;damage:DamageFeed;publish:()=>void;
  /** Ends the session and shows its result. */
  finish:()=>void;}
export interface VersusBridge {shot(s:ShotEvent):void;melee(e:MeleeEvent):void;unbind():void;
  /** The match as both players were shown here, for watching it again. */
  readonly recorder:MatchRecorder;}
const round=(v:number)=>Math.round(v*1e4)/1e4;
const vec=(v:readonly number[]):Vec3=>({x:v[0],y:v[1],z:v[2]});

export function bindVersus(sim:Simulation,link:VersusLink,view:VersusView):VersusBridge{
  const opponent=new VersusOpponent(link,sim.level!),setup=opponent.setup,guard=new ShotGuard(undefined,setup);
  sim.attachVersus(opponent);
  const recorder=new MatchRecorder(sim,opponent);
  /** 13.74: the other player has to die once this player's hits pass twice its health. */
  const watch=new GodModeWatch(VERSUS_HEALTH);
  /** combat-v18: how much the other player's hit slows this one; the knife does not. */
  const slowOf=(weapon:ShotMessage['w'],from:Vec3)=>{const p=sim.movement.position;
    return weapon==='knife'?0:tagSlow(!!ALL_WEAPONS[weapon].pellets,Math.hypot(from.x-p.x,from.y-p.y,from.z-p.z));};
  const eye=()=>{const m=sim.movement;return {x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z};};
  sim.onVersusDeath=life=>{link.send({t:'k',l:life});view.publish();};
  link.provider=():StateMessage=>{const m=sim.movement,yaw=sim.viewYaw;
    return {t:'s',l:opponent.life,p:wireVec(m.position),v:wireVec(m.velocity),y:round(Math.atan2(Math.sin(yaw),Math.cos(yaw))),x:round(sim.viewPitch),
      c:round(Math.max(0,Math.min(1,m.crouch))),a:opponent.alive?1:0,g:sim.running?1:0,w:sim.weaponId,f:m.grounded?0:1};};
  // Everything the other player sent before is already counted, so a last round that was decided still decides the match.
  const over=(reason:EndReason)=>{opponent.endReason=reason;view.finish();};
  link.handlers={
    over,
    shot:m=>{
      const time=sim.time,origin=vec(m.o),impact=vec(m.i),before=opponent.health;sim.versusShot();
      if(m.w!=='knife'){view.audio.enemyShot(m.w,origin,time,'versus');view.renderer.addDefenderShot({origin,impact});}
      // The guard sees every shot (misses spend fire time too) before any damage counts.
      // 13.50: and a hit counts only while the shooter's own states say it plays, lives and holds that weapon:
      // a page that told this one it was paused (which freezes this player) could otherwise shoot a still target.
      const fair=(link.active?.()??true)&&(link.wields?.(m.w)??true)
        // 13.74: and only from where the shooter's states put it, not just after a teleport, and through walls a round can pass.
        &&(m.h==='miss'||(link.shotFrom?.(m.o)??true)&&!(link.teleported?.()??false)&&lineOfFire(m,sim.obstacles,sim.rules));
      const admitted=guard.admit(m,wireVec(eye()))&&fair,counted=m.h!=='miss'&&admitted&&sim.versusHit(m.d,m.l,slowOf(m.w,origin));
      recorder.shot({time,mine:false,origin,impact,weapon:m.w,zone:counted?m.h:'miss',damage:counted?m.d:0});
      if(counted){const hit=view.damage.push(time,before-opponent.health,m.h==='head',origin,opponent.health);
        view.audio.hurt(m.h==='head',time,splitVitals(hit.before).shield>0);if(hit.shieldBroken)view.audio.shieldBreak(time);}
      else{const cue=incomingCue(origin,impact,eye(),'miss');if(cue?.kind==='whiz')view.audio.nearMiss(cue.point,time);}
      view.publish();},
    died:m=>{if(sim.versusOpponentDied(m.l))view.publish();},
  };
  // The match may have stopped while this training was still loading.
  const late=setTimeout(()=>{if(link.ended)over(link.ended);},0);
  // 13.74: a player who stays alive far past its health ends the match void here (and so, by this page's end of match, there).
  const watching=setInterval(()=>{const s=opponent.shown;
    if(s&&!opponent.endReason&&watch.broken(s.life,s.alive))over('dispute');},250);
  /** Tells the other player of this player's shot and records it. */
  const send=(m:ShotMessage)=>{link.send(m);recorder.shot({time:sim.time,mine:true,origin:vec(m.o),impact:vec(m.i),weapon:m.w,zone:m.h,damage:m.d});};
  return {
    recorder,
    shot(s){const hit=s.targetId===0&&(s.damage??0)>0&&countsHit(setup,s.weapon,wireZone(s.hit));
      if(hit)watch.hit(opponent.remoteLife,Math.min(MAX_SHOT_DAMAGE,s.damage!));
      send({t:'f',o:wireVec(eye()),i:wireVec(s.impact),w:s.weapon,h:hit?wireZone(s.hit):'miss',d:hit?Math.min(MAX_SHOT_DAMAGE,Math.round(s.damage!*100)/100):0,l:opponent.remoteLife});},
    melee(e){if(e.targetId!==0||!(e.damage>0)||!countsHit(setup,'knife',wireZone(e.hit)))return;const o=eye();watch.hit(opponent.remoteLife,Math.min(MAX_SHOT_DAMAGE,e.damage));
      send({t:'f',o:wireVec(o),i:wireVec(e.impact??o),w:'knife',h:wireZone(e.hit),d:Math.min(MAX_SHOT_DAMAGE,e.damage),l:opponent.remoteLife});},
    unbind(){clearTimeout(late);clearInterval(watching);link.provider=null;link.handlers={};sim.onVersusDeath=undefined;},
  };
}

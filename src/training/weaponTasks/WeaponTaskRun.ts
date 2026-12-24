import {SeededRandom} from '../../engine/simulation/random';
import type {GunId,ShotEvent,WeaponId} from '../../engine/types';
import {isSidearm} from '../../config/weapons';
import type {Target} from '../../engine/targets/Target';
import {MOVING_SPEED,type DuelRecorder} from '../duel/duel';
import {taskConditionsKept,TASK_ROUNDS,TASK_SECONDS,WEAPON_TASK_VERSION,weaponTask,type BotSkill,type WeaponTaskId,type WeaponTaskOptions} from './conditions';
import type {Settings} from '../../engine/types';

/** Sniper: targets stand this far away and for this long; the swap after the kill must come this soon. */
export const SNIPER={near:20,far:30,shown:2.2,swap:1,minimumWait:.5,maximumWait:1.1} as const;
/** Rifle: distance of a group, its size, and the pause before the next one. */
export const RIFLE={near:12,far:22,group:3,wait:.6,minimumDegrees:7} as const;
/** Half the width targets are spread over, and the ground the player has to stay on so distances mean the same for everyone. */
const SPREAD=8,START_Z=5,START_ROOM=2.5;
const EPS=1e-9;

/** What the player still has to do before the next target comes. */
export type TaskHint='return'|'rearm'|'unscope';
export interface SniperResult {targets:number;
 /** Killed through the scope and swapped away in time. */clean:number;scopedKills:number;shots:number;hits:number;
 /** Means in seconds: scope on to shot, target shown to weapon swapped away. */scopeToShot:number|null;exposure:number|null}
export interface RifleResult {kills:number;shots:number;
 /** Bullets that struck no target. */wasted:number;/** Mean seconds from a kill to the first hit on another target. */transfer:number|null;transfers:number}
export interface RoundsResult {rounds:number;wins:number;/** Mean distance (m) at which rounds were decided. */distance:number|null;
 /** Rounds in which the player fired, and those whose first shot hit. */openings:number;openingHits:number;
 hitsTaken:number;/** Shots fired while moving, and those that hit. */movingShots:number;movingHits:number;/** Median seconds from first sight to kill. */timeToKill:number|null}
export interface WeaponTaskReport {
 version:number;task:WeaponTaskId;weapon:GunId;/** Null where no bot fights back. */skill:BotSkill|null;
 /** Played to the end. */completed:boolean;/** A setting that makes it easier or harder was changed on the way. */changed:boolean;
 score:number;sniper?:SniperResult;rifle?:RifleResult;rounds?:RoundsResult}
export interface WeaponTaskLive {task:WeaponTaskId;score:number;hint:TaskHint|null;round:number;rounds:number}

/** The part of the simulation a task reads. */
export interface TaskWorld {
 time:number;targets:Target[];weaponId:WeaponId;ads:boolean;settings:Settings;
 weapon:{equipUntil:number;reloadingUntil:number|null};
 movement:{position:{x:number;y:number;z:number}};
 defenders:{health:number}|null;duel:DuelRecorder|null;
 clearSpot(x:number,z:number):boolean}

const mean=(v:readonly number[])=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null;
const median=(v:readonly number[])=>{if(!v.length)return null;const s=[...v].sort((a,b)=>a-b);return (s[(s.length-1)>>1]+s[s.length>>1])/2;};
const struck=(s:ShotEvent)=>s.targetId!==null&&s.hit!=='miss'&&s.hit!=='wall';
const bearing=(x:number,z:number)=>Math.atan2(x,START_Z-z)*180/Math.PI;

/** Runs one weapon task beside the simulation: places its targets, follows the rounds and measures. It never moves the player. */
export class WeaponTaskRun {
 readonly range:boolean;
 private rng:SeededRandom;private changed=false;private score=0;private hint:TaskHint|null=null;
 private nextAt:number|null=null;private shownAt:number|null=null;private killedAt:number|null=null;
 private targets=0;private scopedKills=0;private shots=0;private hits=0;private scopeTimes:number[]=[];private exposures:number[]=[];private lastShotScoped=false;private scopedSince:number|null=null;
 private transfers:number[]=[];
 private openings=0;private openingHits=0;private openedRound=-1;private hitsTaken=0;private health:number|null=null;private movingShots=0;private movingHits=0;private distances:number[]=[];

 constructor(readonly options:WeaponTaskOptions,seed:number){this.rng=new SeededRandom(seed^0x7A5C);this.range=weaponTask(options.task).kind==='range';}
 private get task(){return this.options.task;}
 /** The task's gun; after a sniper shot also whatever the player swaps to. */
 allows(id:WeaponId){return id===this.options.weapon||this.task==='sniper'&&(id==='knife'||isSidearm(id));}
 configured(settings:Settings){if(!taskConditionsKept(this.task,settings))this.changed=true;}
 done(w:TaskWorld){return this.range?w.time+EPS>=TASK_SECONDS:(w.duel?.record.rounds.length??0)>=TASK_ROUNDS;}

 initialize(w:TaskWorld){this.configured(w.settings);if(this.range)this.hide(w);}
 private hide(w:TaskWorld){for(const t of w.targets){t.enabled=false;t.active=false;t.velocity.set(0,0,0);}}
 private place(t:Target,x:number,z:number,time:number){t.enabled=true;t.scale=1;t.behavior='stationary';t.speedMultiplier=0;t.spawn(x,z,time);t.updatePose(time);}
 /** A spot in the band with a clear line to it, away from the bearings already taken. */
 private spot(w:TaskWorld,near:number,far:number,taken:readonly number[]):[number,number]{
  let x=0,z=0;
  for(let tries=0;tries<40;tries++){x=this.rng.range(-SPREAD,SPREAD);z=START_Z-this.rng.range(near,far);
   if(w.clearSpot(x,z)&&taken.every(b=>Math.abs(b-bearing(x,z))>=RIFLE.minimumDegrees))break;}
  return [x,z];
 }

 shot(w:TaskWorld,s:ShotEvent){
  const hit=struck(s);
  if(this.range){
   this.shots++;if(hit)this.hits++;
   if(this.task==='sniper'){
    this.lastShotScoped=!!s.ads;
    // Only the first shot after scoping in tells how long the aim took.
    if(s.ads&&this.scopedSince!==null){this.scopeTimes.push(w.time-this.scopedSince);this.scopedSince=null;}
   }else if(hit&&this.killedAt!==null){this.transfers.push(w.time-this.killedAt);this.killedAt=null;}
   return;
  }
  if(!w.duel||w.duel.between)return;
  const round=w.duel.record.rounds.length;
  if(this.openedRound!==round){this.openedRound=round;this.openings++;if(hit)this.openingHits++;}
  if(Math.hypot(s.velocity.x,s.velocity.z)>MOVING_SPEED){this.movingShots++;if(hit)this.movingHits++;}
 }
 killed(w:TaskWorld,t:Target){
  if(!this.range)return;
  // It stays down: the task brings the next one itself.
  t.enabled=false;
  if(this.task==='sniper'){this.killedAt=w.time;if(this.lastShotScoped)this.scopedKills++;return;}
  this.score++;
  this.killedAt=w.targets.some(other=>other.enabled&&other.active)?w.time:null;
  if(this.killedAt===null)this.nextAt=w.time+RIFLE.wait;
 }

 afterStep(w:TaskWorld,scopedNow:boolean){
  if(this.task==='sniper')this.stepSniper(w,scopedNow);
  else if(this.task==='rifle')this.stepRifle(w);
  else this.stepRounds(w);
 }
 private away(w:TaskWorld){const p=w.movement.position;return p.z<START_Z-START_ROOM||Math.abs(p.x)>START_ROOM*2;}
 private stepSniper(w:TaskWorld,scopedNow:boolean){
  if(!w.ads)this.scopedSince=null;else if(scopedNow)this.scopedSince=w.time;
  if(this.shownAt!==null){
   const since=w.time-this.shownAt,swapped=w.weaponId!==this.options.weapon,late=this.killedAt!==null&&w.time-this.killedAt>SNIPER.swap+EPS;
   if(!swapped&&!late&&(this.killedAt!==null||since<SNIPER.shown))return;
   if(swapped&&this.killedAt!==null&&!late&&this.lastShotScoped)this.score++;
   this.exposures.push(since);this.shownAt=null;this.killedAt=null;this.hide(w);
  }
  const gun=w.weaponId===this.options.weapon&&w.time+EPS>=w.weapon.equipUntil&&w.weapon.reloadingUntil===null;
  this.hint=this.away(w)?'return':!gun?'rearm':w.ads?'unscope':null;
  if(this.hint){this.nextAt=null;return;}
  if(this.nextAt===null){this.nextAt=w.time+this.rng.range(SNIPER.minimumWait,SNIPER.maximumWait);return;}
  if(w.time+EPS<this.nextAt)return;
  const [x,z]=this.spot(w,SNIPER.near,SNIPER.far,[]);
  this.place(w.targets[0],x,z,w.time);this.targets++;this.shownAt=w.time;this.nextAt=null;
 }
 private stepRifle(w:TaskWorld){
  if(w.targets.some(t=>t.enabled&&t.active))return;
  this.hint=this.away(w)?'return':null;
  if(this.hint)return;
  if(this.nextAt===null){this.nextAt=w.time+RIFLE.wait;return;}
  if(w.time+EPS<this.nextAt)return;
  const taken:number[]=[];
  for(let i=0;i<RIFLE.group;i++){const [x,z]=this.spot(w,RIFLE.near,RIFLE.far,taken);taken.push(bearing(x,z));this.place(w.targets[i],x,z,w.time);}
  this.targets+=RIFLE.group;this.nextAt=null;
 }
 private stepRounds(w:TaskWorld){
  const health=w.defenders?.health??0,rounds=w.duel?.record.rounds??[];
  if(this.health!==null&&health<this.health)this.hitsTaken++;
  this.health=health;
  if(rounds.length>this.distances.length){const p=w.movement.position,b=w.targets[0].position;this.distances.push(Math.hypot(p.x-b.x,p.z-b.z));}
  this.score=rounds.filter(r=>r.result==='win').length;
 }

 live(w:TaskWorld):WeaponTaskLive{return {task:this.task,score:this.score,hint:this.hint,round:Math.min(TASK_ROUNDS,(w.duel?.record.rounds.length??0)+1),rounds:this.range?0:TASK_ROUNDS};}
 report(w:TaskWorld):WeaponTaskReport{
  const {task,shots,hits,targets,scopedKills}=this,record=w.duel?.record;
  return {version:WEAPON_TASK_VERSION,task,weapon:this.options.weapon,skill:this.range?null:w.settings.defenderSkill,completed:this.done(w),changed:this.changed,score:this.score,
   ...(task==='sniper'?{sniper:{targets,clean:this.score,scopedKills,shots,hits,scopeToShot:mean(this.scopeTimes),exposure:mean(this.exposures)}}:{}),
   ...(task==='rifle'?{rifle:{kills:this.score,shots,wasted:shots-hits,transfer:mean(this.transfers),transfers:this.transfers.length}}:{}),
   ...(record?{rounds:{rounds:record.rounds.length,wins:this.score,distance:mean(this.distances),openings:this.openings,openingHits:this.openingHits,hitsTaken:this.hitsTaken,
    movingShots:this.movingShots,movingHits:this.movingHits,timeToKill:median(record.rounds.flatMap(r=>r.timeToKill===null?[]:[r.timeToKill]))}}:{})};
 }
 /** Everything that decides how the task goes on, for the replay checksum. */
 integrityState(){
  const {changed,score,hint,nextAt,shownAt,killedAt,targets,scopedKills,shots,hits,scopeTimes,exposures,lastShotScoped,scopedSince,transfers,openings,openingHits,openedRound,hitsTaken,health,
   movingShots,movingHits,distances}=this;
  return {changed,score,hint,nextAt,shownAt,killedAt,targets,scopedKills,shots,hits,scopeTimes:[...scopeTimes],exposures:[...exposures],lastShotScoped,scopedSince,transfers:[...transfers],
   openings,openingHits,
   openedRound,hitsTaken,health,movingShots,movingHits,distances:[...distances]};
 }
}

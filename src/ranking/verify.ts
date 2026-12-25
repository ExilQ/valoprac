// 13.48: plays a submitted replay again from its first input and says whether the score is real. Runs on the
// verification server; free of the browser and of the network.
import {replayCompatibility,replayOutcome} from '../engine/replay/integrity';
import {decodeReplay} from '../engine/replay/codec';
import {ReplayPlayer} from '../engine/replay/playback';
import type {ReplayRecording} from '../engine/replay/types';
import {FIELD_CHARACTER_GEOMETRY} from '../engine/targets/characterProfile';
import {CURRENT_MAP_GEOMETRY} from '../engine/tactical/courseArchitecture';
import {CURRENT_MATH_MODE} from '../engine/math/deterministic';
import {canPlay,CHALLENGE_ROOM,CHALLENGE_SECONDS,challengeSettings,challengeTask,keepsConditions,sameValue,type ChallengeDay} from './challenge';
import {SignalWatch,type Signal} from './signals';

/** Why a run does not count: an unreadable file, another version of the game, other conditions, not played to the end, or a result that does not come out again. */
export type Refusal='file'|'version'|'conditions'|'unfinished'|'mismatch';
export interface VerifiedRun {score:number;shots:number;hits:number;/** Share of shots that hit, 0 to 1. */accuracy:number;signals:Signal[];
 /** The same for two files with the same play, whatever else differs. */
 play:string}
export type Verdict={ok:true;run:VerifiedRun}|{ok:false;reason:Refusal};
const no=(reason:Refusal):Verdict=>({ok:false,reason});

function sameVersion(r:ReplayRecording,day:ChallengeDay){
 const expected=replayCompatibility(day.rules,FIELD_CHARACTER_GEOMETRY,'range',CURRENT_MATH_MODE,CURRENT_MAP_GEOMETRY) as Record<string,unknown>,header=r.header as unknown as Record<string,unknown>;
 const optional=['simulationRules','materialPhysicsVersion','inputVersion','weaponVersion','characterGeometryVersion','mathVersion','mapGeometryVersion'];
 return [...Object.keys(expected),...optional].every(key=>header[key]===expected[key]);
}
/** The conditions at the start, and no command on the way that changes them. */
function sameConditions(r:ReplayRecording,day:ChallengeDay,seed:number){
 const task=challengeTask(day.task)!,fixed=challengeSettings(task,seed),{initial}=r.header;
 if(initial.mode!=='free'||initial.weapon!==task.weapon||!initial.attached||r.header.map!=='range'||r.header.seed!==seed)return false;
 if(!sameValue(initial.options,task.options)||!keepsConditions(initial.settings,fixed)||Object.keys(fixed).some(key=>!Object.hasOwn(initial.settings,key)))return false;
 return r.commands.every((c,i)=>{switch(c[0]){
  case 0:case 1:case 2:case 3:case 4:case 10:return true;
  case 5:return keepsConditions(c[1],fixed);
  case 6:return c[1]===task.weapon;
  // How the run ended is recorded once, as the last command.
  case 11:return i===r.commands.length-1;
  default:return false;}});
}
/** Which frame each shot was judged against, by age in steps. */
class FrameAges {
 private frames:{stamp:number;tick:number}[]=[];private click:number|null=null;private cursor=0;
 constructor(private readonly recording:ReplayRecording){}
 /** Reads the commands up to and including step `tick`; the age of the picture a shot in that step used. */
 upTo(tick:number):number|null{
  const {commands}=this.recording;let age:number|null=null;
  for(;this.cursor<commands.length;this.cursor++){
   const c=commands[this.cursor];
   if(c[0]===2){this.frames.push({stamp:c[2],tick:c[4]});if(this.frames.length>32)this.frames.shift();}
   else if(c[0]===3)this.click=c[1];
   else if(c[0]===4)this.click=null;
   else if(c[0]===0){
    const at=this.click,shown=at===null?this.frames.at(-1):this.frames.filter(f=>f.stamp<=at).at(-1);
    age=shown?tick-shown.tick:null;this.cursor++;break;}
  }
  return age;
 }
}
/** FNV-1a over the inputs and the view, twice with different seeds: tells copies apart, not forgeries. */
function playOf(r:ReplayRecording){
 let a=2166136261,b=40389;
 const text=JSON.stringify(r.commands.filter(c=>c[0]===0||c[0]===1).map(c=>c[0]===0?c[1].filter((_,i)=>i!==4):c.slice(1)));
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519);}
 return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
}

export function verifyRecording(r:ReplayRecording,day:ChallengeDay,seed:number):Verdict{
 if(!canPlay(day)||!sameVersion(r,day))return no('version');
 if(!sameConditions(r,day,seed))return no('conditions');
 if(Math.abs(r.duration-CHALLENGE_SECONDS)>.05)return no('unfinished');
 let player:ReplayPlayer;
 try{player=new ReplayPlayer(r);}catch{return no('version');}
 const watch=new SignalWatch(player.simulation),ages=new FrameAges(r),spot=player.simulation.movement.position.clone();
 try{for(let tick=1;tick<=r.ticks;tick++){
  player.advanceToTick(tick);watch.step(ages.upTo(tick));
  const p=player.simulation.movement.position;if(Math.hypot(p.x-spot.x,p.z-spot.z)>CHALLENGE_ROOM)return no('conditions');}}catch{return no('mismatch');}
 const sim=player.simulation,again=replayOutcome(sim),claimed=r.final;
 if(!player.ended||(['checksum','score','shots','hits','deaths','tick'] as const).some(key=>again[key]!==claimed[key]))return no('mismatch');
 // Read from the task itself: the recording's own "completed" flag is only a claim.
 if(!(sim.exercise?sim.exercise.completed:sim.weaponTask?.done(sim)))return no('unfinished');
 return {ok:true,run:{score:again.score,shots:again.shots,hits:again.hits,accuracy:again.shots?again.hits/again.shots:0,signals:watch.found(),play:playOf(r)}};
}
export async function verifyFile(bytes:Uint8Array,day:ChallengeDay,seed:number):Promise<Verdict>{
 let recording:ReplayRecording;
 try{recording=await decodeReplay(bytes);}catch{return no('file');}
 return verifyRecording(recording,day,seed);
}

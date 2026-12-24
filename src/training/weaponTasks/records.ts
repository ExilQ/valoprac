// Records of the weapon tasks, one line per task, gun and bot skill, so guns never mix. Pure; useWeaponTasks.ts keeps the state.
import type {GunId,SessionData} from '../../engine/types';
import {fitsTask,isGun,isWeaponTaskId,WEAPON_TASK_VERSION,WEAPON_TASKS,type BotSkill,type WeaponTaskId} from './conditions';
import type {WeaponTaskReport} from './WeaponTaskRun';

export const WEAPON_TASKS_STORAGE_KEY='valoprac-weapon-tasks-v1';
/** One finished run. `tie` separates equal scores (lower is better): seconds, or hits taken in the close task. */
export interface TaskRun {session:string;at:number;score:number;tie:number|null}
export interface TaskRecord {version:number;task:WeaponTaskId;weapon:GunId;skill:BotSkill|null;best:TaskRun;/** The latest runs, oldest first. */recent:TaskRun[]}
const RECENT=14,MAX_RECORDS=200;
const SKILLS:readonly BotSkill[]=['beginner','normal','advanced','expert'];
type Key=Pick<TaskRecord,'version'|'task'|'weapon'|'skill'>;
export const recordKey=(r:Key)=>[r.version,r.task,r.weapon,r.skill??'-'].join(':');
export const findRecord=(records:readonly TaskRecord[],key:Key)=>records.find(r=>recordKey(r)===recordKey(key));

/** Whether a run is entered in the records. */
export const runCounts=(r:WeaponTaskReport):'yes'|'short'|'changed'=>r.changed?'changed':r.completed?'yes':'short';
export const tieOf=(r:WeaponTaskReport):number|null=>r.sniper?r.sniper.exposure:r.rifle?r.rifle.transfer:r.task==='close'?r.rounds?.hitsTaken??null:r.rounds?.timeToKill??null;
export const beats=(a:Pick<TaskRun,'score'|'tie'>,b:Pick<TaskRun,'score'|'tie'>)=>a.score!==b.score?a.score>b.score:(a.tie??Infinity)<(b.tie??Infinity);

export type TaskVerdict='first'|'best'|'below'|'short'|'changed';
export interface TaskOutcome {records:TaskRecord[];verdict:TaskVerdict;/** The best run before this one. */before:TaskRun|null}
/** Enters a finished run; one that ended early or under changed conditions only gets its verdict. */
export function enterRun(records:readonly TaskRecord[],session:SessionData):TaskOutcome|null{
 const report=session.weaponTask;if(!report)return null;
 const held=findRecord(records,report),counts=runCounts(report),before=held?.best??null;
 if(counts!=='yes')return {records:[...records],verdict:counts,before};
 if(held?.recent.some(r=>r.session===session.id))return {records:[...records],verdict:'below',before};
 const run:TaskRun={session:session.id,at:session.createdAt,score:report.score,tie:tieOf(report)},best=!before||beats(run,before);
 const {version,task,weapon,skill}=report;
 const next:TaskRecord={version,task,weapon,skill,best:best?run:before!,recent:[...held?.recent??[],run].slice(-RECENT)};
 return {records:[next,...records.filter(r=>r!==held)].slice(0,MAX_RECORDS),verdict:!before?'first':best?'best':'below',before};
}

const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const amount=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function readRun(v:unknown):TaskRun|null{
 return object(v)&&typeof v.session==='string'&&v.session.length<=80&&amount(v.at)&&amount(v.score)
  &&(v.tie===null||amount(v.tie))
 ?{session:v.session,at:v.at,score:v.score,tie:v.tie}:null;}
/** Reads saved records; damaged lines are left out. */
export function parseTaskRecords(raw:string|null):TaskRecord[]{
 let value:unknown;try{value=JSON.parse(raw??'null');}catch{return [];}
 const found=new Map<string,TaskRecord>();
 for(const row of object(value)&&Array.isArray(value.records)?value.records:[]){
  if(!object(row)||!amount(row.version)||!isWeaponTaskId(row.task)||!fitsTask(row.task,row.weapon)||row.skill!==null&&!SKILLS.includes(row.skill as BotSkill))continue;
  const best=readRun(row.best),recent=(Array.isArray(row.recent)?row.recent:[]).map(readRun).filter(r=>r!==null).slice(-RECENT);
  if(!best)continue;
  const record:TaskRecord={version:row.version,task:row.task,weapon:row.weapon,skill:row.skill as BotSkill|null,best,recent};
  if(!found.has(recordKey(record)))found.set(recordKey(record),record);
 }
 return [...found.values()].slice(0,MAX_RECORDS);
}
export const writeTaskRecords=(records:readonly TaskRecord[])=>JSON.stringify({version:1,records});
/** Two browsers of one player: the better best and every run of both. */
export function joinTaskRecords(a:readonly TaskRecord[],b:readonly TaskRecord[]):TaskRecord[]{
 const joined=new Map(a.map(r=>[recordKey(r),r]));
 for(const r of b){const mine=joined.get(recordKey(r));
  if(!mine){joined.set(recordKey(r),r);continue;}
  const recent=[...mine.recent,...r.recent.filter(x=>!mine.recent.some(y=>y.session===x.session))].sort((x,y)=>x.at-y.at).slice(-RECENT);
  joined.set(recordKey(r),{...mine,best:beats(r.best,mine.best)?r.best:mine.best,recent});}
 const last=(r:TaskRecord)=>Math.max(r.best.at,...r.recent.map(x=>x.at));
 return [...joined.values()].sort((x,y)=>last(y)-last(x)).slice(0,MAX_RECORDS);
}

/** Sessions looked at to see which guns a player uses, and the share of them a kind of gun needs to count. */
const LOOK_BACK=40,ENOUGH_SHARE=.15;
/** When this task was last finished, with any gun; 0 when never. */
export const lastPlayed=(records:readonly TaskRecord[],task:WeaponTaskId)=>
 Math.max(0,...records.filter(r=>r.task===task&&r.version===WEAPON_TASK_VERSION).flatMap(r=>[r.best.at,...r.recent.map(x=>x.at)]));
/** The player's own guns, the one used in most of the latest sessions first, and how many sessions that covers. */
function usage(history:readonly SessionData[]){
 const used=new Map<GunId,number>();let sessions=0;
 for(const s of history){
  // Tasks and tests choose the gun themselves, so they say nothing about the player's own choice.
  const o=s.sessionOptions;if(o?.weaponTask||o?.skillTest||o?.coach||o?.listen||s.summary.shots<=0)continue;
  if(sessions===LOOK_BACK)break;
  sessions++;if(isGun(s.weapon))used.set(s.weapon,(used.get(s.weapon)??0)+1);
 }
 return {guns:[...used].sort((a,b)=>b[1]-a[1]),sessions};
}
export const gunsUsed=(history:readonly SessionData[]):GunId[]=>usage(history).guns.map(([gun])=>gun);
/**
 * The task to do next: of the kinds of guns the player really uses, the one not done for longest,
 * with the gun used most for it. Null when the records name no gun that has a task.
 */
export function recommendTask(history:readonly SessionData[],records:readonly TaskRecord[]):{task:WeaponTaskId;weapon:GunId}|null{
 const {guns,sessions}=usage(history);
 const kinds=WEAPON_TASKS.flatMap(task=>{
  const own=guns.filter(([gun])=>fitsTask(task.id,gun)),share=own.reduce((sum,[,n])=>sum+n,0)/Math.max(1,sessions);
  return own.length?[{task:task.id,weapon:own[0][0],share,last:lastPlayed(records,task.id)}]:[];});
 const often=kinds.filter(k=>k.share>=ENOUGH_SHARE);
 const next=(often.length?often:kinds).sort((a,b)=>a.last-b.last||b.share-a.share)[0];
 return next?{task:next.task,weapon:next.weapon}:null;
}
/** Whether two sessions are runs of one task with one gun against the same bot, or both no task at all. */
export const sameTask=(a:Pick<SessionData,'weaponTask'>,b:Pick<SessionData,'weaponTask'>)=>
 a.weaponTask&&b.weaponTask?recordKey(a.weaponTask)===recordKey(b.weaponTask):!a.weaponTask&&!b.weaponTask;

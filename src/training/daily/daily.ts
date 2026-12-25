// 13.35 today's training: a warm-up, the weakest skill, then that skill in a fight. This module is
// the routine itself (composing, stepping, streak, saving); it knows nothing about the screen.
import {drillConditions,isDrillId} from '../coach/drillConditions';
import {taskOfStep,taskSeconds,taskStep,type WeaponTaskId} from '../weaponTasks/conditions';
import {LISTEN_DRILL,LISTEN_SECONDS} from '../listen/listenTypes';
import {duelsOf,type Baseline,type Duels,type JudgeContext,type StepKind} from '../coach/drillGoal';
import type {SkillId} from '../../../packages/valoprac-ai/src/coach/types';
import {SKILL_ORDER} from '../../../packages/valoprac-ai/src/coach/skills';
import type {SessionData} from '../../engine/types';

export const DAILY_STORAGE_KEY='valoprac-daily-v1';
export const DAILY_MINUTES=[10,20,30] as const;
export type DailyMinutes=typeof DAILY_MINUTES[number];
/** The hearing drill is a part of its own: the coach neither picks nor judges it. */
export type DailyKind=StepKind|'listen';
/** `drill` is a coach drill's id, the hearing drill's, or a weapon task's step id. */
export interface DailyStep {kind:DailyKind;drill:string;done:boolean}
export interface DailyRun {
  /** Local calendar day it was made for. */
  day:string;minutes:DailyMinutes;createdAt:number;focus:SkillId|null;
  /** The player's level when the routine was made; its goals are measured from here. */
  baseline:Baseline;
  steps:DailyStep[];
  /** Fights won and lost against bots, per drill. */
  duels:Record<string,Duels>}
export interface DailyState {minutes:DailyMinutes;run:DailyRun|null;
  /** Days on which a whole routine was finished, oldest first. */
  days:string[]}
export interface DailyBlock {kind:Exclude<StepKind,'weapon'>;drill:string;skill:SkillId}

const KINDS:readonly StepKind[]=['warmup','measure','focus','weapon','transfer'];
/** Share of the time each part should get. */
const SHARE:Record<DailyBlock['kind'],number>={warmup:.2,measure:.1,focus:.45,transfer:.35};
/** Clearing angles held by armed bots. */
const FIGHT_DRILL='fs-adv';
const MAX_STEPS=30,MAX_DAYS=800;
/** A session shorter than this part of its drill does not finish the step. */
const ENOUGH=.5;

const isStep=(id:unknown):id is string=>isDrillId(id)||taskOfStep(id)!==null;
export const stepSeconds=(id:string)=>{const task=taskOfStep(id);
  return task?taskSeconds(task):id===LISTEN_DRILL?LISTEN_SECONDS:drillConditions(id)?.settings.duration??60;};
export const runSeconds=(run:Pick<DailyRun,'steps'>)=>run.steps.reduce((sum,step)=>sum+stepSeconds(step.drill),0);

/** The local day as YYYY-MM-DD. */
export function dayOf(time:number):string{const d=new Date(time),two=(n:number)=>String(n).padStart(2,'0');return `${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())}`;}
const previousDay=(day:string)=>{const [y,m,d]=day.split('-').map(Number);return dayOf(new Date(y,m-1,d-1,12).getTime());};
/** Days in a row with a finished routine, up to today, or to yesterday while today's is still open. */
export function streak(days:readonly string[],today:string):number{
  const done=new Set(days);let day=done.has(today)?today:previousDay(today),count=0;
  while(done.has(day)){count++;day=previousDay(day);}
  return count;
}

/** Fits the coach's plan to the minutes: every part and the weapon task once, then whichever part is furthest below its share again. */
export function composeDaily(plan:readonly DailyBlock[],focus:SkillId|null,baseline:Baseline,minutes:DailyMinutes,now:number,hearing=false,
  task:WeaponTaskId|null=null):DailyRun{
  // The plan may end with a measurement of some other skill; a short routine stays on one subject.
  const blocks=plan.filter(b=>b.kind!=='measure'||b.skill===focus);
  // Some skills' last drill is a harder range drill. It still trains the skill; the routine ends in a real fight.
  const last=blocks.at(-1);
  if(last?.kind==='transfer'&&drillConditions(last.drill)?.mode!=='free')
    blocks.splice(-1,1,{...last,kind:'focus'},{kind:'transfer',drill:FIGHT_DRILL,skill:last.skill});
  const parts=blocks.map(b=>({...b,seconds:stepSeconds(b.drill),times:1}));
  const budget=minutes*60-(hearing?LISTEN_SECONDS:0)-(task?taskSeconds(task):0);let total=parts.reduce((sum,p)=>sum+p.seconds,0);
  for(let i=0;i<MAX_STEPS;i++){
    const next=parts.filter(p=>p.kind!=='measure'&&total+p.seconds<=budget*1.05)
      .sort((a,b)=>a.seconds*a.times/SHARE[a.kind]-b.seconds*b.times/SHARE[b.kind])[0];
    if(!next)break;
    next.times++;total+=next.seconds;
  }
  const steps:DailyStep[]=parts.flatMap(p=>Array.from({length:p.times},()=>({kind:p.kind,drill:p.drill,done:false})));
  // Right before the real fights, so the gun's own skill is fresh in them.
  if(task){const fight=steps.findIndex(s=>s.kind==='transfer');steps.splice(fight<0?steps.length:fight,0,{kind:'weapon',drill:taskStep(task),done:false});}
  // Right after the warm-up, while the ears are fresh.
  if(hearing)steps.splice(steps.map(s=>s.kind).lastIndexOf('warmup')+1,0,{kind:'listen',drill:LISTEN_DRILL,done:false});
  return {day:dayOf(now),minutes,createdAt:now,focus,baseline,duels:{},steps};
}
/** The routine without its open hearing step: a routine from another computer, or an old one, may hold one this computer has not passed the sound check for. */
export function withoutHearing(run:DailyRun):DailyRun{
  return {...run,steps:run.steps.filter(s=>s.kind!=='listen'||s.done)};
}

export const nextStep=(run:DailyRun|null)=>run?run.steps.findIndex(step=>!step.done):-1;

export interface DailyResult {state:DailyState;context:JudgeContext;counted:boolean;next:{drill:string;step:number}|null}
/** Books a finished session on its step. Ending it early leaves the step open and does not move on. */
export function completeStep(state:DailyState,session:SessionData,index:number):DailyResult|null{
  const step=state.run?.steps[index];
  const task=taskOfStep(step?.drill),options=session.sessionOptions;
  const played=options?.weaponTask?taskStep(options.weaponTask.task):options?.listen?LISTEN_DRILL:options?.coach?.drill;
  if(!state.run||!step||played!==step.drill)return null;
  // A quick listener is done sooner, so the hearing drill counts questions; a task of rounds is done when it is played out.
  const counted=task?!!session.weaponTask?.completed:step.kind==='listen'?!!session.listen&&session.listen.results.length>=session.listen.goal*ENOUGH
    :session.duration>=stepSeconds(step.drill)*ENOUGH;
  const before=state.run.duels[step.drill]??{win:0,loss:0},now=duelsOf(session),duels={win:before.win+now.win,loss:before.loss+now.loss};
  const run:DailyRun={...state.run,duels:{...state.run.duels,[step.drill]:duels},steps:state.run.steps.map((s,i)=>i===index&&counted?{...s,done:true}:s)};
  const at=nextStep(run),finished=at<0,today=dayOf(session.createdAt);
  const days=finished&&!state.days.includes(today)?[...state.days,today].sort().slice(-MAX_DAYS):state.days;
  return {state:{...state,run,days},context:{since:run.createdAt,baseline:run.baseline,kind:step.kind==='listen'?'measure':step.kind,duels},counted,
    next:counted&&!finished?{drill:run.steps[at].drill,step:at}:null};
}

const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const minutesOf=(v:unknown):DailyMinutes=>DAILY_MINUTES.find(m=>m===v)??20;
function readRun(v:unknown):DailyRun|null{
  if(!object(v)||!day(v.day)||!count(v.createdAt)||!Array.isArray(v.steps)||!v.steps.length||v.steps.length>MAX_STEPS+KINDS.length+1)return null;
  const steps:DailyStep[]=[];
  for(const s of v.steps){if(object(s)&&s.kind==='listen'&&s.drill===LISTEN_DRILL){steps.push({kind:'listen',drill:LISTEN_DRILL,done:s.done===true});continue;}
    if(!object(s)||!KINDS.includes(s.kind as StepKind)||!isStep(s.drill))return null;steps.push({kind:s.kind as StepKind,drill:s.drill,done:s.done===true});}
  const baseline:Baseline={},duels:Record<string,Duels>={};
  if(object(v.baseline))for(const skill of SKILL_ORDER){const n=v.baseline[skill];if(typeof n==='number'&&Number.isFinite(n))baseline[skill]=n;}
  if(object(v.duels))for(const [id,d] of Object.entries(v.duels))if(isStep(id)&&object(d)&&count(d.win)&&count(d.loss))duels[id]={win:d.win,loss:d.loss};
  return {day:v.day,minutes:minutesOf(v.minutes),createdAt:v.createdAt,focus:SKILL_ORDER.find(s=>s===v.focus)??null,baseline,steps,duels};
}
/** Reads a saved state; whatever is damaged starts fresh. */
export function readDaily(raw:unknown):DailyState{
  const v=object(raw)?raw:{};
  return {minutes:minutesOf(v.minutes),run:readRun(v.run),days:Array.isArray(v.days)?[...new Set(v.days.filter(day))].sort().slice(-MAX_DAYS):[]};
}

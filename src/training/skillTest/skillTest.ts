// 13.40 skill test: what a played part measured, the attempt in progress, and the level read from
// the official tests. Pure and free of the screen; useSkillTest.ts keeps the state.
import {fromValopracSession} from '../../../packages/valoprac-ai/src/adapters/valoprac';
import {SKILL_ORDER,SKILLS} from '../../../packages/valoprac-ai/src/coach/skills';
import type {SkillId} from '../../../packages/valoprac-ai/src/coach/types';
import type {SessionData,Settings} from '../../engine/types';
import {dayOf} from '../daily/daily';
import {isTestSkill,partSettings,TEST_CONDITIONS,TEST_PARTS,TEST_WEAPON,testPart} from './conditions';

export const SKILL_TEST_STORAGE_KEY='valoprac-skill-test-v1';
/** One skill in one test. `score` is not cut off at 0 and 100, so averages stay fair near the ends; screens show it cut off. */
export interface SkillResult {/** In the skill's own unit. */value:number;score:number;/** One standard error of `score`. */error:number}
export type SkillResults=Partial<Record<SkillId,SkillResult>>;
export interface TestRecord {id:string;conditions:number;day:string;at:number;
  /** The first test of its day. Only these count toward levels; the others are practice. */
  official:boolean;results:SkillResults}
export interface TestAttempt {id:string;conditions:number;day:string;startedAt:number;official:boolean;
  /** Finished parts, in order. A part with too little in it to read has no result. */
  done:SkillId[];results:SkillResults;
  /** The current part has been played, so opening it again repeats it. */
  begun:boolean;repeats:number}
export interface SkillTestState {attempt:TestAttempt|null;records:TestRecord[];
  /** Day of the last official start: giving up a test does not free the day for another. */
  startedOn:string|null}

const MAX_RECORDS=200;
/** An interrupted part may be repeated this often before the test turns into practice. */
export const FREE_REPEATS=1;
/** Even the same player differs a little from day to day, on top of what one test cannot measure exactly (score points). */
const DAY_TO_DAY=4;
/** The tests behind a level: the latest official ones. */
export const LEVEL_TESTS=5;
export const RETEST_DAYS=14;
const DAY=86_400_000;

const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
export const shownScore=(score:number)=>Math.round(clamp(score,0,100));
export const levelOf=(score:number)=>clamp(Math.floor(score/10)+1,1,10);
/** The coach's own floor and goal for the skill become 0 and 100. */
const toScore=(skill:SkillId,value:number)=>{const {goal,floor}=SKILLS[skill];return (value-floor)/(goal-floor)*100;};
const median=(values:number[])=>{const v=[...values].sort((a,b)=>a-b);return (v[(v.length-1)>>1]+v[v.length>>1])/2;};
const deviation=(values:number[])=>{const m=values.reduce((a,b)=>a+b,0)/values.length;return Math.sqrt(values.reduce((a,b)=>a+(b-m)*(b-m),0)/Math.max(1,values.length-1));};

/** Head found again sooner than anyone can react: the crosshair was already on its way. */
const HUMAN_REACTION=.1;
/** Fewest samples that say anything: shots, first shots, stops, or turns followed. */
const NEEDED:Partial<Record<SkillId,number>>={headshot:30,firstShot:15,braking:20,reaction:8};
/** Run-to-run error of the two averages that carry no count (score points, measured with scripted players). */
const FIXED_ERROR=5;

/** Reads a finished part with the coach's definition of its skill; null when it holds too little. */
export function measurePart(skill:SkillId,session:SessionData):SkillResult|null{
  const {goal,floor}=SKILLS[skill],perUnit=100/Math.abs(goal-floor);
  const result=(value:number,error:number)=>({value,score:toScore(skill,value),error:Math.hypot(error,DAY_TO_DAY)});
  if(skill==='reaction'){
    const times=session.reactions.map(r=>r.latency).filter(t=>t>=HUMAN_REACTION);
    return times.length<NEEDED.reaction!?null:result(median(times),1.2533*deviation(times)/Math.sqrt(times.length)*perUnit);
  }
  if(skill==='spray'&&session.summary.spray.count<20)return null;
  const seen=SKILLS[skill].observe(fromValopracSession(session));
  if(!seen)return null;
  if(seen.kind==='value')return result(seen.value,FIXED_ERROR);
  if(seen.trials<NEEDED[skill]!)return null;
  const p=(seen.successes+2)/(seen.trials+4);
  return result(100*seen.successes/seen.trials,100*Math.sqrt(p*(1-p)/seen.trials)*perUnit);
}

/** Played to the end, with the gun and every condition of the part. */
export function partCounts(skill:SkillId,session:SessionData):'yes'|'short'|'changed'{
  const part=testPart(skill)!;
  if(session.duration<part.seconds-.5)return 'short';
  const kept=Object.entries(partSettings(part)).every(([key,value])=>session.settings[key as keyof Settings]===value);
  return kept&&session.weapon===TEST_WEAPON&&session.shots.every(s=>s.weapon===TEST_WEAPON)?'yes':'changed';
}

export const nextPart=(attempt:TestAttempt|null):SkillId|null=>attempt?TEST_PARTS.find(p=>!attempt.done.includes(p.skill))?.skill??null:null;
/** The test left open today. One from another day, or under other conditions, is over. */
export const openAttempt=(state:SkillTestState,now:number):TestAttempt|null=>{
  const a=state.attempt;return a&&a.conditions===TEST_CONDITIONS&&(a.day===dayOf(now)||now-a.startedAt<3_600_000)?a:null;};
export const officialLeft=(state:SkillTestState,now:number)=>state.startedOn!==dayOf(now)&&!state.records.some(r=>r.official&&r.day===dayOf(now));

/** Opens the next part: of the open test, or of a new one. Opening a part that was already played repeats it. */
export function openPart(state:SkillTestState,now:number,fresh=false):SkillTestState{
  const open=fresh?null:openAttempt(state,now);
  if(open){
    if(!open.begun)return state;
    const repeats=open.repeats+1;
    return {...state,attempt:{...open,begun:false,repeats,official:open.official&&repeats<=FREE_REPEATS}};
  }
  const day=dayOf(now),official=officialLeft(state,now);
  return {...state,attempt:{id:`test-${now.toString(36)}`,conditions:TEST_CONDITIONS,day,startedAt:now,official,done:[],results:{},begun:false,repeats:0}};
}
/** The player started playing the open part. This is what uses up the day's official test. */
export function beginPart(state:SkillTestState):SkillTestState{
  const a=state.attempt;if(!a||a.begun)return state;
  return {...state,startedOn:a.official?a.day:state.startedOn,attempt:{...a,begun:true}};
}

export type PartOutcome={state:SkillTestState;counted:'yes'|'short'|'changed';next:SkillId|null;finished:TestRecord|null};
export function completePart(state:SkillTestState,session:SessionData):PartOutcome|null{
  const skill=session.sessionOptions?.skillTest?.part,a=state.attempt;
  if(!a||!skill||nextPart(a)!==skill||session.sessionOptions?.skillTest?.version!==a.conditions)return null;
  const counted=partCounts(skill,session);
  if(counted!=='yes')return {state,counted,next:null,finished:null};
  const measured=measurePart(skill,session);
  const attempt:TestAttempt={...a,begun:false,done:[...a.done,skill],results:{...a.results,...(measured?{[skill]:measured}:{})}};
  const next=nextPart(attempt);
  if(next)return {state:{...state,attempt},counted,next,finished:null};
  const finished:TestRecord={id:a.id,conditions:a.conditions,day:a.day,at:session.createdAt,official:a.official,results:attempt.results};
  return {state:{...state,attempt:null,records:tidy([...state.records,finished])},counted,next:null,finished};
}

/** Oldest first, one official test a day (the earliest), within the limit. Also joins two browsers' records. */
export function tidy(records:readonly TestRecord[]):TestRecord[]{
  const byId=new Map(records.map(r=>[r.id,r])),days=new Set<string>();
  return [...byId.values()].sort((a,b)=>a.at-b.at||(a.id<b.id?-1:1)).slice(-MAX_RECORDS).map(r=>{
    if(!r.official)return r;
    if(days.has(r.day))return {...r,official:false};
    days.add(r.day);return r;});
}
/** Official tests under today's conditions, oldest first. Earlier conditions are another test and never mixed in. */
export const officialTests=(records:readonly TestRecord[])=>records.filter(r=>r.official&&r.conditions===TEST_CONDITIONS);

export interface Standing {level:number;/** Mean of the latest official tests. */score:number;/** How far the level may still be off, in levels. */margin:number;tests:number}
/** A level holds until the results rule it out: the mean must leave its band by more than the error allows (90 %). */
const SURE=1.64;
export function standing(records:readonly TestRecord[],skill:SkillId):Standing|null{
  const results=officialTests(records).flatMap(r=>r.results[skill]??[]);if(!results.length)return null;
  let level=0,score=0,error=0;
  results.forEach((_,i)=>{
    const used=results.slice(Math.max(0,i+1-LEVEL_TESTS),i+1),scores=used.map(r=>clamp(r.score,-20,120)),n=used.length;
    score=scores.reduce((a,b)=>a+b,0)/n;
    const each=Math.sqrt(used.reduce((a,r)=>a+r.error*r.error,0)/n);
    error=Math.max(each,n>2?deviation(scores):0)/Math.sqrt(n);
    if(!level)level=levelOf(score);
    else if(level<10&&score>level*10+SURE*error)level=Math.max(level,levelOf(score-SURE*error));
    else if(level>1&&score<(level-1)*10-SURE*error)level=Math.min(level,levelOf(score+SURE*error));
  });
  return {level,score:clamp(score,0,100),margin:Math.min(9,Math.ceil(SURE*error/10)),tests:results.length};
}

export type Change='up'|'down'|'same';
/** Whether two results differ by more than their error (95 %). */
export function changeBetween(before:SkillResult,now:SkillResult):{change:Change;points:number}{
  const points=shownScore(now.score)-shownScore(before.score);
  return {points,change:Math.abs(points)<=1.96*Math.hypot(before.error,now.error)?'same':points>0?'up':'down'};
}
/** The official test before `record` under the same conditions. */
export const testBefore=(records:readonly TestRecord[],record:TestRecord)=>
  records.filter(r=>r.official&&r.conditions===record.conditions&&r.at<record.at&&r.id!==record.id).at(-1)??null;

/** The weakest skill by the official tests, as long as the last one is recent enough to say so. */
export function weakestSkill(records:readonly TestRecord[],now:number):SkillId|null{
  const last=officialTests(records).at(-1);if(!last||now-last.at>2*RETEST_DAYS*DAY)return null;
  let weakest:SkillId|null=null,lowest=Infinity;
  for(const {skill} of TEST_PARTS){const s=last.results[skill]&&standing(records,skill);if(s&&s.score<lowest){lowest=s.score;weakest=skill;}}
  return weakest;
}
export function retestDue(records:readonly TestRecord[],now:number){const last=officialTests(records).at(-1);return !!last&&now-last.at>=RETEST_DAYS*DAY;}

const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const time=(v:unknown):v is number=>number(v)&&v>0&&v<8.64e15;
const isDay=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
const isId=(v:unknown):v is string=>typeof v==='string'&&/^[\w-]{1,40}$/.test(v);
const version=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>0;
function readResults(v:unknown):SkillResults{
  const out:SkillResults={};if(!object(v))return out;
  for(const skill of SKILL_ORDER){const r=v[skill];
    if(object(r)&&number(r.value)&&number(r.score)&&number(r.error)&&Math.abs(r.score)<=2000&&r.error>0&&r.error<=1000)out[skill]={value:r.value,score:r.score,error:r.error};}
  return out;
}
function readAttempt(v:unknown):TestAttempt|null{
  if(!object(v)||!isId(v.id)||!version(v.conditions)||!isDay(v.day)||!time(v.startedAt)||!Array.isArray(v.done)||!v.done.every(isTestSkill))return null;
  return {id:v.id,conditions:v.conditions,day:v.day,startedAt:v.startedAt,official:v.official===true,done:[...new Set(v.done)],results:readResults(v.results),
    begun:v.begun===true,repeats:version(v.repeats)?v.repeats:0};
}
/** Reads a saved state; whatever is damaged is left out. Also safe on data from an account. */
export function readSkillTest(raw:unknown):SkillTestState{
  const v=object(raw)?raw:{};
  const records=(Array.isArray(v.records)?v.records:[]).flatMap((r):TestRecord[]=>object(r)&&isId(r.id)&&version(r.conditions)&&isDay(r.day)&&time(r.at)
    ?[{id:r.id,conditions:r.conditions,day:r.day,at:r.at,official:r.official===true,results:readResults(r.results)}]:[]);
  return {attempt:readAttempt(v.attempt),records:tidy(records),startedOn:isDay(v.startedOn)?v.startedOn:null};
}
export const parseSkillTest=(raw:string|null):SkillTestState=>{try{return readSkillTest(JSON.parse(raw??'null'));}catch{return readSkillTest(null);}};
/** Two browsers' states as one: every test counts, and the attempt further along goes on. */
export function joinSkillTests(mine:SkillTestState,theirs:SkillTestState):SkillTestState{
  const records=tidy([...theirs.records,...mine.records]),finished=new Set(records.map(r=>r.id));
  const attempts=[mine.attempt,theirs.attempt].filter(a=>a!==null&&!finished.has(a.id)) as TestAttempt[];
  attempts.sort((a,b)=>b.day.localeCompare(a.day)||b.done.length-a.done.length);
  return {records,attempt:attempts[0]??null,startedOn:[mine.startedOn,theirs.startedOn].filter(d=>d!==null).sort().at(-1)??null};
}

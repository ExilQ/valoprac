import {create} from 'zustand';
import type {SessionData} from '../../../engine/types';
import {absorbResults,keepResults,readRecords,type ProblemCase,type TestResult} from './analysis';
import {problemById} from './catalog';
import {MAX_CASES,respond,take,type Choice,type CoachMessage,type Turn} from './chat';

export const PROBLEMS_STORAGE_KEY='valoprac-problems-v1';
export interface ProblemState {version:1;cases:ProblemCase[]}

const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
function readResult(raw:unknown):TestResult|null{
  if(!object(raw)||typeof raw.session!=='string'||!number(raw.at)||typeof raw.bots!=='string'||!object(raw.result)||!number(raw.result.value))return null;
  const {kind,value,trials}=raw.result,base={session:raw.session,at:raw.at,bots:raw.bots};
  if(kind==='value')return {...base,result:{kind,value}};
  return kind==='rate'&&number(trials)&&trials>0?{...base,result:{kind,value,trials}}:null;
}
/** Reads saved cases, leaving out any this version cannot use. Also safe on data from an account. */
export function readProblems(raw:unknown):ProblemState{
  const cases=object(raw)&&raw.version===1&&Array.isArray(raw.cases)?raw.cases:[];
  return {version:1,cases:cases.flatMap((c):ProblemCase[]=>{
    if(!object(c)||typeof c.id!=='string'||typeof c.problem!=='string'||!number(c.createdAt))return [];
    const problem=problemById(c.problem);if(!problem)return [];
    const cause=problem.causes.find(x=>x.id===c.cause)?.id;
    return [{id:c.id,problem:c.problem,said:typeof c.said==='string'?c.said.slice(0,300):'',createdAt:c.createdAt,
      minutes:number(c.minutes)?Math.min(60,Math.max(5,Math.round(c.minutes))):15,...(cause?{cause}:{}),
      results:Array.isArray(c.results)?c.results.map(readResult).filter(r=>r!==null).slice(0,20):[]}];
  }).slice(0,MAX_CASES)};
}
const parse=(raw:string|null):ProblemCase[]=>{try{return readProblems(JSON.parse(raw??'null')).cases;}catch{return [];}};
function load():ProblemCase[]{try{return parse(localStorage.getItem(PROBLEMS_STORAGE_KEY));}catch{return [];}}
function save(cases:ProblemCase[]){
  try{localStorage.setItem(PROBLEMS_STORAGE_KEY,JSON.stringify({version:1,cases} satisfies ProblemState));}catch{/* Without storage the cases last until the page closes. */}
}

/** Two browsers' cases: every case once, newest first, with the test results of both. The first keeps its choices. */
export function mergeProblems(mine:unknown,theirs:unknown):ProblemState{
  const cases=new Map(readProblems(mine).cases.map(c=>[c.id,c]));
  for(const other of readProblems(theirs).cases){
    const held=cases.get(other.id);
    if(held)cases.set(other.id,{...held,results:keepResults([...held.results,...other.results.filter(r=>!held.results.some(x=>x.session===r.session))])});
    else cases.set(other.id,other);
  }
  return {version:1,cases:[...cases.values()].sort((a,b)=>b.createdAt-a.createdAt).slice(0,MAX_CASES)};
}

interface ProblemStore {
  cases:ProblemCase[];active:string|null;
  /** The conversation, kept while the page is open so it is still there after a training. */
  messages:CoachMessage[];
  say:(text:string,history:readonly SessionData[])=>void;
  pick:(choice:Choice,history:readonly SessionData[])=>void;
  open:(id:string)=>void;
  setMinutes:(id:string,minutes:number)=>void;
  remove:(id:string)=>void;
  absorb:(history:readonly SessionData[])=>void;
  /** Takes over saved cases that came from the player's account. */
  adopt:(raw:string)=>void;
}
const KEPT_MESSAGES=60;
export const useProblems=create<ProblemStore>((set,get)=>{
  const turn=(text:string,answer:(s:{cases:ProblemCase[];active:string|null;now:number})=>Turn)=>{
    const {reply,cases,active}=answer({cases:get().cases,active:get().active,now:Date.now()});
    set({cases,active,messages:[...get().messages,{from:'me' as const,text},reply].slice(-KEPT_MESSAGES)});save(cases);
  };
  const change=(cases:ProblemCase[])=>{set({cases});save(cases);};
  return {
    cases:load(),active:null,messages:[],
    say:(text,history)=>{if(text.trim())turn(text.trim(),s=>respond(text,{...s,records:readRecords(history)}));},
    pick:(choice,history)=>turn(choice.label,s=>take(choice,{...s,records:readRecords(history)})),
    open:id=>{const c=get().cases.find(x=>x.id===id),problem=c&&problemById(c.problem);
      if(problem)set({active:id,messages:[...get().messages,{from:'coach' as const,text:`'${problem.title}' 고민을 이어서 볼게요.`,caseId:id}].slice(-KEPT_MESSAGES)});},
    setMinutes:(id,minutes)=>change(get().cases.map(c=>c.id===id?{...c,minutes}:c)),
    remove:id=>{change(get().cases.filter(c=>c.id!==id));set({active:get().active===id?null:get().active,messages:get().messages.map(m=>m.caseId===id?{...m,caseId:undefined}:m)});},
    adopt:raw=>{const cases=parse(raw);change(cases);if(!cases.some(c=>c.id===get().active))set({active:null});},
    absorb:history=>{const before=get().cases,after=before.map(c=>absorbResults(c,problemById(c.problem)!.test,history));
      if(after.some((c,i)=>c!==before[i]))change(after);},
  };
});

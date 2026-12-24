import {SKILLS,diagnose,formatMetric,fromValopracSession,recurringShotPatterns,type CoachSession,type Diagnosis,type RecurringShotPattern} from '@valoprac/ai';
import type {SessionData} from '../../../engine/types';
import {dayOf} from '../../daily/daily';
import {coachable} from '../aiCoach';
import {STEPS,TESTS,compareRuns,isRun,measure,runSeconds,showMeasurement,type Verdict} from './runs';
import type {Measurement,Problem,ProblemCause,ProblemStep,Signal,TestId} from './types';

/** Newest sessions read. The estimates weigh recent ones most, so older ones would change nothing. */
const READ_SESSIONS=60;
export interface Records {sessions:CoachSession[];diagnosis:Diagnosis;patterns:RecurringShotPattern[];history:readonly SessionData[]}
let last:{from:readonly SessionData[];records:Records}|null=null;
/** The player's records as the coach reads them. Kept for the same history list, since every reply asks. */
export function readRecords(history:readonly SessionData[]):Records{
  if(last?.from===history)return last.records;
  const recent=[...history].sort((a,b)=>b.createdAt-a.createdAt).slice(0,READ_SESSIONS);
  const sessions=recent.filter(coachable).map(s=>fromValopracSession(s));
  const records={sessions,diagnosis:diagnose(sessions),patterns:recurringShotPatterns(sessions),history:recent};
  last={from:history,records};
  return records;
}

export interface Evidence {state:'supports'|'against'|'unknown';text:string|null}
const NOTHING:Evidence={state:'unknown',text:null};
function signalEvidence(signal:Signal,records:Records):Evidence{
  if('pattern' in signal){
    const found=records.patterns.find(p=>p.id===signal.pattern);
    return found?{state:'supports',text:`최근 ${found.of}번 중 ${found.sessions}번에서 '${found.label}' 신호가 보였어요.`}:NOTHING;
  }
  if('skill' in signal){
    const e=records.diagnosis.estimates.find(x=>x.skill===signal.skill),skill=SKILLS[signal.skill];
    if(!e||e.confidence==='insufficient')return NOTHING;
    const text=`${skill.label} ${formatMetric(e.estimate,skill.unit)} (목표 ${formatMetric(skill.goal,skill.unit)})`;
    return e.gap>=.35?{state:'supports',text}:e.gap<.15?{state:'against',text}:{state:'unknown',text};
  }
  const test=TESTS[signal.test];
  for(const session of records.history){
    const m=isRun(session,test.run)?measure(test,session):null;if(!m)continue;
    const text=`${test.title}: ${test.metric} ${showMeasurement(test,m)}`,past=(limit:number)=>test.higherIsBetter?m.value>=limit:m.value<=limit;
    return past(test.good)?{state:'against',text}:past(test.weak)?{state:'unknown',text}:{state:'supports',text};
  }
  return NOTHING;
}
/** One supporting record is enough to keep a cause in view; it is ruled out only when nothing supports it. */
export function causeEvidence(cause:ProblemCause,records:Records):Evidence{
  const all=cause.signals.map(s=>signalEvidence(s,records));
  return all.find(e=>e.state==='supports')??all.find(e=>e.state==='against')??all.find(e=>e.text)??NOTHING;
}

export interface RankedCause {cause:ProblemCause;evidence:Evidence;chosen:boolean}
/** What the player says comes first, then what the records show, then how common the cause is. */
export function rankCauses(problem:Problem,records:Records,chosen?:string):RankedCause[]{
  const weight={supports:2,unknown:1,against:0};
  return problem.causes.map((cause,order)=>({cause,order,evidence:causeEvidence(cause,records),chosen:cause.id===chosen}))
    .sort((a,b)=>Number(b.chosen)-Number(a.chosen)||weight[b.evidence.state]-weight[a.evidence.state]||a.order-b.order)
    .map(({cause,evidence,chosen})=>({cause,evidence,chosen}));
}

export interface RoutineStep {step:ProblemStep;
  /** Times to run a timed step; null for one the player ends. */
  sets:number|null;minutes:number}
/** Practice minutes shared over the steps of the likeliest causes; the first step gets the most. */
export function buildRoutine(causes:readonly RankedCause[],minutes:number):RoutineStep[]{
  const count=minutes<10?1:minutes<15?2:minutes<25?3:4,[first,...rest]=causes;
  const ids=[...new Set([...first.cause.steps,...rest.flatMap(c=>c.cause.steps)])].slice(0,count);
  const shares=ids.map((_,i)=>i===0?1.5:1),total=shares.reduce((a,b)=>a+b,0);
  return ids.map((id,i)=>{
    const step=STEPS[id],share=minutes*shares[i]/total,seconds=runSeconds(step.run);
    if(seconds===null)return {step,sets:null,minutes:Math.max(2,Math.round(share))};
    const sets=Math.max(1,Math.round(share*60/seconds));
    return {step,sets,minutes:sets*seconds/60};
  });
}

/** A problem the player is working on, saved in this browser. */
export interface ProblemCase {
  id:string;problem:string;
  /** The player's own words. */
  said:string;createdAt:number;minutes:number;cause?:string;
  /** Test results in order. Kept here because the records drop old sessions. */
  results:TestResult[];
}
export interface TestResult {session:string;at:number;result:Measurement;
  /** Bot skill at the time: results against other bots are not compared. */
  bots:string}

/** In order of time: the first result, which later ones are compared with, and the newest. */
export function keepResults(results:readonly TestResult[]):TestResult[]{
  const all=[...results].sort((a,b)=>a.at-b.at);return all.length>20?[all[0],...all.slice(-19)]:all;
}
/** The case with any new results of its test added; the same object when there are none. */
export function absorbResults(c:ProblemCase,test:TestId,history:readonly SessionData[]):ProblemCase{
  const t=TESTS[test],known=new Set(c.results.map(r=>r.session)),fresh:TestResult[]=[];
  for(const s of history){
    if(s.createdAt<c.createdAt||known.has(s.id)||!isRun(s,t.run))continue;
    const result=measure(t,s);if(result)fresh.push({session:s.id,at:s.createdAt,result,bots:s.settings.defenderSkill});
  }
  if(!fresh.length)return c;
  const all=[...c.results,...fresh].sort((a,b)=>a.at-b.at);
  // The first result is what every later one is compared with, so it stays.
  return {...c,results:keepResults(all)};
}

export interface TestProgress {first:TestResult|null;latest:TestResult|null;verdict:Verdict|null;runs:number}
export function testProgress(c:ProblemCase,test:TestId):TestProgress{
  const t=TESTS[test],armed=t.run.kind==='training',current=c.results.at(-1);
  const results=armed?c.results.filter(r=>r.bots===current?.bots):c.results,first=results[0]??null,latest=results.length>1?results.at(-1)!:null;
  return {first,latest,verdict:first&&latest?compareRuns(t,first.result,latest.result):null,runs:results.length};
}

export interface StepProgress extends RoutineStep {done:number;finished:boolean}
/** What was done of the routine today; tomorrow it starts again. */
export function routineToday(c:ProblemCase,routine:readonly RoutineStep[],history:readonly SessionData[],now=Date.now()):StepProgress[]{
  const today=history.filter(s=>s.createdAt>=c.createdAt&&dayOf(s.createdAt)===dayOf(now));
  return routine.map(part=>{
    const runs=today.filter(s=>isRun(s,part.step.run));
    if(part.sets!==null)return {...part,done:Math.min(runs.length,part.sets),finished:runs.length>=part.sets};
    const minutes=runs.reduce((sum,s)=>sum+s.duration,0)/60;
    return {...part,done:Math.min(part.minutes,Math.floor(minutes)),finished:minutes>=.8*part.minutes};
  });
}

export type NextAction={kind:'test';again:boolean}|{kind:'step';index:number}|{kind:'rest'};
/** Measure first, practise, then measure again. */
export function nextAction(c:ProblemCase,steps:readonly StepProgress[],now=Date.now()):NextAction{
  if(!c.results.length)return {kind:'test',again:false};
  const index=steps.findIndex(s=>!s.finished);
  if(index>=0)return {kind:'step',index};
  const measured=c.results.length>1&&dayOf(c.results.at(-1)!.at)===dayOf(now);
  return measured?{kind:'rest'}:{kind:'test',again:true};
}

// 13.35: types and plain helpers around a coach drill's goal. Kept apart from aiCoach.ts so the
// store and the training stage can use them without loading the coach.
import type {GoalResult} from '../../../packages/valoprac-ai/src/integrated/progress';
import type {PlanBlock} from '../../../packages/valoprac-ai/src/integrated/planner';
import type {SkillId} from '../../../packages/valoprac-ai/src/coach/types';
import {SKILLS} from '../../../packages/valoprac-ai/src/coach/skills';
import type {SessionData} from '../../engine/types';

export type Baseline=Partial<Record<SkillId,number>>;
/** 'weapon' is a weapon task, which today's training adds beside the coach's plan. */
export type StepKind=PlanBlock['kind']|'weapon';
export interface Duels {win:number;loss:number}
/** What a session of today's training is judged against. */
export interface JudgeContext {since:number;baseline:Baseline;kind:StepKind;duels:Duels}
export interface DrillVerdict {drill:string;warmup:boolean;goals:GoalResult[]}

/** Rounds won and lost against armed bots: bots removed, and deaths. */
export const duelsOf=(session:SessionData):Duels=>session.tactical?{win:session.summary.eliminations,loss:session.tactical.deaths}:{win:0,loss:0};

export type GoalState='met'|'reached'|'below'|'more'|'baseline';
export interface GoalLine {
  /** met/below are settled. reached: past the target, but too few samples to rule out luck. more: too little recorded. baseline: nothing to compare with yet. */
  state:GoalState;label:string;measured:string|null;target:string|null;atLeast:boolean;samples:number;needed:number}

const format=(value:number,unit:'%'|'m'|'s')=>unit==='%'?`${value.toFixed(1)}%`:unit==='m'?`${value.toFixed(2)} m`:`${Math.round(value*1000)} ms`;

/** One goal as figures and a state; the texts around them are the screen's. */
export function goalLine({goal,status,measured,target,samples,needed}:GoalResult):GoalLine{
  if(goal.kind==='volume')
    return {state:status==='met'?'met':'more',label:SKILLS[goal.skill].label,measured:null,target:null,atLeast:true,samples,needed};
  const bots=goal.kind==='botWinRate',atLeast=bots||SKILLS[goal.skill].higherIsBetter;
  const text=(value:number|null)=>value===null?null:bots?`${Math.round(value*100)}%`:format(value,SKILLS[goal.skill].unit);
  const passes=measured!==null&&target!==null&&(atLeast?measured>=target:measured<=target);
  const state:GoalState=status==='met'?'met':status==='missed'?'below':target===null?'baseline':measured===null||bots&&samples<needed?'more':passes?'reached':'below';
  return {state,label:bots?'봇 교전 승률':SKILLS[goal.skill].label,measured:text(measured),target:text(target),atLeast,samples,needed};
}

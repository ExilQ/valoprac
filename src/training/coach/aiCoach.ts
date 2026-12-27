// 13.13 AI coach (13.16 adds the growth outlook, 13.17 reads its level off the recent trend,
// 13.18 lays the card out as an OpenUI card, 13.20 reads the shot log for why shots missed): the general VALOPRAC AI (packages/valoprac-ai, vendored from ExilQ/ai-)
// reads each finished session and explains it against the player's own recent records.
// It runs in the browser from template text; nothing is sent anywhere. coachHook.ts
// loads this module lazily so the coach stays out of the first page load.
// 13.49: the chat window (coachChat.ts) talks to the same coach and the same records.
import {DRILLS,HELP_ARTICLES,ValopracAI,analyzeShots,evaluatePlan,fromValopracSession,readCoachSession,renderAchievement,shotsFromValopracSession} from '@valoprac/ai';
import {RESULTS_SHOT_COST,parse,resultsCardUI,serialize,walk,type ElementNode} from '@valoprac/ai-genui';
import type {SkillId} from '../../../packages/valoprac-ai/src/coach/types';
import type {Mode,SessionData} from '../../engine/types';
import {BOT_ABILITIES,recordFights} from './coachBots';
import {PLACE_ABILITIES} from './coachPlaces';
import {COACH_SETTINGS} from './coachSettings';
import {duelsOf} from './drillGoal';
import {composeDaily,type DailyMinutes,type DailyRun} from '../daily/daily';
import {drillOf} from './drillConditions';
import type {WeaponTaskId} from '../weaponTasks/conditions';
import type {Baseline,DrillVerdict,JudgeContext} from './drillGoal';

export const COACH_STORAGE_KEY='valoprac-ai-coach-v1';
/** A save this version could not read (newer or damaged) is kept here, never overwritten. */
export const COACH_UNREAD_KEY='valoprac-ai-coach-v1-unread';

export type CoachStanding='best'|'better'|'usual'|'worse'|'worst'|'first';
export interface CoachMetric {label:string;value:string;usual:string|null;standing:CoachStanding;meaning:string;caution?:string}
export interface CoachView {
  sessionId:string;
  headline:string;
  metrics:CoachMetric[];
  /** Milestone rungs this session reached, as Korean sentences. */
  achievements:string[];
  /** At most one tip (for example a break when a sitting keeps going down). */
  tip:string|null;
  /** The player's current top weakness across sessions, when there is enough data. */
  focus:string|null;
  /**
   * 13.16 growth outlook: up to two skills that are on a plateau, going down or
   * on the way to their goal, as Korean sentences (plateaus first). Empty until
   * a skill has enough sessions to tell.
   */
  outlook:CoachOutlookLine[];
  /**
   * 13.20: the strongest cause of misses in this session's shot log (aim sitting
   * low, firing while moving, ...) with its fix, as one Korean sentence. Null
   * when the log is short or no cause clears the noise.
   */
  cause:string|null;
  /**
   * 13.18: the same answer as an OpenUI card (thesysdev/openui format, read back
   * through the package's own OpenUI Lang reader so only catalog components
   * survive). Null when the card could not be built; the panel then shows the
   * plain layout from the fields above.
   */
  card:CoachCard|null;
}
/** A drill a card button can open: the title and instructions shown, and the training mode it runs in. */
export interface CoachCardDrill {title:string;instructions:string;mode:Mode}
/** `help`: the guide texts a card in the chat points to. */
export interface CoachCard {root:ElementNode;drills:Record<string,CoachCardDrill>;help?:Record<string,{title:string;body:string;href:string|null}>}
export type CoachOutlookState='plateau'|'declining'|'improving';
export interface CoachOutlookLine {state:CoachOutlookState;text:string}

const OUTLOOK_SHOWN:readonly string[]=['plateau','declining','improving'];
const OUTLOOK_MAX=2;

let coach:ValopracAI|null=null;

const MODES:readonly Mode[]=['precision','braking','spray','tracking','free'];

/**
 * Builds the OpenUI card and reads it back. Any reader error drops the card:
 * the plain layout is the fallback, never a half-drawn card.
 */
export function buildCoachCard(input:Parameters<typeof resultsCardUI>[0]):CoachCard|null{
  try{return readCard(serialize(resultsCardUI(input)));}catch{return null;}
}
/** The site's own address of a public guide or tool page; null for anything else. */
export const guidePath=(url:string|undefined)=>/^https:\/\/valoprac\.trade(\/(?:[a-z-]+\.html|review\/)?)$/.exec(url??'')?.[1]||null;

export function readCard(program:string):CoachCard|null{
  try{
    const parsed=parse(program);
    if(!parsed.root||parsed.meta.errors.length)return null;
    const drills:Record<string,CoachCardDrill>={},help:NonNullable<CoachCard['help']>={};
    for(const node of walk(parsed.root)){
      const article=node.typeName==='HelpLink'?HELP_ARTICLES.find(a=>a.id===node.props.articleId):undefined;
      if(article)help[article.id]={title:article.title,body:article.body,href:guidePath(article.link)};
      if(node.typeName!=='Drill')continue;
      const drill=DRILLS.find(d=>d.id===node.props.drillId);
      if(drill&&MODES.includes(drill.mode))drills[drill.id]={title:drill.title,instructions:drill.instructions,mode:drill.mode};
    }
    return {root:parsed.root,drills,help};
  }catch{return null;}
}

function storage():Storage|null{try{return typeof localStorage==='undefined'?null:localStorage;}catch{return null;}}

/** Set while older sessions are read in, so their fights keep their own dates. */
let clock:number|null=null;
/** The stored text `coach` was read from or last written as. */
let held:string|null=null;
export function loadCoach():ValopracAI{
  const store=storage();let raw:string|null=null;
  try{raw=store?.getItem(COACH_STORAGE_KEY)??null;}catch{raw=null;}
  // The account sync or another tab may have stored a newer memory than the one held here.
  if(coach&&(raw===null||raw===held))return coach;
  held=raw;
  let saved:unknown;
  try{saved=raw?JSON.parse(raw):undefined;}catch{saved=undefined;}
  const {ai,reset}=ValopracAI.tryRestore(saved,{settings:COACH_SETTINGS,abilities:[...BOT_ABILITIES,...PLACE_ABILITIES],genui:true,
    practiceLimits:{targetDistance:[5,32],targetSpeed:[.2,1]},utcOffsetMinutes:-new Date().getTimezoneOffset(),now:()=>clock??Date.now()});
  if(reset&&raw){try{if(!store?.getItem(COACH_UNREAD_KEY))store?.setItem(COACH_UNREAD_KEY,raw);}catch{/* storage full or blocked */}}
  coach=ai;return ai;
}

export function saveCoach(ai:ValopracAI){try{const raw=JSON.stringify(ai.snapshot());storage()?.setItem(COACH_STORAGE_KEY,raw);held=raw;}catch{/* storage full or blocked: the coach still answers */}}

/** Sessions the coach can read: browser sessions that fired at least one shot. */
export function coachable(session:SessionData){return (session.runtime??'browser')==='browser'&&session.summary.shots>0;}

/** 13.50: read through the AI's data contract 1, which drops a malformed field instead of passing it on.
 * A record it cannot read at all still reaches the coach the old way, as before 13.50. */
const readSession=(session:SessionData)=>readCoachSession(session).value??fromValopracSession(session,[],session.sessionOptions?.coach?.drill);
/** Reads a session in full: its rounds against bots, under its own date, and the session itself. */
function readIn(ai:ValopracAI,session:SessionData){
  clock=session.createdAt;
  try{recordFights(ai,session);}finally{clock=null;}
  return readSession(session);
}
/** The coach keeps at most this many sessions, so it never needs more of the saved history. */
const COACH_MEMORY=200;
/** A coach that knows no sessions yet learns from the saved history. Returns whether it did. */
export function learnHistory(ai:ValopracAI,history:readonly SessionData[]):boolean{
  const old=()=>history.filter(coachable).sort((a,b)=>b.createdAt-a.createdAt).slice(0,COACH_MEMORY).reverse();
  if(ai.records.length){
    // Coaches from before 13.49 know the sessions but not the rounds against bots in them.
    if(ai.duelReview()||!history.some(session=>session.hold||session.duel))return false;
    for(const session of old())readIn(ai,session);
    return !!ai.duelReview();
  }
  const sessions=old();
  for(const session of sessions)ai.ingestSession(readIn(ai,session));
  return sessions.length>0;
}
function taughtCoach(history:readonly SessionData[]):ValopracAI{const ai=loadCoach();learnHistory(ai,history);return ai;}
const baselineOf=(ai:ValopracAI):Baseline=>Object.fromEntries(ai.diagnosis().estimates.filter(e=>e.confidence!=='insufficient').map(e=>[e.skill,e.estimate]));

/**
 * Runs once a session is finished. On first use the coach learns from the saved
 * history so the very first explanation already compares with earlier sessions.
 */
export function coachSession(session:SessionData,history:readonly SessionData[]):CoachView|null{
  if(!coachable(session))return null;
  const ai=taughtCoach(history.filter(h=>h.id!==session.id&&h.createdAt<=session.createdAt));
  const {diagnosis,achievements,tip}=ai.completeSession(readIn(ai,session));
  saveCoach(ai);
  const explanation=ai.explainSession(session.id);
  if(!explanation||!explanation.metrics.length)return null;
  const outlook=ai.outlook();
  const shots=analyzeShots(shotsFromValopracSession(session),session.mode);
  const top=shots.patterns[0];
  return {
    sessionId:session.id,headline:explanation.headline,
    metrics:explanation.metrics.map(m=>({label:m.label,value:m.value,usual:m.usual,standing:m.standing,meaning:m.meaning,...(m.caution?{caution:m.caution}:{})})),
    achievements:achievements.map(renderAchievement),tip:tip?.text??null,focus:diagnosis.findings[0]?.headline??null,
    outlook:outlook.filter(o=>OUTLOOK_SHOWN.includes(o.state)).slice(0,OUTLOOK_MAX).map(o=>({state:o.state as CoachOutlookState,text:o.headline})),
    cause:top&&top.cost>=RESULTS_SHOT_COST?`${top.headline} ${top.advice}`:null,
    card:buildCoachCard({explanation,achievements,outlook,focus:diagnosis.findings[0]??null,tip:tip?.text??null,shots}),
  };
}

/**
 * 13.35: did a finished coach drill reach its goal? On its own a drill is judged by this one session
 * against the player's level before it; in today's training all of the day's sessions of the drill count.
 */
export function judgeDrill(session:SessionData,history:readonly SessionData[],context?:JudgeContext):DrillVerdict|null{
  const drill=drillOf(session.sessionOptions?.coach?.drill);if(!drill)return null;
  const ai=taughtCoach(history.filter(h=>h.id!==session.id&&h.createdAt<=session.createdAt)),since=context?.since??session.createdAt;
  const sessions=[...ai.snapshot().sessions.filter(s=>s.id!==session.id&&s.drillId===drill.id&&s.createdAt>=since),readSession(session)];
  const duels=context?.duels??duelsOf(session);
  const progress=evaluatePlan({createdAt:since,focus:drill.skill,drillIds:[drill.id],kinds:[context&&context.kind!=='weapon'?context.kind:'focus'],baseline:context?.baseline??baselineOf(ai),
    duels:{win:duels.win,loss:duels.loss,draw:0}},sessions);
  return {drill:drill.id,warmup:context?.kind==='warmup',goals:progress.blocks[0]?.goals??[]};
}

/** 13.35: today's training for this player: the coach's plan, fitted to the chosen minutes. 13.40: `weakest` is what the skill test found, `task` the weapon task that is due, if anything. */
export function planDaily(minutes:DailyMinutes,history:readonly SessionData[],now=Date.now(),hearing=false,weakest:SkillId|null=null,
  task:WeaponTaskId|null=null):DailyRun{
  const ai=taughtCoach(history),plan=ai.plan(weakest);
  return composeDaily(plan.blocks.map(b=>({kind:b.kind,drill:b.drill.id,skill:b.drill.skill})),plan.focus,baselineOf(ai),minutes,now,hearing,task);
}

/** Forget the in-memory coach (tests). */
export function resetCoachForTests(){coach=null;held=null;}

// 13.13 AI coach (13.16 adds the growth outlook, 13.17 reads its level off the recent trend,
// 13.18 lays the card out as an OpenUI card, 13.20 reads the shot log for why shots missed): the general VALOPRAC AI (packages/valoprac-ai, vendored from ExilQ/ai-)
// reads each finished session and explains it against the player's own recent records.
// It runs in the browser from template text; nothing is sent anywhere. coachHook.ts
// loads this module lazily so the coach stays out of the first page load.
import {DRILLS,ValopracAI,analyzeShots,fromValopracSession,renderAchievement,shotsFromValopracSession} from '@valoprac/ai';
import {RESULTS_SHOT_COST,parse,resultsCardUI,serialize,walk,type ElementNode} from '@valoprac/ai-genui';
import type {Mode,SessionData} from '../../engine/types';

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
export interface CoachCard {root:ElementNode;drills:Record<string,CoachCardDrill>}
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
  try{
    const parsed=parse(serialize(resultsCardUI(input)));
    if(!parsed.root||parsed.meta.errors.length)return null;
    const drills:Record<string,CoachCardDrill>={};
    for(const node of walk(parsed.root)){
      if(node.typeName!=='Drill')continue;
      const drill=DRILLS.find(d=>d.id===node.props.drillId);
      if(drill&&MODES.includes(drill.mode))drills[drill.id]={title:drill.title,instructions:drill.instructions,mode:drill.mode};
    }
    return {root:parsed.root,drills};
  }catch{return null;}
}

function storage():Storage|null{try{return typeof localStorage==='undefined'?null:localStorage;}catch{return null;}}

/** The stored text `coach` was read from or last written as. */
let held:string|null=null;
function loadCoach():ValopracAI{
  const store=storage();let raw:string|null=null;
  try{raw=store?.getItem(COACH_STORAGE_KEY)??null;}catch{raw=null;}
  // The account sync or another tab may have stored a newer memory than the one held here.
  if(coach&&(raw===null||raw===held))return coach;
  held=raw;
  let saved:unknown;
  try{saved=raw?JSON.parse(raw):undefined;}catch{saved=undefined;}
  const {ai,reset}=ValopracAI.tryRestore(saved);
  if(reset&&raw){try{if(!store?.getItem(COACH_UNREAD_KEY))store?.setItem(COACH_UNREAD_KEY,raw);}catch{/* storage full or blocked */}}
  coach=ai;return ai;
}

function saveCoach(ai:ValopracAI){try{const raw=JSON.stringify(ai.snapshot());storage()?.setItem(COACH_STORAGE_KEY,raw);held=raw;}catch{/* storage full or blocked: the coach still answers */}}

/** The newest saved sessions a new coach starts from. */
const LEARN_FROM=40;
/** Sessions the coach can read: browser sessions that fired at least one shot. */
export function coachable(session:SessionData){return (session.runtime??'browser')==='browser'&&session.summary.shots>0;}

/**
 * Runs once a session is finished. On first use the coach learns from the saved
 * history so the very first explanation already compares with earlier sessions.
 */
export function coachSession(session:SessionData,history:readonly SessionData[]):CoachView|null{
  if(!coachable(session))return null;
  const ai=loadCoach();
  if(!ai.snapshot().sessions.length){
    for(const old of history.slice(0,LEARN_FROM).filter(h=>h.id!==session.id&&h.createdAt<=session.createdAt&&coachable(h)).sort((a,b)=>a.createdAt-b.createdAt))
      ai.ingestSession(fromValopracSession(old));
  }
  const {diagnosis,achievements,tip}=ai.completeSession(fromValopracSession(session));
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

/** Forget the in-memory coach (tests). */
export function resetCoachForTests(){coach=null;held=null;}

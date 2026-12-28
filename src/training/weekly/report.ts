// 13.40 weekly report: one finished week against the four before it. The comparison is the coach's own
// weekly analysis, run once for each training condition, so a different gun or task never counts as progress.
import {fromValopracSession} from '../../../packages/valoprac-ai/src/adapters/valoprac';
import {diagnose} from '../../../packages/valoprac-ai/src/coach/diagnose';
import {drillsFor} from '../../../packages/valoprac-ai/src/coach/drills';
import {SKILL_ORDER,SKILLS} from '../../../packages/valoprac-ai/src/coach/skills';
import type {CoachSession,SkillId} from '../../../packages/valoprac-ai/src/coach/types';
import {weeklySummary,type WeeklySummary} from '../../../packages/valoprac-ai/src/coach/weekly';
import type {Mode,SessionData,Settings} from '../../engine/types';
import {weakestSkill,type TestRecord} from '../skillTest/skillTest';
import {weekStart} from './week';

export interface WeekChange {skill:SkillId;before:string;now:string;
  /** The newest session of the compared condition, for its title. */
  session:SessionData}
export type FocusReason='test'|'worse'|'records';
export interface WeekReport {
  from:number;to:number;sessions:number;minutes:number;days:number;previousMinutes:number;
  /** Minutes on each day, Monday first. */
  perDay:number[];
  /** Whether any skill had enough sessions under one condition in this week and before it. */
  comparable:boolean;
  better:WeekChange|null;worse:WeekChange|null;
  /** What to work on next, with the coach drill that trains it; null when the records cannot tell yet. */
  focus:{skill:SkillId;drill:string;reason:FocusReason}|null;
}

/** The skills a mode really measures. Missed shots on the wall, say, are no spray outside the spray mode. */
const MEASURED:Record<Mode,readonly SkillId[]>={precision:['headshot','firstShot'],braking:['braking','firstShot','headshot'],spray:['spray'],
  tracking:['tracking','reaction'],free:['headshot','firstShot','braking']};
/** Settings that make a training easier or harder. In a timed mode the last two rows only matter when the training sets its own targets. */
const COMMON=['movementPhysics','csMovementPreset','eliminationRule','infiniteReserve','autoReload','infiniteMagazine','botDifficulty','behavior','drill'] as const;
const TARGETS=['targetCount','targetSize','targetSpeed','targetDistance'] as const;
const FREE=['practiceMap','analysisWall','spawnInterval','combatMode','defenderSkill','defenderAimSpeed','defenderAimAcceleration','defenderStability','defenderFirstShotError',
  'defenderRecoilControl','defenderTactics','defenderReaction','defenderAccuracy','defenderReposition','randomDefenders','defenderWeapon','botMovement','peekScenario',
  'exposureEnabled','exposureLimit','exposureMode','botRespawn','botRespawnDelay','holdSide'] as const;

/** Names the conditions a session was played under; null when they cannot be named (two guns, another person). */
export function conditionOf(s:SessionData):string|null{
  const guns=Object.values(s.weaponTotals??{}).filter(w=>w&&w.shots>0).length;
  if((s.runtime??'browser')!=='browser'||s.versus||guns>1)return null;
  const o=s.sessionOptions,own=!!(o?.coach||o?.skillTest);
  const keys:readonly (keyof Settings)[]=s.mode==='free'?[...COMMON,...TARGETS,...FREE]:own?[...COMMON,...TARGETS]:COMMON;
  // What hold practice remembers of earlier rounds changes every time; the way it is run does not.
  const hold=o?.hold&&[o.hold.program,o.hold.level,o.hold.side];
  // An adaptive bot is compared with bots about as hard.
  const met=s.adaptive?.rounds??[],bot=o?.adaptive&&(met.length?Math.round(met.reduce((sum,r)=>sum+r.difficulty,0)/met.length*5):'none');
  return JSON.stringify([s.mode,s.weapon,keys.map(k=>s.settings[k]),o?.exercise,o?.scenario,hold,o?.coach?.drill,o?.skillTest,...(o?.weaponTask?[o.weaponTask]:[]),
    ...(bot===undefined?[]:[bot]),...(o?.clutch?[`clutch${o.clutch.bots}`]:[]),...(o?.site?[`${o.site.task}${o.site.bots}`]:[]),...(o?.smoke?[`${o.smoke.task}${o.smoke.bots}`]:[]),
    ...(o?.deathmatch?[`deathmatch${o.deathmatch.bots}x${o.deathmatch.minutes}`]:[])]);
}

/** Local clock time as if it were UTC: the coach then counts days and weeks as the player's calendar does, through clock changes too. */
const wall=(time:number)=>time-new Date(time).getTimezoneOffset()*60_000;
const amount=(text:string)=>parseFloat(text)*(text.endsWith('ms')?.001:1);
/** How far a change went, as a share of the skill's floor-to-goal range. */
const size=(c:WeeklySummary['changes'][number])=>Math.abs(amount(c.now)-amount(c.before))/Math.abs(SKILLS[c.skill].goal-SKILLS[c.skill].floor);
const enough=(skill:SkillId,s:CoachSession)=>{const seen=SKILLS[skill].observe(s);return !!seen&&(seen.kind==='value'||seen.trials>=SKILLS[skill].minSamples/2);};

/** The report on the week that starts at `from` (a Monday from weekStart). `asked` is when it is read: the skill test counts up to then. */
export function weekReport(history:readonly SessionData[],from:number,tests:readonly TestRecord[]=[],asked=Date.now()):WeekReport{
  const to=weekStart(from,1),first=weekStart(from,-4),end=wall(to)-1;
  const read=history.filter(s=>s.createdAt>=first&&s.createdAt<to).map(session=>({session,coach:{...fromValopracSession(session),createdAt:wall(session.createdAt)}}));
  const inWeek=(s:SessionData)=>s.createdAt>=from,summary=weeklySummary(read.map(r=>r.coach),end,{utcOffsetMinutes:0});
  const perDay=Array<number>(7).fill(0);
  for(const {session} of read)if(inWeek(session))perDay[(new Date(session.createdAt).getDay()+6)%7]+=session.duration/60;

  const groups=new Map<string,typeof read>();
  for(const row of read){if(!(row.session.summary.shots>0||row.session.mode==='tracking'))continue;
    const key=conditionOf(row.session);if(key===null)continue;
    const group=groups.get(key);if(group)group.push(row);else groups.set(key,[row]);}
  const found:{change:WeekChange;size:number;better:boolean}[]=[];let comparable=false;
  for(const group of groups.values()){
    const skills=MEASURED[group[0].session.mode],now=group.filter(r=>inWeek(r.session)),before=group.filter(r=>!inWeek(r.session));
    // The coach asks for two sessions now and three before; below that it stays silent, and so does the report.
    const ready=skills.filter(skill=>now.filter(r=>enough(skill,r.coach)).length>=2&&before.filter(r=>enough(skill,r.coach)).length>=3);
    if(!ready.length)continue;
    comparable=true;
    const session=group.reduce((a,b)=>b.session.createdAt>a.session.createdAt?b:a).session;
    for(const c of weeklySummary(group.map(r=>r.coach),end,{utcOffsetMinutes:0}).changes)
      if(ready.includes(c.skill))found.push({change:{skill:c.skill,before:c.before,now:c.now,session},size:size(c),better:c.direction==='better'});
  }
  const top=(better:boolean)=>found.filter(f=>f.better===better).sort((a,b)=>b.size-a.size)[0]?.change??null;
  const better=top(true),worse=top(false);

  const focusOn=(skill:SkillId,reason:FocusReason)=>({skill,drill:drillsFor(skill,'core')[0].id,reason});
  const tested=weakestSkill(tests,asked);
  let focus:WeekReport['focus']=tested?focusOn(tested,'test'):worse?focusOn(worse.skill,'worse'):null;
  if(!focus&&summary.sessions){
    // Each skill is read only from the modes that measure it.
    const weak=SKILL_ORDER.flatMap(skill=>diagnose(read.filter(r=>MEASURED[r.session.mode].includes(skill)).map(r=>r.coach),end).findings.filter(f=>f.skill===skill))
      .sort((a,b)=>b.priority-a.priority)[0];
    if(weak)focus=focusOn(weak.skill,'records');
  }
  return {from,to,sessions:summary.sessions,minutes:summary.minutes,days:summary.activeDays,previousMinutes:summary.previous.minutes,perDay,comparable,better,worse,focus};
}

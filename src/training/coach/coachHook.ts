// 13.13: the store hands every saved session to the AI coach here, and the results
// screen reads the answer from the same place. The coach module is imported on
// demand, so a failure there can never affect saving or showing results.
import type {SessionData} from '../../engine/types';
import type {CoachView} from './aiCoach';
import type {DrillVerdict,JudgeContext} from './drillGoal';

const pending=new Map<string,Promise<CoachView|null>>();
const verdicts=new Map<string,Promise<DrillVerdict|null>>();
const KEEP=8;
function trim(map:Map<string,unknown>){while(map.size>KEEP){const oldest=map.keys().next().value;if(oldest===undefined)break;map.delete(oldest);}}

export function coachAfterSave(session:SessionData,history:readonly SessionData[]):Promise<CoachView|null>{
  const known=pending.get(session.id);if(known)return known;
  const result=import('./aiCoach').then(m=>m.coachSession(session,history)).catch(()=>null);
  pending.set(session.id,result);
  trim(pending);
  return result;
}

/** 13.35: whether a finished coach drill reached its goal. Call it before coachAfterSave learns the session. */
export function judgeAfterSave(session:SessionData,history:readonly SessionData[],context?:JudgeContext):Promise<DrillVerdict|null>{
  const result=import('./aiCoach').then(m=>m.judgeDrill(session,history,context)).catch(()=>null);
  verdicts.set(session.id,result);trim(verdicts);
  return result;
}
export const drillVerdict=(sessionId:string)=>verdicts.get(sessionId)??Promise.resolve(null);

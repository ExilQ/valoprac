// 13.14: the store hands every saved session to the AI coach here, and the results
// screen reads the answer from the same place. The coach module is imported on
// demand, so a failure there can never affect saving or showing results.
import type {SessionData} from '../../engine/types';
import type {CoachView} from './aiCoach';

const pending=new Map<string,Promise<CoachView|null>>();
const KEEP=8;

export function coachAfterSave(session:SessionData,history:readonly SessionData[]):Promise<CoachView|null>{
  const known=pending.get(session.id);if(known)return known;
  const result=import('./aiCoach').then(m=>m.coachSession(session,history)).catch(()=>null);
  pending.set(session.id,result);
  while(pending.size>KEEP){const oldest=pending.keys().next().value;if(oldest===undefined)break;pending.delete(oldest);}
  return result;
}

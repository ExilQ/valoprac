import type {SessionData} from '../../engine/types';
import {EXERCISE_VERSION,type ExerciseKind} from './types';

/** One completed one-minute task in the score trend. */
export interface ExerciseTrendPoint {id:string;createdAt:number;score:number;weapon:SessionData['weapon'];}

/**
 * 13.06: one-minute tasks are saved as free-practice sessions, so their scores had no trend of their own
 * and their headshot accuracy was mixed into the free-practice trend. This picks the completed runs of
 * one task from the history (newest first), keeps the latest `limit` and returns them oldest first.
 */
export function exerciseTrend(history:readonly SessionData[],kind:ExerciseKind,limit=14):ExerciseTrendPoint[]{
 return history.filter(s=>{const r=s.exercise;return!!r&&r.kind===kind&&r.completed&&r.version===EXERCISE_VERSION&&Number.isSafeInteger(r.score)&&r.score>=0;})
  .slice(0,limit).reverse().map(s=>({id:s.id,createdAt:s.createdAt,score:s.exercise!.score,weapon:s.weapon}));
}

/** Sessions for a mode's headshot-accuracy trend: one-minute tasks have their own score trend. */
export function modeTrendSessions(history:readonly SessionData[],mode:SessionData['mode']){return history.filter(s=>s.mode===mode&&!s.exercise);}

import type {SessionData} from '../../engine/types';
import {EXERCISE_VERSION,validateExerciseOptions,type ExerciseKind} from './types';

/** One completed one-minute task in the score trend. */
export interface ExerciseTrendPoint {id:string;createdAt:number;score:number;weapon:SessionData['weapon'];}

/**
 * 13.06: one-minute tasks are saved as free-practice sessions, so their scores had no trend of their own
 * and their headshot accuracy was mixed into the free-practice trend. This picks the completed runs of
 * one task from the history (newest first), keeps the latest `limit` and returns them oldest first.
 * 13.13 (C37): a shooting task's score depends on the weapon as much as on the player (the same 0.3 s head aim
 * scores 58 exposure kills with the Vandal, 47 with the Sheriff and none with the unscoped Operator), so the
 * warm-up and exposure trends keep the newest run's weapon, as the personal best does. The flash task's score
 * (avoided cues) does not depend on the weapon.
 */
export function exerciseTrend(history:readonly SessionData[],kind:ExerciseKind,limit=14):ExerciseTrendPoint[]{
 const runs=history.filter(s=>{const r=s.exercise;return!!r&&r.kind===kind&&r.completed&&r.version===EXERCISE_VERSION&&Number.isSafeInteger(r.score)&&r.score>=0;});
 // Scores compare only under the same task settings (exposure time, distance band, flash window):
 // the trend follows the settings of the newest run. 13.13 (C37): and, for the shooting tasks, its weapon.
 const key=(s:SessionData)=>setupKey(s)+(kind==='flash'?'':`|${s.weapon}`),setup=runs.length?key(runs[0]):'';
 return runs.filter(s=>key(s)===setup).slice(0,limit).reverse().map(s=>({id:s.id,createdAt:s.createdAt,score:s.exercise!.score,weapon:s.weapon}));
}

function setupKey(s:SessionData){const o=s.sessionOptions?.exercise;
 if(!o)return '';try{return JSON.stringify(validateExerciseOptions(o));}catch{return JSON.stringify(o);}}

/** Sessions for a mode's headshot-accuracy trend: one-minute tasks have their own score trend. */
export function modeTrendSessions(history:readonly SessionData[],mode:SessionData['mode']){return history.filter(s=>s.mode===mode&&!s.exercise);}

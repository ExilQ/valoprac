import type {SessionData} from '../../engine/types';
import {GAME_VERSION} from '../../config/version';
import {LEGACY_MOVEMENT_PHYSICS_VERSION} from '../../config/movement';
import {EXERCISE_VERSION} from './types';
const KEY='valoprac-exercise-records-v1',LIMIT=64;
export interface ExerciseBest {key:string;score:number;recordedAt:number;}
export function exerciseBestKey(session:Pick<SessionData,'weapon'|'settings'|'sessionOptions'>&Partial<Pick<SessionData,'physics'|'replay'>>){const s=session.settings;
  const version=session.replay?.header.gameVersion??(session.physics?.version===LEGACY_MOVEMENT_PHYSICS_VERSION?'10.0.0':GAME_VERSION);
  return JSON.stringify([version,EXERCISE_VERSION,session.weapon,s.seed,s.movementPhysics,s.csMovementPreset,s.jumpBufferMs,s.eliminationRule,s.infiniteReserve,s.autoReload,session.sessionOptions?.exercise??null]);}
export function loadExerciseBests():ExerciseBest[]{try{const text=localStorage.getItem(KEY);
  if(!text||text.length>64000)return[];
  const rows=JSON.parse(text);
  if(!Array.isArray(rows)||rows.length>LIMIT)return[];
  return rows.filter(r=>r&&typeof r.key==='string'&&r.key.length<1000&&Number.isSafeInteger(r.score)&&r.score>=0&&r.score<=100000&&Number.isSafeInteger(r.recordedAt)&&r.recordedAt>=0);}catch{return[];}}
export function recordExerciseBest(session:SessionData){const report=session.exercise,key=exerciseBestKey(session),rows=loadExerciseBests(),previous=rows.find(r=>r.key===key)?.score??null;
  if(!report?.completed||report.schema!==1||report.version!==EXERCISE_VERSION||report.durationSeconds!==60||Math.abs(report.elapsedSeconds-60)>1e-7||session.sessionOptions?.exercise?.kind!==report.kind||!Number.isSafeInteger(report.score)||report.score<0||report.score>100000)return{score:previous,improved:false,saved:true};
  const score=Math.max(previous??0,report.score);
  try{const next=[{key,score,recordedAt:Date.now()},...rows.filter(r=>r.key!==key)].slice(0,LIMIT);
  while(next.length>1&&JSON.stringify(next).length>64000)next.pop();
  localStorage.setItem(KEY,JSON.stringify(next));
  return{score,improved:previous===null||score>previous,saved:true};}catch{return{score:previous,improved:false,saved:false};}}
/** An empty list, not no list: account sync takes a missing one as "never had any" and would bring the old one back. */
export function clearExerciseBests(){try{localStorage.setItem(KEY,'[]');return true;}catch{return false;}}

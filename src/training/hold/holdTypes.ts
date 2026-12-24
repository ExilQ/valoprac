import type {HoldSample,PeekKind} from '@valoprac/ai';
import type {HoldProgram,SessionData,Settings,WeaponId} from '../../engine/types';
import type {HoldAngle} from './holdArena';

/** 13.23 hold practice: saved data and the option a session starts with. Types and small helpers only, so the
 * menu can use them without loading the simulation or the AI package. */
/** +1: from the left, stepping to the player's right. */
export type HoldDirection=1|-1;
export const holdDirection=(side:Settings['holdSide']):HoldDirection=>side==='left'?1:-1;
export type HoldResult='win'|'loss'|'draw';
export interface HoldRound {index:number;start:number;end:number;result:HoldResult;angle:HoldAngle;side:1|-1;/** Seconds before the bot set off. */wait:number;damageTaken:number;sample:HoldSample;
  /** Two bots: seconds from being free to turn to the second (first down and second in view) to its kill. */follow?:number;
  /** Bot level of the round (adaptive sessions). */level?:number;}
/** `direction`: the way the bot steps into the open in every round (absent in 13.23 sessions, which mixed both). */
export interface HoldRecord {version:1;weapon:WeaponId;arena:string;direction?:HoldDirection;rounds:HoldRound[];
  program?:HoldDrill;goal?:number;/** Adaptive sessions: the level after the last round, where the next session starts. */level?:number;}
export interface HoldLive {direction?:HoldDirection;round:number;wins:number;losses:number;draws:number;between:boolean;resumeIn:number;last:HoldRound|null;
  goal?:number;level?:number;/** One-line verdict on the last round. */cue?:HoldCue;/** Rounds in a row that were held in the right place. */placedStreak?:number;}
export interface HoldCue {id:'good'|'early'|'elsewhere'|'low'|'high'|'hugging'|'wide'|'moving'|'slow'|'unseen';good:boolean;/** Metres or seconds, by kind. */value:number;}

/** The bot remembers which ways of coming out beat this player. A session starts from the last rounds, one
 * letter each, oldest first: the way it came out, in capitals when the bot won. 13.25: `side` is the one way the
 * bot steps out in this session; replays recorded before that lack it and keep both. */
export interface HoldOptions {readonly version:1;readonly recent:string;readonly side?:HoldDirection;
  /** How the session is run; absent: a realistic hold, as before. */readonly program?:HoldDrill;
  /** Adaptive bot: the level it starts on. Absent: the skill chosen in the settings. */readonly level?:number;
  /** The session ends after this many rounds. */readonly rounds?:number;
  /** Weak-spot program: the last rounds as angle and way out, in the case of `recent`. */readonly cells?:string;}
export type HoldDrill=Exclude<HoldProgram,'match'>;
export const HOLD_PROGRAMS=['learn','match','fast','weak','double'] as const satisfies readonly HoldProgram[];
export const isHoldDrill=(v:unknown):v is HoldDrill=>v!=='match'&&HOLD_PROGRAMS.includes(v as HoldProgram);
export const HOLD_ROUND_GOALS=[0,20,40,60] as const;
export const ANGLE_CODES:Readonly<Record<HoldAngle,string>>={edge:'e',both:'b',door:'d'};
export const HOLD_CELLS=/^(?:[ebd][wtjqcWTJQC]){0,60}$/;
/** Adaptive bot: seven levels between the four skills. `reaction` scales the skill's own reaction time. */
export const HOLD_LEVELS=[
  {skill:'beginner',reaction:1.1},{skill:'beginner',reaction:.8},{skill:'normal',reaction:1.15},{skill:'normal',reaction:1},
  {skill:'advanced',reaction:1.05},{skill:'advanced',reaction:.9},{skill:'expert',reaction:1},
] as const satisfies readonly {skill:Settings['defenderSkill'];reaction:number}[];
const SKILL_LEVEL:Readonly<Record<Settings['defenderSkill'],number>>={beginner:1,normal:4,advanced:5,expert:7};
export const HOLD_MEMORY=60;
export const PEEK_CODES:Readonly<Record<PeekKind,string>>={wide:'w',tight:'t',jiggle:'j',quiet:'q',crouch:'c'};
export const HOLD_RECENT=/^[wtjqcWTJQC]{0,60}$/;
export function holdMemory(history:readonly Pick<SessionData,'createdAt'|'hold'>[],side?:HoldDirection):HoldOptions{
  let recent='';
  for(const session of [...history].sort((a,b)=>a.createdAt-b.createdAt))for(const round of session.hold?.rounds??[]){
    const code=PEEK_CODES[round.sample.kind];
    if(code&&round.result!=='draw')recent+=round.result==='loss'?code.toUpperCase():code;
  }
  return{version:1,recent:recent.slice(-HOLD_MEMORY),...(side?{side}:{})};
}

/** Everything a hold session starts with: the player's choices in the settings and what the saved rounds say. */
export function holdOptions(history:readonly Pick<SessionData,'createdAt'|'hold'>[],s:Pick<Settings,'holdSide'|'holdProgram'|'holdRounds'|'holdAdaptive'|'defenderSkill'>):HoldOptions{
  const side=holdDirection(s.holdSide),past=[...history].filter(h=>h.hold).sort((a,b)=>a.createdAt-b.createdAt);
  let cells='';
  if(s.holdProgram==='weak')for(const h of past)for(const r of h.hold!.rounds)if(r.side===side&&r.result!=='draw'){
    const code=PEEK_CODES[r.sample.kind];if(code)cells+=ANGLE_CODES[r.angle]+(r.result==='loss'?code.toUpperCase():code);}
  const level=past.filter(h=>h.hold!.level!==undefined).at(-1)?.hold!.level??SKILL_LEVEL[s.defenderSkill];
  return{...holdMemory(history,side),...(s.holdProgram==='match'?{}:{program:s.holdProgram}),...(s.holdAdaptive?{level}:{}),
    ...(s.holdRounds?{rounds:s.holdRounds}:{}),...(s.holdProgram==='weak'?{cells:cells.slice(-2*HOLD_MEMORY)}:{})};
}

/** Wording shared by the scoreboard and the result. */
export const PEEK_NAMES:Readonly<Record<PeekKind,string>>={wide:'넓게 나오기',tight:'좁게 나오기',jiggle:'어깨만 보였다 나오기',quiet:'조용히 걸어 나오기',crouch:'앉으면서 나오기'};
export const ANGLE_NAMES:Readonly<Record<HoldAngle,string>>={edge:'벽 모서리',both:'양쪽이 열린 벽',door:'문'};
export const PROGRAM_NAMES:Readonly<Record<HoldProgram,string>>={learn:'자리 익히기',match:'실전 대기',fast:'빠른 반복',weak:'약점 집중',double:'두 명 연속'};
export const PROGRAM_NOTES:Readonly<Record<HoldProgram,string>>={
  learn:'조준선을 둘 자리를 화면에 고리로 보여 줍니다. 잘 맞추면 고리가 사라지고, 놓치면 다시 나옵니다.',
  match:'봇이 언제 나올지 알 수 없습니다. 실전처럼 오래 기다리는 라운드도 있습니다.',
  fast:'기다리는 시간을 줄여 같은 시간에 더 많은 라운드를 합니다.',
  weak:'자주 진 각과 방식을 더 자주 냅니다. 진 라운드는 두 라운드 뒤에 다시 나옵니다.',
  double:'첫 번째 봇에 이어 두 번째 봇이 나옵니다. 둘 다 잡아야 이깁니다.',
};
export const DIRECTION_NAMES={left:'왼쪽에서 오른쪽으로',right:'오른쪽에서 왼쪽으로'} as const;
export const directionName=(d:HoldDirection)=>DIRECTION_NAMES[d===1?'left':'right'];
export const holdSeconds=(v:number|null)=>v===null?'—':`${v.toFixed(2)}초`;
export const holdHeight=(v:number|null)=>v===null?'—':Math.abs(v)<.05?'머리 높이':`${Math.round(Math.abs(v)*100)}cm ${v<0?'낮음':'높음'}`;

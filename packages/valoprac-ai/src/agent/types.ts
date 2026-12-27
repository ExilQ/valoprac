import type { Command, UiAction } from '../assist/catalog.ts';
import type { Interpretation } from '../assist/interpret.ts';
import type { Meaning, SearchHit } from '../assist/understand.ts';
import type { Calendar } from '../assist/words.ts';
import type { DuelReview } from '../coach/duels.ts';
import type { SessionExplanation } from '../coach/explain.ts';
import type { Diagnosis } from '../coach/types.ts';
import type { WeeklySummary } from '../coach/weekly.ts';
import type { ElementNode } from '../genui/lang.ts';
import type { ValopracAI } from '../integrated/orchestrator.ts';
import type { TrainingPlan } from '../integrated/planner.ts';
import type { PlanProgress } from '../integrated/progress.ts';
import type { GroundedFacts } from '../llm/facts.ts';
import type { RecordAnswer } from './records.ts';

export type Values = Readonly<Record<string, number | boolean | string>>;

/** One thing asked for: a whole message, or a piece of it ("감도 0.4로 바꾸고 | 헤드샷 시작해줘"). */
export interface Clause {
  text: string;
  meaning: Meaning;
  /** A request to do something rather than a question. */
  imperative: boolean;
}

export interface Context {
  ai: ValopracAI;
  now: number;
  calendar: Calendar;
  /** The host's setting values, with this message's own changes already applied. */
  current?: Values;
}

export type StartAction = Extract<UiAction, { type: 'startDrill' | 'startMode' }>;
export interface Start { title: string; action: StartAction }

/** The analysis behind an answer, for hosts that draw it themselves. */
export interface Findings {
  diagnosis?: Diagnosis;
  plan?: TrainingPlan;
  progress?: PlanProgress;
  session?: SessionExplanation;
  duels?: DuelReview;
  weekly?: WeeklySummary;
  records?: RecordAnswer;
  help?: SearchHit[];
  command?: Interpretation;
  choices?: Command[];
}

export interface Outcome {
  /** Korean answer. */
  text: string;
  /** To do now. Setting changes are remembered so "되돌려줘" works, whoever asked for them. */
  actions?: UiAction[];
  /** A practice to start. Only one can run: later ones in the same message wait for "다음". */
  start?: Start;
  /** `text` is a question; these happen when the player says yes. The first is the one asked about. */
  ask?: (UiAction | Start)[];
  /** Practices the answer recommends, for "그걸로 시작" and "2번부터". */
  offers?: Start[];
  /** Takes back a change that is not a setting; returns what to say. */
  undo?: () => string;
  data?: Findings;
  /** Evidence for the optional writer. Without it the answer is never rewritten. */
  facts?: Omit<GroundedFacts, 'intent' | 'message' | 'draft'>;
  card?: () => ElementNode;
}

/**
 * Something the assistant can do, complete in one object: how it is asked
 * for, how it runs, how a short follow-up changes it. Adding an ability (from
 * the host too, by `abilities`) needs no change anywhere else.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface Ability<A = any> {
  id: string;
  /** Shown for "뭐 할 수 있어?": what it does, and a way to ask. */
  offer?: readonly [what: string, example: string];
  /** Ways of asking. Others are understood by likeness, so these need not be complete. */
  examples?: readonly string[];
  /** Reads a clause by its own rules, with how sure it is (0..1). */
  read?(clause: Clause, context: Context): { fit: number; args: A } | null;
  /** Arguments when the clause was recognized by `examples`. */
  args?(clause: Clause, context: Context): A;
  /** Changes the last run by a fragment ("이번 주는?"); null when the fragment is not about it. */
  refine?(last: A, clause: Clause, context: Context): A | null;
  run(args: A, context: Context): Outcome;
  /** The grounds of the answer just given, for "왜?". */
  why?(args: A, context: Context): string | null;
}

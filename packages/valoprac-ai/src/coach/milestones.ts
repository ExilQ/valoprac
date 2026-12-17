import { SKILLS, type SkillDefinition } from './skills.ts';
import type { SkillEstimate, SkillId } from './types.ts';

/**
 * A ladder between the floor and the goal of each skill. The far goal is
 * motivating only when it feels reachable, so the coach names the next rung,
 * how far it is, and (when the trend supports it) roughly how many sessions
 * away. A rung counts as reached only when the conservative end of the 90 %
 * interval passes it, so a lucky session does not award it.
 */
export const MILESTONE_STEPS = 4;
const MAX_ETA = 40; // sessions: beyond this a forecast is not worth stating

export interface Milestone {
  skill: SkillId;
  /** Rungs reached (0..MILESTONE_STEPS), judged on the conservative bound. */
  level: number;
  /** Next rung, or null at the goal. */
  next: { level: number; value: number } | null;
  /** Display units still to go from the current estimate (0 if the estimate already passed it). */
  remaining: number;
  /** The estimate is past the next rung, but the interval is still too wide to award it. */
  awaitingConfirmation: boolean;
  /** Sessions to the next rung at the current improving trend, else null. */
  etaSessions: number | null;
}

export function rungValue(def: SkillDefinition, level: number): number {
  return def.floor + ((def.goal - def.floor) * level) / MILESTONE_STEPS;
}

/**
 * A plan's "reach" goal for a player now at `estimate`: the next rung past
 * where they are, but at least a quarter rung ahead (a rung 0.025 m away is
 * no goal), and never beyond the drill's own goal. A 30 % headshot player works
 * toward 35 %, not the 55 % end goal, which would stay out of reach (and
 * "missed") for weeks. A player already past the goal keeps the goal.
 */
export function nextRungTarget(skill: SkillId, goal: number, estimate: number | undefined): number {
  if (estimate === undefined || !Number.isFinite(estimate)) return goal;
  const def = SKILLS[skill], up = def.higherIsBetter;
  if (up ? estimate >= goal : estimate <= goal) return goal;
  const stretch = Math.abs(def.goal - def.floor) / MILESTONE_STEPS / 4;
  let target = goal;
  for (let level = 1; level <= MILESTONE_STEPS; level++) {
    const rung = rungValue(def, level);
    if (up ? rung > estimate : rung < estimate) { target = rung; break; }
  }
  target = up ? Math.max(target, estimate + stretch) : Math.min(target, estimate - stretch);
  // A round number in display units (whole %, 0.01 m, 1 ms), rounded toward the harder side, so the text and the judgement agree.
  const unit = def.unit === '%' ? 1 : def.unit === 'm' ? 0.01 : 0.001;
  const rounded = Number(((up ? Math.ceil(target / unit - 1e-9) : Math.floor(target / unit + 1e-9)) * unit).toFixed(3));
  return up ? Math.min(goal, rounded) : Math.max(goal, rounded);
}

const passes = (def: SkillDefinition, value: number, target: number) => (def.higherIsBetter ? value >= target : value <= target);

/** Rungs reached; 0 while the estimate is not trusted yet. */
export function achievedLevel(e: SkillEstimate): number {
  const def = SKILLS[e.skill];
  if (e.confidence === 'insufficient') return 0;
  const bound = def.higherIsBetter ? e.low : e.high;
  if (!Number.isFinite(bound)) return 0;
  let level = 0;
  while (level < MILESTONE_STEPS && passes(def, bound, rungValue(def, level + 1))) level++;
  return level;
}

/** Rungs the point estimate passes (used only to set a fair baseline). */
function estimateLevel(e: SkillEstimate): number {
  const def = SKILLS[e.skill];
  let level = 0;
  while (level < MILESTONE_STEPS && passes(def, e.estimate, rungValue(def, level + 1))) level++;
  return level;
}

export function milestoneFor(e: SkillEstimate): Milestone | null {
  if (e.confidence === 'insufficient' || !Number.isFinite(e.estimate)) return null;
  const def = SKILLS[e.skill];
  const level = achievedLevel(e);
  if (level >= MILESTONE_STEPS) return { skill: e.skill, level, next: null, remaining: 0, awaitingConfirmation: false, etaSessions: null };
  const value = rungValue(def, level + 1);
  const remaining = Math.max(0, def.higherIsBetter ? value - e.estimate : e.estimate - value);
  const speed = def.higherIsBetter ? e.slopePer10 / 10 : -e.slopePer10 / 10; // display units per session toward the goal
  const etaSessions = remaining > 0 && e.trend === 'improving' && speed > 0 && remaining / speed <= MAX_ETA ? Math.max(1, Math.ceil(remaining / speed)) : null;
  return { skill: e.skill, level, next: { level: level + 1, value }, remaining, awaitingConfirmation: remaining === 0, etaSessions };
}

/** A rung reached, attributed to the session whose arrival confirmed it. */
export interface Achievement {
  skill: SkillId;
  level: number;
  /** The rung's value in display units. */
  value: number;
  sessionId: string;
  at: number;
}

export interface MilestoneState {
  /** Highest rung confirmed per skill; never lowered by a bad day. */
  levels: Partial<Record<SkillId, number>>;
  log: Achievement[];
}

const LOG_LIMIT = 30;

/**
 * Raise stored levels from fresh estimates and return the new achievements.
 * A skill seen for the first time sets its baseline silently, at the rungs its
 * point estimate already passes: a rung reached before the coach was watching
 * (or one the interval only confirms as data accumulates) is not news.
 */
export function advanceMilestones(state: MilestoneState, estimates: readonly SkillEstimate[], sessionId: string, at: number): Achievement[] {
  const fresh: Achievement[] = [];
  for (const e of estimates) {
    if (e.confidence === 'insufficient') continue;
    const level = achievedLevel(e);
    const before = state.levels[e.skill];
    // Baseline on the point estimate, not the conservative bound: the bound rises
    // by itself as samples accumulate, which is not progress.
    if (before === undefined) { state.levels[e.skill] = Math.max(level, estimateLevel(e)); continue; }
    if (level <= before) continue;
    state.levels[e.skill] = level;
    for (let l = before + 1; l <= level; l++) fresh.push({ skill: e.skill, level: l, value: rungValue(SKILLS[e.skill], l), sessionId, at });
  }
  state.log = [...state.log, ...fresh].slice(-LOG_LIMIT);
  return fresh;
}

export function renderAchievement(a: Achievement): string {
  const def = SKILLS[a.skill];
  const target = def.unit === '%' ? `${a.value.toFixed(1)}%` : def.unit === 'm' ? `${a.value.toFixed(2)} m` : `${Math.round(a.value * 1000)} ms`;
  return a.level >= MILESTONE_STEPS
    ? `${def.label} 목표(${target})에 도달했어요.`
    : `${def.label} ${a.level}/${MILESTONE_STEPS}단계(${target})에 올랐어요.`;
}

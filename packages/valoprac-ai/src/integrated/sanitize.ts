import type { TipState } from '../assist/tips.ts';
import type { DirectorState } from '../bot/director.ts';
import type { HabitSnapshot } from '../bot/habits.ts';
import { PeekPlanner, type PeekPlannerSnapshot } from '../bot/peek.ts';
import { cleanDuelDetail, type DuelRecord } from '../coach/duels.ts';
import { MILESTONE_STEPS, type Achievement, type MilestoneState } from '../coach/milestones.ts';
import { SKILL_ORDER } from '../coach/skills.ts';
import { SHOT_PATTERN_IDS, type ShotPatternId } from '../coach/shots.ts';
import type { CoachSession, SkillId, SummaryLike } from '../coach/types.ts';
import type { PlayerModelState } from './playerModel.ts';
import type { ActivePlanState } from './progress.ts';

/**
 * Saved AI state comes back from browser storage, which can be truncated,
 * hand-edited or written by an older build. Each section is checked on its
 * own; a broken section is dropped (and reported) instead of failing the
 * whole restore or letting NaN leak into the Director.
 */
export interface SanitizeResult {
  /** The cleaned state, still at its saved version (migration runs after). */
  state: Record<string, unknown> & { version: number };
  /** Paths that were dropped or reset, e.g. "director", "sessions[3]". */
  dropped: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const inRange = (v: unknown, lo: number, hi: number): v is number => fin(v) && v >= lo && v <= hi;
const str = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const SKILL_SET = new Set<string>(SKILL_ORDER);
const isSkill = (v: unknown): v is SkillId => typeof v === 'string' && SKILL_SET.has(v);

const SUMMARY_NUMBERS = [
  'shots', 'heads', 'bodies', 'limbs', 'misses', 'eliminations', 'headshotAccuracy', 'hitAccuracy', 'firstShotAccuracy',
  'firstShotHeadshot', 'averageEliminationTime', 'earlyShots', 'brakingSamples', 'averageThresholdDelta', 'brakingConsistency',
  'trackingAccuracy', 'trackingRms',
] as const;

function cleanSummary(v: unknown): SummaryLike | null {
  if (!isObj(v)) return null;
  const out: SummaryLike = {};
  for (const k of SUMMARY_NUMBERS) if (fin(v[k]) && (v[k] as number) >= 0) out[k] = v[k] as number;
  if (Array.isArray(v.reactionTimes)) out.reactionTimes = v.reactionTimes.filter((t): t is number => fin(t) && t > 0 && t < 10).slice(0, 500);
  if (isObj(v.spray)) {
    const s = v.spray, spray: NonNullable<SummaryLike['spray']> = {};
    if (fin(s.count) && s.count >= 0) spray.count = s.count;
    if (fin(s.meanRadius) && s.meanRadius >= 0) spray.meanRadius = s.meanRadius;
    if (s.consistency === null || fin(s.consistency)) spray.consistency = s.consistency as number | null;
    out.spray = spray;
  }
  return out;
}

function cleanSession(v: unknown): CoachSession | null {
  if (!isObj(v) || !str(v.id) || !fin(v.createdAt) || !str(v.mode, 60) || typeof v.weapon !== 'string' || !fin(v.durationSec) || v.durationSec < 0) return null;
  const summary = cleanSummary(v.summary);
  if (!summary) return null;
  const s: CoachSession = { id: v.id, createdAt: v.createdAt, mode: v.mode, weapon: v.weapon.slice(0, 60), durationSec: v.durationSec, summary };
  if (fin(v.firstShots) && v.firstShots >= 0) s.firstShots = v.firstShots;
  if (Array.isArray(v.tags)) s.tags = v.tags.filter((t): t is string => str(t, 60)).slice(0, 20);
  if (str(v.drillId, 60)) s.drillId = v.drillId;
  if (Array.isArray(v.shotPatterns)) {
    const kept = v.shotPatterns.filter((p): p is { id: ShotPatternId; cost: number } =>
      !!p && typeof p === 'object' && SHOT_PATTERN_IDS.includes((p as { id: ShotPatternId }).id) && fin((p as { cost: number }).cost)).slice(0, 4).map((p) => ({ id: p.id, cost: p.cost }));
    if (kept.length || !v.shotPatterns.length) s.shotPatterns = kept;
  }
  return s;
}

function cleanDirector(v: unknown): DirectorState | null {
  if (!isObj(v) || !inRange(v.difficulty, 0, 1) || !inRange(v.targetWinRate, 0.05, 0.95) || !inRange(v.smoothedWinRate, 0, 1) || !fin(v.engagements) || v.engagements < 0) return null;
  return { difficulty: v.difficulty, targetWinRate: v.targetWinRate, smoothedWinRate: v.smoothedWinRate, engagements: Math.floor(v.engagements) };
}

function cleanPlayer(v: unknown, dropped: string[]): PlayerModelState | null {
  if (!isObj(v) || !inRange(v.duelRating, 0, 4000) || !fin(v.duels) || v.duels < 0) return null;
  const skillScores: PlayerModelState['skillScores'] = {};
  if (isObj(v.skillScores)) {
    for (const [k, s] of Object.entries(v.skillScores)) if (isSkill(k) && inRange(s, 0, 100)) skillScores[k] = s;
  } else if (v.skillScores !== undefined) dropped.push('player.skillScores');
  return { duelRating: v.duelRating, duels: Math.floor(v.duels), skillScores };
}

const KINDS = new Set(['warmup', 'focus', 'transfer', 'measure']);

function cleanPlan(v: unknown): ActivePlanState | null {
  if (!isObj(v) || !fin(v.createdAt) || !(v.focus === null || isSkill(v.focus))) return null;
  if (!Array.isArray(v.drillIds) || !Array.isArray(v.kinds) || v.drillIds.length !== v.kinds.length || v.drillIds.length > 12) return null;
  if (!v.drillIds.every((d) => str(d, 60)) || !v.kinds.every((k) => typeof k === 'string' && KINDS.has(k))) return null;
  if (!isObj(v.baseline) || !isObj(v.duels)) return null;
  const baseline: ActivePlanState['baseline'] = {};
  for (const [k, b] of Object.entries(v.baseline)) if (isSkill(k) && fin(b)) baseline[k] = b;
  const d = v.duels;
  if (![d.win, d.loss, d.draw].every((n) => fin(n) && n >= 0)) return null;
  const plan: ActivePlanState = {
    createdAt: v.createdAt, focus: v.focus, drillIds: [...v.drillIds] as string[], kinds: [...v.kinds] as ActivePlanState['kinds'], baseline,
    duels: { win: d.win as number, loss: d.loss as number, draw: d.draw as number },
  };
  const fights = plan.duels.win + plan.duels.loss + plan.duels.draw;
  if (fin(d.expected) && d.expected >= 0 && d.expected <= fights) plan.duels.expected = d.expected;
  if (fin(v.rating) && v.rating > 0 && v.rating < 4000) plan.rating = v.rating;
  return plan;
}

function cleanAssist(v: unknown, dropped: string[]): { usage: Record<string, { value: number; at: number }>; tips: TipState } | null {
  if (!isObj(v)) return null;
  const usage: Record<string, { value: number; at: number }> = {};
  if (isObj(v.usage)) {
    for (const [id, u] of Object.entries(v.usage)) if (str(id, 120) && isObj(u) && fin(u.value) && u.value >= 0 && fin(u.at)) usage[id] = { value: u.value, at: u.at };
  } else dropped.push('assist.usage');
  const tips: TipState = { lastShownAt: null, tips: {} };
  if (isObj(v.tips)) {
    if (fin(v.tips.lastShownAt)) tips.lastShownAt = v.tips.lastShownAt;
    if (isObj(v.tips.tips))
      for (const [id, t] of Object.entries(v.tips.tips))
        if (str(id, 60) && isObj(t) && fin(t.shownAt) && fin(t.dismissals) && t.dismissals >= 0 && typeof t.muted === 'boolean')
          (tips.tips as Record<string, unknown>)[id] = { shownAt: t.shownAt, dismissals: Math.floor(t.dismissals), muted: t.muted };
  } else dropped.push('assist.tips');
  return { usage, tips };
}

function cleanHabits(v: unknown): HabitSnapshot | null {
  if (!isObj(v) || !Array.isArray(v.points)) return null;
  const snap: HabitSnapshot = { points: v.points.filter((p): p is HabitSnapshot['points'][number] => isObj(p) && fin(p.x) && fin(p.y) && fin(p.z) && fin(p.w) && p.w > 0).slice(0, 64) };
  if (Array.isArray(v.delays)) snap.delays = v.delays.filter((d): d is number => inRange(d, 0.3, 10)).slice(-30);
  return snap;
}

function cleanPeeks(v: unknown): PeekPlannerSnapshot | null {
  return isObj(v) ? PeekPlanner.restore(v).snapshot() : null;
}

function cleanMilestones(v: unknown): MilestoneState | null {
  if (!isObj(v) || !isObj(v.levels)) return null;
  const levels: MilestoneState['levels'] = {};
  for (const [k, l] of Object.entries(v.levels)) if (isSkill(k) && Number.isInteger(l) && inRange(l, 0, MILESTONE_STEPS)) levels[k] = l;
  const log: Achievement[] = Array.isArray(v.log)
    ? v.log.filter((a): a is Achievement => isObj(a) && isSkill(a.skill) && Number.isInteger(a.level) && inRange(a.level, 1, MILESTONE_STEPS) && fin(a.value) && str(a.sessionId) && fin(a.at)).slice(-30)
    : [];
  return { levels, log };
}

function cleanDuels(v: unknown): DuelRecord[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((d): d is Obj => isObj(d) && (d.outcome === 'win' || d.outcome === 'loss' || d.outcome === 'draw') && fin(d.at) && inRange(d.difficulty, 0, 1))
    .map((d) => ({ ...cleanDuelDetail(d as never), outcome: d.outcome as DuelRecord['outcome'], at: d.at as number, difficulty: d.difficulty as number }))
    .slice(-60);
}

/** Throws only when the input is not a saved state at all or comes from an unknown version. */
export function sanitizeSnapshot(raw: unknown): SanitizeResult {
  if (!isObj(raw)) throw new Error('Saved AI state is not an object');
  if (raw.version !== 1 && raw.version !== 2) throw new Error(`Unsupported AI state version ${String(raw.version)}`);
  const dropped: string[] = [];
  const state: SanitizeResult['state'] = { version: raw.version };

  state.seed = fin(raw.seed) ? raw.seed : (dropped.push('seed'), 1);
  const sessions: CoachSession[] = [];
  if (Array.isArray(raw.sessions)) {
    const seen = new Set<string>();
    raw.sessions.forEach((s, i) => {
      const c = cleanSession(s);
      if (!c || seen.has(c.id)) dropped.push(`sessions[${i}]`);
      else { seen.add(c.id); sessions.push(c); }
    });
  } else dropped.push('sessions');
  state.sessions = sessions.sort((a, b) => a.createdAt - b.createdAt);

  const player = cleanPlayer(raw.player, dropped);
  if (player) state.player = player; else dropped.push('player');
  const director = cleanDirector(raw.director);
  if (director) state.director = director; else dropped.push('director');

  const optional: [string, (v: unknown) => unknown][] = [
    ['activePlan', cleanPlan], ['assist', (v) => cleanAssist(v, dropped)], ['habits', cleanHabits], ['peeks', cleanPeeks], ['milestones', cleanMilestones], ['duels', cleanDuels],
    ['focus', (v) => (typeof v === 'string' && (SKILL_ORDER as readonly string[]).includes(v) ? v : null)],
  ];
  for (const [key, clean] of optional) {
    if (raw[key] === undefined) continue;
    const c = clean(raw[key]);
    if (c) state[key] = c; else dropped.push(key);
  }
  return { state, dropped };
}

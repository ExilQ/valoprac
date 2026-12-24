import { formatMetric } from '../coach/diagnose.ts';
import { drillById, type Drill, type DrillGoal } from '../coach/drills.ts';
import { nextRungTarget } from '../coach/milestones.ts';
import { SKILLS } from '../coach/skills.ts';
import type { CoachSession, Diagnosis, SkillId } from '../coach/types.ts';
import { blockGoals, type PlanBlock, type TrainingPlan } from './planner.ts';

/**
 * What the integrated AI remembers about the plan the player is working on:
 * which drills, when it started, the estimates it started from (for
 * "improve" goals) and bot fights since. Small and JSON-safe for snapshots.
 */
export interface ActivePlanState {
  createdAt: number;
  focus: SkillId | null;
  drillIds: string[];
  /** Block kinds, parallel to drillIds (a warm-up is only checked for being done). */
  kinds: PlanBlock['kind'][];
  baseline: Partial<Record<SkillId, number>>;
  /**
   * Fights since the plan started. `expected` sums the score each fight would
   * have been expected to give at the player's rating when the plan started
   * (added later; older saves lack it), so the bot goal can tell an improvement
   * from a matchmaker that simply set easy bots.
   */
  duels: { win: number; loss: number; draw: number; expected?: number };
  /** Duel rating when the plan started. */
  rating?: number;
}

export type GoalStatus = 'met' | 'missed' | 'pending';
export type BlockStatus = 'met' | 'missed' | 'in_progress' | 'not_started';

export interface GoalResult {
  goal: DrillGoal;
  status: GoalStatus;
  /** Measured value in display units (rates in %, win rate 0..1), null when nothing was measured. */
  measured: number | null;
  /** Value that counts as success, null when it cannot be set (no baseline). */
  target: number | null;
  /** Evidence collected / needed before the goal is judged. */
  samples: number;
  needed: number;
  /** Korean one-liner. */
  text: string;
}

export interface BlockProgress {
  drillId: string;
  kind: PlanBlock['kind'];
  title: string;
  status: BlockStatus;
  sessions: number;
  goals: GoalResult[];
}

export interface PlanProgress {
  startedAt: number;
  sessions: number;
  engagements: number;
  blocks: BlockProgress[];
  completed: number;
}

export function startPlan(plan: TrainingPlan, diagnosis: Diagnosis): ActivePlanState {
  const baseline: Partial<Record<SkillId, number>> = {};
  for (const e of diagnosis.estimates) if (e.confidence !== 'insufficient') baseline[e.skill] = e.estimate;
  return { createdAt: plan.createdAt, focus: plan.focus, drillIds: plan.blocks.map((b) => b.drill.id), kinds: plan.blocks.map((b) => b.kind), baseline, duels: { win: 0, loss: 0, draw: 0 } };
}

/** A session counts for a drill when tagged with it, or (untagged) when mode and weapon match. */
export function sessionMatchesDrill(session: CoachSession, drill: Drill): boolean {
  if (session.drillId !== undefined) return session.drillId === drill.id;
  if (session.mode !== drill.mode) return false;
  return !drill.settings.weapon || !session.weapon || session.weapon === drill.settings.weapon;
}

interface Measurement { value: number | null; samples: number; enough: boolean }

/** Pools a skill's observations over sessions: rates by trials, values by weight. */
export function measureSkill(skill: SkillId, sessions: readonly CoachSession[]): Measurement {
  const def = SKILLS[skill];
  let successes = 0, trials = 0, weighted = 0, weight = 0, observed = 0;
  for (const s of sessions) {
    const o = def.observe(s);
    if (!o) continue;
    observed++;
    if (o.kind === 'rate') { successes += o.successes; trials += o.trials; } else { weighted += o.value * o.weight; weight += o.weight; }
  }
  if (trials > 0) return { value: (successes / trials) * 100, samples: trials, enough: trials >= def.minSamples };
  if (weight > 0) return { value: weighted / weight, samples: observed, enough: observed >= 1 };
  return { value: null, samples: 0, enough: false };
}

/** One-sided ~95%: how far past (or short of) a rate target the pooled value must be. */
const RATE_Z = 1.645;

const better = (skill: SkillId, value: number, target: number) => (SKILLS[skill].higherIsBetter ? value >= target : value <= target);
const cmp = (skill: SkillId) => (SKILLS[skill].higherIsBetter ? '이상' : '이하');
const volumeOf = (skill: SkillId) => (SKILLS[skill].unit === '%' ? `${SKILLS[skill].label} 표본` : `${SKILLS[skill].label} 세션`);

function evaluateGoal(goal: DrillGoal, sessions: readonly CoachSession[], state: ActivePlanState): GoalResult {
  if (goal.kind === 'botWinRate') {
    const { win, loss, draw } = state.duels, n = win + loss + draw;
    const rate = n ? (win + draw / 2) / n : null;
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    if (n < goal.minEngagements || rate === null)
      return { goal, status: 'pending', measured: rate, target: goal.min, samples: n, needed: goal.minEngagements, text: `봇 교전 ${n}/${goal.minEngagements}회 (승률 목표 ${pct(goal.min)} 이상)` };
    // Ten fights swing ±26%p on luck: the same rule as rate goals. A miss must be
    // short by more than luck; a pass must clear the target and either be what
    // the player's level already predicts or beat that prediction by more than luck.
    const luck = RATE_Z * Math.sqrt((Math.min(0.98, Math.max(0.02, rate)) * (1 - Math.min(0.98, Math.max(0.02, rate)))) / n);
    const predicted = state.duels.expected === undefined ? null : state.duels.expected / n;
    const held = predicted === null || predicted >= goal.min;
    const status: GoalStatus = rate >= goal.min
      ? (held || rate - (predicted ?? 0) > luck || rate - goal.min > luck ? 'met' : 'pending')
      : goal.min - rate > luck ? 'missed' : 'pending';
    const text = `봇 교전 승률 ${pct(rate)} (${n}회, 목표 ${pct(goal.min)} 이상)`;
    return { goal, status, measured: rate, target: goal.min, samples: n, needed: goal.minEngagements,
      text: status === 'pending' ? `${text} · ${n}회로는 아직 운과 구분이 안 돼요` : text };
  }

  const def = SKILLS[goal.skill], m = measureSkill(goal.skill, sessions);
  const fmt = (x: number) => formatMetric(x, def.unit);
  if (goal.kind === 'volume') {
    const status = m.samples >= goal.min ? 'met' : 'pending';
    return { goal, status, measured: m.value, target: goal.min, samples: m.samples, needed: goal.min, text: `${volumeOf(goal.skill)} ${m.samples}/${goal.min}` };
  }

  let target: number | null;
  if (goal.kind === 'reach') target = nextRungTarget(goal.skill, goal.value, state.baseline[goal.skill]);
  else {
    const base = state.baseline[goal.skill];
    const step = base === undefined ? 0 : goal.relative ? Math.abs(base) * goal.by : goal.by;
    target = base === undefined ? null : def.higherIsBetter ? base + step : base - step;
  }
  const needed = def.unit === '%' ? def.minSamples : 1;
  if (target === null)
    return { goal, status: 'pending', measured: m.value, target, samples: m.samples, needed, text: `${def.label}: 시작 기준치가 없어 이번 기록을 다음 계획의 기준으로 씁니다` };
  if (!m.enough || m.value === null)
    return { goal, status: 'pending', measured: m.value, target, samples: m.samples, needed, text: `${def.label}: 목표 ${fmt(target)} ${cmp(goal.skill)} · 기록 ${m.samples}/${needed}` };
  // A rate over a session or two swings by ±10%p on luck alone. It counts as
  // met once it clears the target and that is not luck: the gain over the
  // starting estimate (or the margin over the target) is larger than the luck,
  // or the player was already there. It counts as missed only when short of the
  // target by more than the luck. In between it stays pending.
  if (def.unit === '%') {
    const p = Math.min(0.98, Math.max(0.02, m.value / 100));
    const luck = 100 * RATE_Z * Math.sqrt((p * (1 - p)) / m.samples);
    const sign = def.higherIsBetter ? 1 : -1;
    const ahead = sign * (m.value - target);
    const base = state.baseline[goal.skill];
    const gain = base === undefined ? Infinity : sign * (m.value - base);
    // Already at the target when the plan started (a reach goal): holding it is enough.
    const held = base !== undefined && sign * (base - target) >= 0;
    if (ahead >= 0 ? !(held || gain > luck || ahead > luck) : -ahead <= luck)
    {
      // Luck shrinks with √samples: about how many it takes for today's edge to count, if it holds.
      const edge = ahead >= 0 ? Math.max(gain, ahead) : -ahead;
      const more = edge > 0 ? Math.min(10 * m.samples, Math.ceil(m.samples * (luck / edge) ** 2)) : 10 * m.samples;
      return { goal, status: 'pending', measured: m.value, target, samples: m.samples, needed: Math.max(more, m.samples + 1), text: `${def.label}: ${fmt(m.value)} (목표 ${fmt(target)} ${cmp(goal.skill)}) · 표본 ${m.samples}개로는 아직 운과 구분이 안 돼요(이대로면 약 ${Math.max(more, m.samples + 1)}개에서 판단)` };
    }
  }
  const status = better(goal.skill, m.value, target) ? 'met' : 'missed';
  return { goal, status, measured: m.value, target, samples: m.samples, needed, text: `${def.label}: ${fmt(m.value)} (목표 ${fmt(target)} ${cmp(goal.skill)})` };
}

/**
 * Scores the active plan against sessions recorded since it started. A block
 * is met when every goal is met, missed when every goal was judged and one
 * fell short, and otherwise still in progress (or not started without data).
 */
export function evaluatePlan(state: ActivePlanState, sessions: readonly CoachSession[]): PlanProgress {
  const since = sessions.filter((s) => s.createdAt >= state.createdAt);
  const engagements = state.duels.win + state.duels.loss + state.duels.draw;
  const blocks: BlockProgress[] = [];
  state.drillIds.forEach((id, i) => {
    const drill = drillById(id), kind = state.kinds[i] ?? 'focus';
    if (!drill) return;
    const mine = since.filter((s) => sessionMatchesDrill(s, drill));
    const wanted = blockGoals(kind, drill);
    const goals = wanted.map((g) => evaluateGoal(g, mine, state));
    const usesDuels = wanted.some((g) => g.kind === 'botWinRate');
    const hasData = mine.length > 0 || (usesDuels && engagements > 0);
    const status: BlockStatus = goals.every((g) => g.status === 'met') ? 'met'
      : goals.every((g) => g.status !== 'pending') ? 'missed'
      : hasData ? 'in_progress' : 'not_started';
    blocks.push({ drillId: id, kind, title: drill.title, status, sessions: mine.length, goals });
  });
  return { startedAt: state.createdAt, sessions: since.length, engagements, blocks, completed: blocks.filter((b) => b.status === 'met').length };
}

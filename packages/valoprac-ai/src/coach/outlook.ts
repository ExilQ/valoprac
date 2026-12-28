import { josa } from '../shared/korean.ts';
import { clamp } from '../shared/math.ts';
import { median, robustTrend } from '../shared/stats.ts';
import { adjustedObservations } from './context.ts';
import { estimateSkill, formatMetric } from './diagnose.ts';
import { drillsFor, type Drill } from './drills.ts';
import { SKILL_ORDER, SKILLS } from './skills.ts';
import type { CoachSession, SkillId } from './types.ts';
import { followsLine } from '../shared/stats.ts';

/**
 * Where each skill is heading. Two answers the diagnosis doesn't give:
 * how many sessions to the goal at the pace so far (with a slow case), and
 * whether the skill has stopped moving. A plateau is called only when the
 * data rule out real progress, not merely when a trend is unclear, and it
 * comes with a different drill than the ones the plateau was spent on.
 */
export type OutlookState = 'atGoal' | 'improving' | 'plateau' | 'flat' | 'declining' | 'unknown';

export interface SkillOutlook {
  skill: SkillId;
  state: OutlookState;
  /** Current estimate and goal in display units. */
  estimate: number;
  goal: number;
  /** Sessions in the recent window the trend was measured on. */
  sessions: number;
  /** Change per 10 sessions toward the goal (display units; negative = away). */
  pacePer10: number;
  /** Sessions to the goal at the measured pace, and at the slow end of its 90% interval (null: not reachable at that pace). */
  toGoal: { expected: number; slow: number | null } | null;
  /** When on a plateau: a drill for the skill unlike what the plateau sessions used. */
  switchTo: Pick<Drill, 'id' | 'title' | 'mode'> | null;
  /** Korean one-line summary. */
  headline: string;
}

/**
 * Sessions a forecast may read. The diagnosis judges its trend on the last 12, which is
 * right for "is this skill moving lately" but too few to measure a slow pace: over 12
 * sessions of 120 shots a rate's slope is only known to about ±4 points per 10 sessions,
 * so a player gaining 2–4 points per 10 sessions got no forecast and often a plateau.
 */
const WINDOW = 30;
/** The most recent sessions: the plateau and a pace that changed are judged on these. */
const RECENT = 12;
/** A forecast needs the pace above zero at this one-sided z (95%). */
const Z_FORECAST = 2;
/** A plateau needs this many recent sessions with the measurement. */
const PLATEAU_MIN = 8;
/** …a gap to the goal of at least this share of the range… */
const PLATEAU_GAP = 0.15;
/** …and even the fastest pace the data allow (90% one-sided) would need more than this many sessions to close it. */
const PLATEAU_SESSIONS = 40;
const Z90 = 1.645;
const MAX_SESSIONS = 300;

const MODE_KO: Record<string, string> = { precision: '정밀', braking: '제동', spray: '스프레이', tracking: '추적', free: '자유' };

function series(skill: SkillId, sessions: readonly CoachSession[]) {
  // The same mode- and weapon-adjusted readings the diagnosis uses (context.ts).
  const rows = adjustedObservations(SKILLS[skill], sessions).map(({ session, adjusted: o }) =>
    ({ session, value: o.kind === 'rate' ? (o.successes / o.trials) * 100 : o.value, trials: o.kind === 'rate' ? o.trials : null }));
  return rows.slice(-WINDOW);
}

/** The drill to switch to: same skill, not used during the plateau, preferring another mode than the one used most. */
function switchDrill(skill: SkillId, recent: readonly CoachSession[]): SkillOutlook['switchTo'] {
  const used = new Set(recent.map((s) => s.drillId).filter((id): id is string => !!id));
  const modes = new Map<string, number>();
  for (const s of recent) modes.set(s.mode, (modes.get(s.mode) ?? 0) + 1);
  const usual = [...modes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const candidates = drillsFor(skill).filter((d) => d.level !== 'measure' && !used.has(d.id));
  const pick = candidates.find((d) => d.mode !== usual) ?? candidates.find((d) => d.level === 'advanced') ?? candidates[0];
  return pick ? { id: pick.id, title: pick.title, mode: pick.mode } : null;
}

export function skillOutlook(skill: SkillId, sessions: readonly CoachSession[]): SkillOutlook {
  const def = SKILLS[skill];
  const e = estimateSkill(def, sessions);
  const rows = series(skill, sessions);
  const dir = def.higherIsBetter ? 1 : -1;
  const base = { skill, estimate: e.estimate, goal: def.goal, sessions: rows.length, toGoal: null, switchTo: null } as const;
  const label = def.label;
  const fmt = (v: number) => formatMetric(v, def.unit);

  if (e.confidence === 'insufficient' || !Number.isFinite(e.estimate))
    return { ...base, state: 'unknown', pacePer10: 0, headline: `${josa(label, '은/는')} 아직 기록이 적어서 흐름을 판단하기 일러요.` };
  const atGoal = { state: 'atGoal', pacePer10: 0, headline: `${josa(label, '은/는')} 목표 ${fmt(def.goal)}에 도달했어요.` } as const;
  if (rows.length < 4) {
    if (e.gap <= 0.02) return { ...base, ...atGoal };
    return { ...base, state: 'unknown', pacePer10: 0, headline: `${label}의 흐름은 몇 세션 더 기록되면 볼 수 있어요.` };
  }

  // Same noise floor as the diagnosis: a rate can't be less noisy than binomial sampling.
  const all = rows.map((r) => r.value);
  const trials = rows.flatMap((r) => (r.trials === null ? [] : [r.trials]));
  const p = clamp(median(all) / 100, 0.02, 0.98);
  const minSd = trials.length ? 100 * Math.sqrt((p * (1 - p)) / median(trials)) : 0;
  const fitOf = (part: typeof rows) => {
    const values = part.map((r) => r.value);
    const fit = robustTrend(values.map((_, i) => i), values, minSd);
    return { part, values, fit, pace: dir * fit.slope };
  };
  // The forecast reads every session in the window when the recent ones still follow
  // the line the earlier ones drew; when they don't (the player stopped, or sped up),
  // only the recent ones count, so a pace that changed lately is not averaged away.
  const short = fitOf(rows.slice(-RECENT));
  const { part, values, fit, pace } = rows.length >= RECENT + PLATEAU_MIN && followsLine(all, RECENT, minSd, dir) ? fitOf(rows) : short;
  const pacePer10 = pace * 10;
  // The level now, read off the same trend the pace comes from: the whole-history
  // estimate lags behind a player who has moved, so it would call a reached goal a plateau
  // and stretch the sessions left. Kept within the values read so one outlier can't push it out.
  const fitted = fit.intercept + fit.slope * (values.length - 1);
  const current = clamp(fitted, Math.min(...values), Math.max(...values));
  const range = Math.abs(def.goal - def.floor);
  const gap = range > 0 ? Math.max(0, (dir * (def.goal - current)) / range) : 0;
  const now = { ...base, sessions: part.length, estimate: current } as const;
  if (gap <= 0.02) return { ...now, ...atGoal };
  const remaining = Math.abs(def.goal - current);

  // A forecast is its own question, not the diagnosis's "improving" label: that one also
  // asks for 10% of the range per 10 sessions, which is about display, and left slow but
  // real progress without a forecast.
  if (pace > Z_FORECAST * fit.se) {
    const expected = remaining / pace;
    const slowPace = pace - Z90 * fit.se;
    const slow = slowPace > 0 && remaining / slowPace <= MAX_SESSIONS ? Math.ceil(remaining / slowPace) : null;
    if (expected <= MAX_SESSIONS) {
      const n = Math.max(1, Math.ceil(expected));
      return {
        ...now, state: 'improving', pacePer10, toGoal: { expected: n, slow },
        headline: `${josa(label, '은/는')} 오르는 중이에요. 지금 속도면 목표 ${fmt(def.goal)}까지 약 ${n}세션${slow ? `, 느리게 잡으면 ${slow}세션` : ''}이에요.`,
      };
    }
  }
  if (e.trend === 'declining') {
    const r = short.fit, per10 = dir * r.slope * 10;
    const cur = clamp(r.intercept + r.slope * (short.values.length - 1), Math.min(...short.values), Math.max(...short.values));
    return { ...now, sessions: short.part.length, estimate: cur, state: 'declining', pacePer10: per10, headline: `${josa(label, '이/가')} 최근 ${short.part.length}세션 동안 내려가고 있어요 (10세션당 ${fmt(Math.abs(per10))}).` };
  }

  const fastest = pace + Z90 * fit.se;
  if (part.length >= PLATEAU_MIN && gap >= PLATEAU_GAP && (fastest <= 0 || remaining / fastest > PLATEAU_SESSIONS)) {
    const recent = part.map((r) => r.session);
    const switchTo = switchDrill(skill, recent);
    const tail = switchTo ? ` 같은 연습을 반복하기보다 '${switchTo.title}'(${MODE_KO[switchTo.mode] ?? switchTo.mode} 모드)로 바꿔 보면 좋아요.` : '';
    return {
      ...now, state: 'plateau', pacePer10, switchTo,
      headline: `${josa(label, '이/가')} 최근 ${part.length}세션 동안 ${fmt(current)} 근처에서 멈춰 있어요.${tail}`,
    };
  }
  return { ...now, state: 'flat', pacePer10, headline: `${josa(label, '은/는')} 아직 뚜렷하게 오르지도 내리지도 않았어요.` };
}

/** Every skill's outlook, plateaus first, then declines, then the rest in skill order. */
export function skillOutlooks(sessions: readonly CoachSession[]): SkillOutlook[] {
  const rank: Record<OutlookState, number> = { plateau: 0, declining: 1, improving: 2, flat: 3, atGoal: 4, unknown: 5 };
  return SKILL_ORDER.map((id) => skillOutlook(id, sessions)).sort((a, b) => rank[a.state] - rank[b.state]);
}

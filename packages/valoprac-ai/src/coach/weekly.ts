import { clamp } from '../shared/math.ts';
import { mean, median } from '../shared/stats.ts';
import { formatMetric } from './diagnose.ts';
import type { DuelRecord } from './duels.ts';
import { renderAchievement, type Achievement } from './milestones.ts';
import { adjustedObservations } from './context.ts';
import { SKILL_ORDER, SKILLS, type Observation } from './skills.ts';
import type { CoachSession, SkillId } from './types.ts';

/**
 * "이번 주 어땠어?": what the player did in the last 7 days and what moved,
 * against their own previous four weeks. A skill counts as changed only when
 * both weeks have enough sessions and the medians differ by a meaningful share
 * of the skill's floor–goal range and by clearly more than the player's own
 * session-to-session noise, so one lucky day does not read as progress.
 */
export interface WeeklySummary {
  sessions: number;
  minutes: number;
  activeDays: number;
  /** Consecutive days with practice, ending today or yesterday. */
  streak: number;
  /** Same counts for the 7 days before, for comparison. */
  previous: { sessions: number; minutes: number };
  changes: { skill: SkillId; label: string; now: string; before: string; direction: 'better' | 'worse' }[];
  achievements: Achievement[];
  duels: { wins: number; losses: number; draws: number } | null;
}

const DAY = 86_400_000, WEEK = 7 * DAY;
const MIN_THIS_WEEK = 2, MIN_BEFORE = 3;
const MEANINGFUL = 0.08; // of the floor–goal range
/** The two weeks must also differ by this many standard errors of their difference… */
const CHANGE_Z = 2.5;
/** …widened like a t quantile (Cornish–Fisher) when the spread comes from only a few sessions. */
const threshold = (df: number) => CHANGE_Z + (CHANGE_Z ** 3 + CHANGE_Z) / (4 * df);

interface Point { value: number; trials: number }

/** Each session's observation read in the skill's home mode (context.ts), so a week of other modes is no change. */
function adjusted(skill: SkillId, sessions: readonly CoachSession[]): Map<string, Observation> {
  return new Map(adjustedObservations(SKILLS[skill], sessions).map((r) => [r.session.id, r.adjusted]));
}

function point(skill: SkillId, s: CoachSession, seen: Map<string, Observation>): Point | null {
  const def = SKILLS[skill], o = seen.get(s.id);
  if (!o) return null;
  if (o.kind === 'value') return { value: o.value, trials: 0 };
  return o.trials >= def.minSamples / 2 ? { value: (o.successes / o.trials) * 100, trials: o.trials } : null;
}

/**
 * Pooled session-to-session standard deviation, each window around its own mean.
 * Deliberately not a robust (MAD) estimate: with a handful of sessions MAD runs
 * low and makes ordinary wobble look significant, while an outlier session only
 * makes this one more cautious, which is the safe direction here.
 */
function pooledSd(...windows: (readonly number[])[]): { sd: number; df: number } {
  let ss = 0, df = 0;
  for (const w of windows) {
    if (w.length < 2) continue;
    const m = mean(w);
    ss += w.reduce((t, v) => t + (v - m) ** 2, 0);
    df += w.length - 1;
  }
  return { sd: df ? Math.sqrt(ss / df) : 0, df: Math.max(1, df) };
}

/**
 * Compares this week (a) with the weeks before (b), returning the two figures to
 * show and the z-score of their difference. Values compare medians, with the
 * standard error taken from session-to-session spread within each window (so a
 * real shift doesn't inflate it; √(π/2) turns a mean's SE into a median's). Rates pool their counts, which is far more efficient than a median
 * of noisy per-session rates, and widen binomial noise by any extra
 * day-to-day spread the player shows.
 */
function compare(a: readonly Point[], b: readonly Point[], rate: boolean): { now: number; before: number; z: number; df: number } {
  const { sd: spread, df } = pooledSd(a.map((p) => p.value), b.map((p) => p.value));
  if (!rate) {
    const now = median(a.map((p) => p.value)), before = median(b.map((p) => p.value));
    const se = 1.2533 * spread * Math.sqrt(1 / a.length + 1 / b.length);
    return { now, before, df, z: se > 0 ? (now - before) / se : (now === before ? 0 : Infinity) };
  }
  const pool = (list: readonly Point[]) => {
    const n = list.reduce((t, p) => t + p.trials, 0);
    return { n, rate: list.reduce((t, p) => t + (p.value / 100) * p.trials, 0) / n };
  };
  const pa = pool(a), pb = pool(b);
  const p = clamp((pa.rate * pa.n + pb.rate * pb.n) / (pa.n + pb.n), 0.02, 0.98);
  const perSession = 100 * Math.sqrt((p * (1 - p)) / median([...a, ...b].map((x) => x.trials)));
  const overdispersion = Math.max(1, spread / perSession);
  const se = 100 * overdispersion * Math.sqrt(p * (1 - p) * (1 / pa.n + 1 / pb.n));
  return { now: pa.rate * 100, before: pb.rate * 100, df, z: (pa.rate - pb.rate) * 100 / se };
}

/** Day index in the player's local time (`offsetMinutes` east of UTC, e.g. 540 for KST). */
const dayOf = (t: number, offsetMinutes: number) => Math.floor((t + offsetMinutes * 60_000) / DAY);

export function weeklySummary(
  sessions: readonly CoachSession[], now: number,
  extra: { achievements?: readonly Achievement[]; duels?: readonly DuelRecord[]; utcOffsetMinutes?: number } = {},
): WeeklySummary {
  const offset = extra.utcOffsetMinutes ?? 540;
  const week = sessions.filter((s) => s.createdAt > now - WEEK && s.createdAt <= now);
  const prev = sessions.filter((s) => s.createdAt > now - 2 * WEEK && s.createdAt <= now - WEEK);
  const before = sessions.filter((s) => s.createdAt > now - 5 * WEEK && s.createdAt <= now - WEEK);
  const minutes = (list: readonly CoachSession[]) => Math.round(list.reduce((a, s) => a + s.durationSec, 0) / 60);

  const days = new Set(sessions.filter((s) => s.createdAt <= now).map((s) => dayOf(s.createdAt, offset)));
  const today = dayOf(now, offset);
  let streak = 0;
  for (let d = days.has(today) ? today : today - 1; days.has(d); d--) streak++;

  const changes: WeeklySummary['changes'] = [];
  for (const skill of SKILL_ORDER) {
    const seen = adjusted(skill, sessions.filter((s) => s.createdAt <= now));
    const a = week.map((s) => point(skill, s, seen)).filter((v): v is Point => v !== null);
    const b = before.map((s) => point(skill, s, seen)).filter((v): v is Point => v !== null);
    if (a.length < MIN_THIS_WEEK || b.length < MIN_BEFORE) continue;
    const def = SKILLS[skill], { now: ma, before: mb, z, df } = compare(a, b, a[0]!.trials > 0);
    const delta = (def.higherIsBetter ? ma - mb : mb - ma) / Math.abs(def.goal - def.floor);
    if (Math.abs(delta) < MEANINGFUL || Math.abs(z) < threshold(df)) continue;
    changes.push({ skill, label: def.label, now: formatMetric(ma, def.unit), before: formatMetric(mb, def.unit), direction: delta > 0 ? 'better' : 'worse' });
  }
  changes.sort((x, y) => (x.direction === y.direction ? 0 : x.direction === 'better' ? -1 : 1));

  const fights = (extra.duels ?? []).filter((d) => d.at > now - WEEK && d.at <= now);
  return {
    sessions: week.length, minutes: minutes(week), activeDays: new Set(week.map((s) => dayOf(s.createdAt, offset))).size, streak,
    previous: { sessions: prev.length, minutes: minutes(prev) },
    changes,
    achievements: (extra.achievements ?? []).filter((a) => a.at > now - WEEK && a.at <= now),
    duels: fights.length
      ? { wins: fights.filter((d) => d.outcome === 'win').length, losses: fights.filter((d) => d.outcome === 'loss').length, draws: fights.filter((d) => d.outcome === 'draw').length }
      : null,
  };
}

export function renderWeekly(w: WeeklySummary): string {
  if (!w.sessions) {
    return w.previous.sessions
      ? `이번 주(최근 7일)에는 아직 기록이 없어요. 지난주에는 ${w.previous.sessions}세션, ${w.previous.minutes}분 했어요. 짧은 측정 드릴 하나로 다시 시작해 봐요.`
      : '최근 2주 동안 기록이 없어요. 아무 모드나 한 세션을 하면 주간 요약을 만들어 드릴게요.';
  }
  const vs = w.previous.sessions ? ` (지난주 ${w.previous.sessions}세션, ${w.previous.minutes}분)` : '';
  const lines = [`이번 주(최근 7일): ${w.activeDays}일, ${w.sessions}세션, ${w.minutes}분${vs}.`];
  if (w.streak >= 2) lines.push(`${w.streak}일 연속으로 연습하고 있어요.`);
  const better = w.changes.filter((c) => c.direction === 'better'), worse = w.changes.filter((c) => c.direction === 'worse');
  if (better.length) lines.push(`좋아진 점: ${better.map((c) => `${c.label} ${c.before} → ${c.now}`).join(', ')}`);
  if (worse.length) lines.push(`주춤한 점: ${worse.map((c) => `${c.label} ${c.before} → ${c.now}`).join(', ')}`);
  if (!w.changes.length) lines.push('지난 4주와 비교해 확실히 달라진 기술은 없어요(작은 변화나 기록이 적은 기술은 판단을 보류해요).');
  for (const a of w.achievements) lines.push(`★ ${renderAchievement(a)}`);
  if (w.duels) lines.push(`봇 교전: ${w.duels.wins}승 ${w.duels.losses}패${w.duels.draws ? ` ${w.duels.draws}무` : ''}`);
  lines.push('', '※ 본인의 이전 4주 기록과 비교해서, 평소 세션마다 흔들리는 폭보다 큰 변화만 알려 드려요.');
  return lines.join('\n');
}

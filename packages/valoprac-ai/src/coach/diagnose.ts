import { clamp } from '../shared/math.ts';
import { betaPosterior, followsLine, median, robustTrend, weightedMean } from '../shared/stats.ts';
import type { DuelReview } from './duels.ts';
import { MILESTONE_STEPS, milestoneFor, type Milestone } from './milestones.ts';
import { adjustedObservations } from './context.ts';
import { recurringShotPatterns } from './shots.ts';
import { SKILL_ORDER, SKILLS, tagsToSkills, type SkillDefinition } from './skills.ts';
import type { CoachSession, Confidence, Diagnosis, Evidence, Finding, SkillEstimate, SkillId, Trend } from './types.ts';

const HALF_LIFE_SESSIONS = 10;
const PRIOR_STRENGTH = 10;
const TREND_WINDOW = 12;
/**
 * A steady trend may be read over up to this many sessions, when the recent ones
 * still follow the line the earlier ones drew (followsLine). Twelve sessions of
 * 120 shots can't tell a gain of a few points per 10 sessions from noise.
 */
const TREND_LONG = 30;
const FINDING_GAP = 0.15;
/** A trend must clear the noise: |slope| ≥ TREND_Z standard errors, and ≥ 10% of the range per 10 sessions. */
const TREND_Z = 2;
const STICKY = 0.08;
/**
 * How much a weakness's gap counts toward its priority. Only 'low' is discounted:
 * a step down at 'medium' made a clearly worse but noisier skill (braking, from
 * fewer samples per session) lose to a milder one measured more often. On
 * simulated players (scripts/coach-bench.ts) the right top weakness after 16
 * sessions went from 82% to 93% when 'medium' counted in full.
 */
const CONFIDENCE_WEIGHT: Record<Confidence, number> = { high: 1, medium: 1, low: 0.8, insufficient: 0 };

export function formatMetric(value: number, unit: SkillDefinition['unit']): string {
  if (!Number.isFinite(value)) return '—';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'm') return `${value.toFixed(2)} m`;
  return `${Math.round(value * 1000)} ms`;
}

const CONFIDENCE_KO: Record<Confidence, string> = { high: '높음', medium: '보통', low: '낮음', insufficient: '판단 보류' };
const TREND_KO: Record<Trend, string> = { improving: '개선 중', flat: '정체', declining: '하락 중', unknown: '추세 판단 전' };
export const describeConfidence = (c: Confidence) => CONFIDENCE_KO[c];

export function estimateSkill(def: SkillDefinition, sessions: readonly CoachSession[]): SkillEstimate {
  // Read under the player's usual mix of modes and weapons (context.ts), so a week
  // of harder modes is not mistaken for a drop in skill.
  const obs = adjustedObservations(def, sessions).map((r) => r.adjusted);
  const range = Math.abs(def.goal - def.floor);
  const last = obs.length - 1;
  const recency = obs.map((_, i) => 0.5 ** ((last - i) / HALF_LIFE_SESSIONS));

  let estimate = NaN, low = NaN, high = NaN, samples = 0, effective = 0;
  const perSession: number[] = [], perTrials: number[] = [];
  if (obs.length && obs[0]!.kind === 'rate') {
    let s = 0, n = 0;
    obs.forEach((o, i) => {
      if (o.kind !== 'rate') return;
      s += recency[i]! * o.successes;
      n += recency[i]! * o.trials;
      samples += o.trials;
      perSession.push((o.successes / o.trials) * 100);
      perTrials.push(o.trials);
    });
    const prior = (def.goal + def.floor) / 2 / 100;
    const post = betaPosterior(s, n, prior, PRIOR_STRENGTH);
    estimate = post.estimate * 100; low = post.low * 100; high = post.high * 100;
    effective = n;
  } else if (obs.length) {
    const values: number[] = [], weights: number[] = [];
    obs.forEach((o, i) => {
      if (o.kind !== 'value') return;
      values.push(o.value);
      weights.push(recency[i]! * o.weight);
      perSession.push(o.value);
    });
    const m = weightedMean(values, weights);
    estimate = m.estimate; low = m.low; high = m.high;
    samples = obs.length;
    effective = obs.length;
  }

  let confidence: Confidence = 'insufficient';
  if (effective >= def.minSamples && Number.isFinite(estimate)) {
    const half = Number.isFinite(high - low) ? (high - low) / 2 : Infinity;
    confidence = half < 0.15 * range ? 'high' : half < 0.3 * range ? 'medium' : 'low';
  }

  let recent = perSession.slice(-TREND_WINDOW);
  let trend: Trend = 'unknown', slopePer10 = 0;
  if (recent.length >= 4) {
    // Rates can't be less noisy than binomial sampling, even when sessions happen to tie.
    const trials = perTrials.slice(-TREND_LONG);
    const p = clamp(median(recent) / 100, 0.02, 0.98);
    const minSd = trials.length ? 100 * Math.sqrt((p * (1 - p)) / median(trials)) : 0;
    const long = perSession.slice(-TREND_LONG);
    if (long.length >= TREND_WINDOW + 8 && followsLine(long, TREND_WINDOW, minSd, def.higherIsBetter ? 1 : -1)) recent = long;
    const fit = robustTrend(recent.map((_, i) => i), recent, minSd);
    slopePer10 = fit.slope * 10;
    if (Math.abs(slopePer10) < 0.1 * range || Math.abs(fit.slope) < TREND_Z * fit.se) trend = 'flat';
    else trend = slopePer10 > 0 === def.higherIsBetter ? 'improving' : 'declining';
  }

  const gap = Number.isFinite(estimate)
    ? clamp(def.higherIsBetter ? (def.goal - estimate) / (def.goal - def.floor) : (estimate - def.goal) / (def.floor - def.goal), 0, 1)
    : 1;
  return { skill: def.id, estimate, low, high, samples, sessions: obs.length, confidence, trend, slopePer10, gap, score: Math.round(100 * (1 - gap)) };
}

export interface DiagnoseOptions {
  /** Recurring causes of losses against bots: they raise the matching skill like a Review Lab tag. */
  duels?: DuelReview | null;
  /**
   * The skill the player was last told to work on. It stays first while it is
   * still within STICKY of the top priority, so near-ties between weaknesses
   * don't swap the advice every few sessions on noise alone.
   */
  incumbent?: SkillId | null;
}

export function diagnose(sessions: readonly CoachSession[], now = Date.now(), options: DiagnoseOptions = {}): Diagnosis {
  const estimates = SKILL_ORDER.map((id) => estimateSkill(SKILLS[id], sessions));
  const recentTags = [...sessions].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20).flatMap((s) => s.tags ?? []);
  const tagged = tagsToSkills(recentTags);
  const habits = recurringShotPatterns(sessions);

  const findings: Finding[] = [];
  const strengths: SkillId[] = [];
  const needsData: SkillId[] = [];
  for (const e of estimates) {
    const def = SKILLS[e.skill];
    if (e.confidence === 'insufficient') { needsData.push(e.skill); continue; }
    if (e.gap < FINDING_GAP) { strengths.push(e.skill); continue; }
    const matchedTags = [...new Set(tagged.get(e.skill) ?? [])];
    const duelCause = options.duels?.causes.find((c) => c.skill === e.skill);
    const habit = habits.find((h) => h.skill === e.skill);
    const priority = e.gap * CONFIDENCE_WEIGHT[e.confidence] + Math.min(0.3, 0.15 * matchedTags.length) + (e.trend === 'declining' ? 0.1 : 0)
      + (duelCause ? Math.min(0.2, 0.25 * duelCause.share) : 0) + (habit ? Math.min(0.15, 0.05 * habit.sessions) : 0);
    const evidence: Evidence[] = [
      {
        metric: def.label,
        value: `${formatMetric(e.estimate, def.unit)} (90% 구간 ${formatMetric(e.low, def.unit)}–${formatMetric(e.high, def.unit)})`,
        detail: `목표 ${formatMetric(def.goal, def.unit)} · 세션 ${e.sessions}개${e.samples > e.sessions ? `, 표본 ${e.samples}` : ''} · 신뢰도 ${CONFIDENCE_KO[e.confidence]}`,
      },
    ];
    const step = milestoneEvidence(milestoneFor(e), def);
    if (step) evidence.push(step);
    if (e.trend !== 'unknown')
      evidence.push({ metric: '추세', value: TREND_KO[e.trend], detail: `최근 세션 기준 10세션당 ${formatSigned(e.slopePer10, def.unit)}` });
    if (duelCause)
      evidence.push({ metric: '봇 교전', value: duelCause.label, detail: `진 교전 ${options.duels!.explained}회 중 ${duelCause.count}회` });
    if (habit)
      evidence.push({ metric: '반복되는 실수', value: habit.label, detail: `탄 기록이 있는 최근 세션 ${habit.of}개 중 ${habit.sessions}개에서 나타남` });
    if (matchedTags.length)
      evidence.push({ metric: 'Review Lab 태그', value: matchedTags.join(', '), detail: '실전 리뷰에서 같은 문제가 기록됨' });
    findings.push({
      skill: e.skill, priority, estimate: e, matchedTags, evidence,
      headline: `${def.label}: ${formatMetric(e.estimate, def.unit)} — 목표 ${formatMetric(def.goal, def.unit)}까지 격차 ${Math.round(e.gap * 100)}% (${TREND_KO[e.trend]})`,
    });
  }
  findings.sort((a, b) => b.priority - a.priority);
  const kept = findings.findIndex((f) => f.skill === options.incumbent);
  if (kept > 0 && findings[kept]!.priority >= findings[0]!.priority - STICKY) findings.unshift(...findings.splice(kept, 1));
  strengths.sort((a, b) => estimates.find((e) => e.skill === a)!.gap - estimates.find((e) => e.skill === b)!.gap);
  return { generatedAt: now, sessionsAnalyzed: sessions.length, estimates, findings, needsData, strengths };
}

/** The next rung as one evidence line, e.g. "다음 단계: 35.0% (2/4단계) — 지금보다 4.2%p, 현재 추세면 약 6세션". */
export function milestoneEvidence(m: Milestone | null, def: SkillDefinition): Evidence | null {
  if (!m?.next) return null;
  const value = `${formatMetric(m.next.value, def.unit)} (${m.next.level}/${MILESTONE_STEPS}단계)`;
  if (m.awaitingConfirmation) return { metric: '다음 단계', value, detail: '추정치는 이미 넘었어요. 몇 세션 더 기록되면 확정돼요.' };
  const gap = formatMetric(m.remaining, def.unit);
  const distance = `지금보다 ${def.unit === '%' ? gap.replace('%', '%p') : gap} ${def.higherIsBetter ? '높이면' : '줄이면'} 돼요`;
  return { metric: '다음 단계', value, detail: m.etaSessions ? `${distance}. 현재 추세면 약 ${m.etaSessions}세션 뒤예요.` : `${distance}.` };
}

function formatSigned(v: number, unit: SkillDefinition['unit']): string {
  const s = formatMetric(Math.abs(v), unit);
  return `${v >= 0 ? '+' : '−'}${unit === '%' ? s.replace('%', '%p') : s}`;
}

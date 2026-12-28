import { renderAchievement, type Achievement } from './milestones.ts';
import { median } from '../shared/stats.ts';
import { josa } from '../shared/korean.ts';
import { formatMetric } from './diagnose.ts';
import { SKILL_ORDER, SKILLS } from './skills.ts';
import type { CoachSession, SkillId } from './types.ts';

/** How one session's number compares with the player's own recent sessions. */
export type Standing = 'best' | 'better' | 'usual' | 'worse' | 'worst' | 'first';

export interface MetricExplanation {
  skill: SkillId;
  label: string;
  /** This session's value in display units, and formatted. */
  raw: number;
  value: string;
  /** Median of the comparable recent sessions, formatted; null without history. */
  usual: string | null;
  /** Share of recent sessions this one beat (0..1), direction-aware; null without history. */
  beat: number | null;
  /** 1 = best of the compared sessions (this one included); null without history. */
  rank: number | null;
  /** Number of sessions in the comparison, this one included. */
  of: number;
  /**
   * Which earlier sessions the comparison used: the same mode and weapon when there are
   * enough of them, else the same mode. Null without a comparison.
   */
  compared: 'modeWeapon' | 'mode' | null;
  standing: Standing;
  /** Plain-Korean meaning of the number. */
  meaning: string;
  reference: string;
  /** Set when the session has too little data for the number to be steady. */
  caution?: string;
}

export interface SessionExplanation {
  headline: string;
  metrics: MetricExplanation[];
  /** Milestone rungs this session confirmed (filled by the integrated AI). */
  achievements?: Achievement[];
}

/** Definitions in the words of VALOPRAC's own help. */
const MEANING: Record<SkillId, string> = {
  headshot: '쏜 총알 중 머리에 맞은 비율이에요.',
  firstShot: '표적마다 첫 발이 머리에 맞은 비율이에요.',
  braking: '속도가 정확 사격 기준 아래로 떨어지기 전에 쏜 비율이에요. 낮을수록 좋아요.',
  spray: '연사한 탄착의 평균 반경이에요. 작을수록 좋아요.',
  tracking: '움직이는 표적의 머리를 따라간 비율이에요.',
  reaction: '표적이 방향을 바꾼 뒤 다시 머리를 잡기까지 걸린 시간(중앙값)이에요. 짧을수록 좋아요.',
};

const RECENT = 20;
/** One-sided ~95%: a rate counts as better or worse than usual only past this many standard errors. */
const RATE_Z = 1.645;
const MIN_HISTORY = 3;

function valueOf(skill: SkillId, s: CoachSession): { value: number; trials: number | null } | null {
  const o = SKILLS[skill].observe(s);
  if (!o) return null;
  return o.kind === 'rate' ? { value: (o.successes / o.trials) * 100, trials: o.trials } : { value: o.value, trials: null };
}

function standingOf(beat: number): Standing {
  if (beat >= 0.9) return 'best';
  if (beat >= 0.65) return 'better';
  if (beat <= 0.1) return 'worst';
  if (beat <= 0.35) return 'worse';
  return 'usual';
}

/**
 * Explains a finished session for the results screen: what each number
 * means, and how it compares with the player's own last 20 sessions that
 * measured the same thing in the same mode (a rank, so one odd session cannot
 * skew it). Modes are never mixed: a spray session lands far fewer head hits
 * than a precision one at the same skill, so against all modes every spray
 * session read as "worse than usual" and every precision one as "better".
 * The same weapon is preferred when there are enough sessions with it.
 */
export function explainSession(session: CoachSession, history: readonly CoachSession[]): SessionExplanation {
  const before = history.filter((h) => h.id !== session.id && h.createdAt <= session.createdAt).sort((a, b) => b.createdAt - a.createdAt);
  const metrics: MetricExplanation[] = [];
  for (const skill of SKILL_ORDER) {
    const def = SKILLS[skill];
    const now = valueOf(skill, session);
    if (!now) continue;
    const sameMode = before.filter((h) => h.mode === session.mode);
    const pastOf = (list: readonly CoachSession[]) => list.map((h) => valueOf(skill, h)?.value).filter((v): v is number => v !== undefined).slice(0, RECENT);
    const sameWeapon = pastOf(sameMode.filter((h) => h.weapon === session.weapon));
    const compared = sameWeapon.length >= MIN_HISTORY ? 'modeWeapon' : 'mode';
    const past = compared === 'modeWeapon' ? sameWeapon : pastOf(sameMode);
    const m: MetricExplanation = {
      skill, label: def.label, raw: now.value, value: formatMetric(now.value, def.unit), usual: null, beat: null, rank: null, of: 1, compared: null, standing: 'first',
      meaning: MEANING[skill], reference: `훈련장 참고 목표 ${formatMetric(def.goal, def.unit)}`,
    };
    if (past.length >= MIN_HISTORY) {
      const better = (a: number, b: number) => (def.higherIsBetter ? a > b : a < b);
      // Ties count half, so an unchanged number sits in the middle.
      const beat = past.reduce((n, v) => n + (better(now.value, v) ? 1 : v === now.value ? 0.5 : 0), 0) / past.length;
      m.beat = beat;
      m.usual = formatMetric(median(past), def.unit);
      m.rank = 1 + past.filter((v) => better(v, now.value)).length;
      m.of = past.length + 1;
      m.compared = compared;
      // Same as usual when it rounds to the usual value, whatever the rank says, and for a
      // rate when the gap to the usual value is within this session's own sampling noise:
      // 90 shots swing a headshot rate by about ±5%p, so a rank alone calls noise a change.
      const usual = median(past);
      const p = Math.min(0.98, Math.max(0.02, usual / 100));
      const noise = now.trials === null ? 0 : RATE_Z * 100 * Math.sqrt((p * (1 - p)) / now.trials);
      m.standing = m.usual === m.value || Math.abs(now.value - usual) < noise ? 'usual' : standingOf(beat);
    }
    if (now.trials !== null && now.trials < def.minSamples / 2) m.caution = `표본 ${now.trials}개라 한 세션 값은 크게 흔들릴 수 있어요.`;
    metrics.push(m);
  }
  return { headline: headlineFor(metrics), metrics };
}

function headlineFor(metrics: readonly MetricExplanation[]): string {
  if (!metrics.length) return '이번 세션에는 분석할 수 있는 기록이 없어요.';
  const compared = metrics.filter((m) => m.beat !== null && !m.caution);
  if (!compared.length) return '아직 비교할 기록이 적어요. 같은 모드를 몇 번 더 하면 평소와 비교해 드릴게요.';
  const up = (m: MetricExplanation) => m.standing === 'best' || m.standing === 'better';
  const down = (m: MetricExplanation) => m.standing === 'worst' || m.standing === 'worse';
  // Pick the best among the metrics that went up and the weakest among those that went
  // down. Ranking all compared metrics by beat alone let a tied metric that was within
  // noise ('usual') stand in for a real drop, and hid it.
  const best = compared.filter(up).sort((a, b) => b.beat! - a.beat!)[0];
  const worst = compared.filter(down).sort((a, b) => a.beat! - b.beat!)[0];
  const parts: string[] = [];
  if (best) parts.push(`${josa(best.label, '이/가')} 평소(${best.usual})보다 좋았어요(${best.value}).`);
  // The weakest one is named whenever it went down, also when it is the only metric
  // compared or every metric went down (before, that read "대체로 평소 수준이었어요").
  if (worst) parts.push(`${josa(worst.label, '은/는')} 평소(${worst.usual})보다 아쉬웠어요(${worst.value}).`);
  return parts.length ? parts.join(' ') : '대체로 평소 수준이었어요.';
}

const STANDING_KO: Record<Standing, string> = { best: '최근 최고 수준', better: '평소보다 좋음', usual: '평소 수준', worse: '평소보다 아쉬움', worst: '최근 가장 낮음', first: '비교 기록 없음' };

export function renderSessionExplanation(e: SessionExplanation): string {
  const lines = [e.headline, ''];
  if (e.achievements?.length) lines.push(...e.achievements.map((a) => `★ ${renderAchievement(a)}`), '');
  for (const m of e.metrics) {
    const vs = m.usual ? ` — ${STANDING_KO[m.standing]} (같은 모드 평소 ${m.usual}, 최근 ${m.of}세션 중 ${m.rank}위)` : ` — ${STANDING_KO[m.standing]}`;
    lines.push(`· ${m.label} ${m.value}${vs}`);
    lines.push(`  ${m.meaning} ${m.reference}.${m.caution ? ` ${m.caution}` : ''}`);
  }
  lines.push('', '※ 평소 값은 같은 모드(가능하면 같은 총)로 같은 지표를 기록한 최근 세션들의 중앙값이에요. 목표치는 훈련장 내부 참고치예요.');
  return lines.join('\n');
}

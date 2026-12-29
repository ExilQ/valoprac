import { median } from '../shared/stats.ts';
import type { CoachSession, SkillId } from './types.ts';

/** One session's contribution to a skill metric. */
export type Observation =
  | { kind: 'rate'; successes: number; trials: number }
  | { kind: 'value'; value: number; weight: number };

export interface SkillDefinition {
  id: SkillId;
  label: string;
  unit: '%' | 'm' | 's';
  /** true when a larger raw metric is better. */
  higherIsBetter: boolean;
  /** Provisional trainer references in display units. */
  goal: number;
  floor: number;
  /** Minimum effective samples before diagnosing. */
  minSamples: number;
  /**
   * The mode the skill's measuring drill runs in. Readings from other modes are
   * shifted to what they would be here (context.ts), so the estimate and goal
   * mean the same thing whatever the player practised lately.
   */
  home?: string;
  observe(session: CoachSession): Observation | null;
  /** Review Lab tag keywords (lower-case, Korean and English) that point at this skill. */
  tagKeywords: string[];
}

const pct = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? undefined : n);

export const SKILLS: Record<SkillId, SkillDefinition> = {
  headshot: {
    id: 'headshot', label: '헤드샷 정밀도', unit: '%', higherIsBetter: true, goal: 55, floor: 15, minSamples: 40, home: 'precision',
    observe: (s) => {
      const shots = s.summary.shots ?? 0;
      const heads = s.summary.heads ?? (pct(s.summary.headshotAccuracy) !== undefined ? Math.round((s.summary.headshotAccuracy! / 100) * shots) : undefined);
      return shots > 0 && heads !== undefined ? { kind: 'rate', successes: heads, trials: shots } : null;
    },
    tagKeywords: ['headshot', '헤드', '머리', 'aim', '에임', '조준'],
  },
  firstShot: {
    id: 'firstShot', label: '첫 발 정확도', unit: '%', higherIsBetter: true, goal: 50, floor: 10, minSamples: 15, home: 'precision',
    observe: (s) => {
      const rate = pct(s.summary.firstShotHeadshot);
      // The first-shot count is only known from the raw log; otherwise each
      // elimination is the end of at least one first-shot attempt.
      const trials = s.firstShots ?? s.summary.eliminations ?? 0;
      return rate !== undefined && trials > 0 ? { kind: 'rate', successes: Math.round((rate / 100) * trials), trials } : null;
    },
    tagKeywords: ['first', 'first-shot', '첫발', '첫 발', '선제', 'whiff', '헛방'],
  },
  braking: {
    id: 'braking', label: '제동 후 사격 타이밍', unit: '%', higherIsBetter: false, goal: 10, floor: 60, minSamples: 20, home: 'braking',
    observe: (s) => {
      const n = s.summary.brakingSamples ?? 0;
      return n > 0 && s.summary.earlyShots !== undefined ? { kind: 'rate', successes: s.summary.earlyShots, trials: n } : null;
    },
    tagKeywords: ['counter', 'strafe', 'moving', 'run', '카운터', '스트레이프', '무빙', '이동 사격', '뛰면서', '제동'],
  },
  spray: {
    id: 'spray', label: '반동(스프레이) 제어', unit: 'm', higherIsBetter: false, goal: 0.35, floor: 1.2, minSamples: 2,
    observe: (s) => {
      const r = s.summary.spray?.meanRadius, count = s.summary.spray?.count ?? 0;
      return r !== undefined && count >= 5 ? { kind: 'value', value: r, weight: Math.min(1, count / 30) } : null;
    },
    tagKeywords: ['spray', 'recoil', '스프레이', '반동', '연사'],
  },
  tracking: {
    id: 'tracking', label: '이동 표적 추적', unit: '%', higherIsBetter: true, goal: 45, floor: 10, minSamples: 2,
    observe: (s) => {
      const t = pct(s.summary.trackingAccuracy);
      return t !== undefined && (s.mode === 'tracking' || t > 0) ? { kind: 'value', value: t, weight: Math.min(1, s.durationSec / 60) } : null;
    },
    tagKeywords: ['tracking', 'track', '추적', '트래킹'],
  },
  reaction: {
    id: 'reaction', label: '방향 전환 반응', unit: 's', higherIsBetter: false, goal: 0.3, floor: 0.6, minSamples: 2,
    observe: (s) => {
      const rts = (s.summary.reactionTimes ?? []).filter((x) => Number.isFinite(x) && x > 0 && x < 2);
      return rts.length >= 3 ? { kind: 'value', value: median(rts), weight: Math.min(1, rts.length / 20) } : null;
    },
    tagKeywords: ['reaction', 'react', 'slow', '반응', '늦', '느림'],
  },
};

export const SKILL_ORDER: SkillId[] = ['headshot', 'firstShot', 'braking', 'spray', 'tracking', 'reaction'];

/** Review Lab tags describing exposure/positioning map to the peek-related skills. */
export const TAG_ALIASES: Record<string, SkillId[]> = {
  overexposure: ['braking', 'firstShot'],
  과노출: ['braking', 'firstShot'],
  peek: ['braking', 'firstShot'],
  피킹: ['braking', 'firstShot'],
};

export function tagsToSkills(tags: readonly string[]): Map<SkillId, string[]> {
  const out = new Map<SkillId, string[]>();
  for (const raw of tags) {
    const tag = raw.trim().toLowerCase();
    if (!tag) continue;
    const hits = new Set<SkillId>(TAG_ALIASES[tag] ?? []);
    for (const id of SKILL_ORDER) if (SKILLS[id].tagKeywords.some((k) => tag.includes(k))) hits.add(id);
    for (const id of hits) out.set(id, [...(out.get(id) ?? []), raw]);
  }
  return out;
}

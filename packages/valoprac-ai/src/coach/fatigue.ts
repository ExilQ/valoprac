import { median } from '../shared/stats.ts';
import { formatMetric } from './diagnose.ts';
import { adjustedObservations } from './context.ts';
import { SKILL_ORDER, SKILLS, type Observation } from './skills.ts';
import type { CoachSession, SkillId } from './types.ts';

/**
 * Notices a practice block that is going downhill: several sessions in one
 * sitting whose last results fall well below both the start of the sitting
 * and the player's own usual level. Compared only with the player's own
 * history (robust z-scores against sessions before the sitting), never with
 * other players, and it says nothing about why: tiredness, frustration or a
 * harder drill all look alike here.
 */
export interface FatigueSignal {
  /** Minutes since the sitting started. */
  minutes: number;
  sessions: number;
  /** Robust z drop from the first half of the sitting to its last two sessions. */
  drop: number;
  /** Skills whose last two sessions sit below the player's usual level. */
  skills: { skill: SkillId; label: string; recent: string; usual: string }[];
}

export interface FatigueOptions {
  /** Gap that ends a sitting. */
  gapMs?: number;
  minSessions?: number;
  minMinutes?: number;
  /** Required fall in robust z (first half → last two). */
  minDrop?: number;
  /** The last two sessions must average at or below this robust z (below usual). */
  maxLate?: number;
  /** Sessions at the end of the sitting that must all be below its start. */
  tail?: number;
}

const MIN = 60_000;
const BASELINE = 40;      // earlier sessions used as "usual"
const MIN_BASELINE = 3;   // per skill
const SCALE_FLOOR = 0.05; // of the skill's floor–goal range, so a very steady player is not flagged by noise

/** A skill's observations by session, read in its home mode (context.ts): a sitting that moves from precision to spray is not a slump. */
type Seen = Map<SkillId, Map<string, Observation>>;
function value(skill: SkillId, s: CoachSession, seen: Seen): number | null {
  const def = SKILLS[skill], o = seen.get(skill)?.get(s.id);
  if (!o) return null;
  if (o.kind === 'value') return o.value;
  return o.trials >= def.minSamples / 2 ? (o.successes / o.trials) * 100 : null;
}

export function detectFatigue(sessions: readonly CoachSession[], now: number, options: FatigueOptions = {}): FatigueSignal | null {
  const gap = options.gapMs ?? 20 * MIN;
  const ordered = [...sessions].sort((a, b) => a.createdAt - b.createdAt);
  const last = ordered.at(-1);
  if (!last || now - last.createdAt > gap) return null;

  let start = ordered.length - 1;
  while (start > 0 && ordered[start]!.createdAt - ordered[start - 1]!.createdAt <= gap) start--;
  const sitting = ordered.slice(start), before = ordered.slice(Math.max(0, start - BASELINE), start);
  const first = sitting[0]!;
  const window = [...before, ...sitting];
  const seen: Seen = new Map(SKILL_ORDER.map((k) => [k, new Map(adjustedObservations(SKILLS[k], window).map((r) => [r.session.id, r.adjusted]))]));
  const minutes = (last.createdAt - first.createdAt) / MIN + first.durationSec / 60;
  if (sitting.length < (options.minSessions ?? 4) || minutes < (options.minMinutes ?? 20)) return null;

  // Per-skill baseline: median and MAD-based scale of the player's earlier sessions.
  const base = new Map<SkillId, { usual: number; scale: number }>();
  for (const skill of SKILL_ORDER) {
    const vals = before.map((s) => value(skill, s, seen)).filter((v): v is number => v !== null);
    if (vals.length < MIN_BASELINE) continue;
    const usual = median(vals), def = SKILLS[skill];
    const mad = median(vals.map((v) => Math.abs(v - usual))) * 1.4826;
    base.set(skill, { usual, scale: Math.max(mad, SCALE_FLOOR * Math.abs(def.goal - def.floor)) });
  }
  if (!base.size) return null;

  const z = (skill: SkillId, v: number) => {
    const b = base.get(skill)!, dir = SKILLS[skill].higherIsBetter ? 1 : -1;
    return (dir * (v - b.usual)) / b.scale;
  };
  const scored = sitting
    .map((s) => {
      const zs = [...base.keys()].map((k) => { const v = value(k, s, seen); return v === null ? null : z(k, v); }).filter((x): x is number => x !== null);
      return zs.length ? { session: s, score: zs.reduce((a, b) => a + b, 0) / zs.length } : null;
    })
    .filter((x): x is { session: CoachSession; score: number } => x !== null);
  if (scored.length < (options.minSessions ?? 4)) return null;

  const half = scored.slice(0, Math.ceil(scored.length / 2));
  const tail = scored.slice(-(options.tail ?? 2));
  const early = half.reduce((a, b) => a + b.score, 0) / half.length;
  const late = tail.reduce((a, b) => a + b.score, 0) / tail.length;
  const drop = early - late;
  if (drop < (options.minDrop ?? 1.5) || late > (options.maxLate ?? -0.75) || !tail.every((t) => t.score < early)) return null;

  const skills: FatigueSignal['skills'] = [];
  for (const skill of base.keys()) {
    const vals = tail.map((t) => value(skill, t.session, seen)).filter((v): v is number => v !== null);
    if (!vals.length) continue;
    const recent = vals.reduce((a, b) => a + b, 0) / vals.length;
    if (z(skill, recent) < -0.5) {
      const def = SKILLS[skill];
      skills.push({ skill, label: def.label, recent: formatMetric(recent, def.unit), usual: formatMetric(base.get(skill)!.usual, def.unit) });
    }
  }
  return { minutes: Math.round(minutes), sessions: sitting.length, drop: Math.round(drop * 100) / 100, skills };
}

export function renderFatigue(f: FatigueSignal): string {
  const which = f.skills[0] ? ` (${f.skills[0].label} ${f.skills[0].recent}, 평소 ${f.skills[0].usual})` : '';
  return `${f.minutes}분 동안 ${f.sessions}세션을 했는데 마지막 기록이 평소보다 내려갔어요${which}. 5–10분 쉬었다가 하면 보통 다시 올라와요.`;
}

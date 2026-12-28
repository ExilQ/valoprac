import type { Observation, SkillDefinition } from './skills.ts';
import type { CoachSession } from './types.ts';

/**
 * Practice conditions change what a number means. VALOPRAC records headshot and
 * first-shot rates in every mode, and a spray or tracking session lands far fewer
 * head hits than a precision one at the same skill. Pooled as they are, a week of
 * spray drills reads as a drop in headshot skill, and a precision drill reads as
 * progress against a baseline that included spray.
 *
 * `adjustedObservations` fits each player's own mode and weapon offsets
 *
 *   x = level + slope·time + mode offset + weapon offset + noise
 *
 * (x on the logit scale for rates, in display units for values) and returns each
 * observation as it would read in the skill's home mode, the mode its measuring
 * drill runs in (or under the player's usual mix when the skill has none). A fixed
 * reference keeps the number steady when the mix changes.
 *
 * Offsets shrink toward 0 by how much the contexts really differ beyond sampling
 * noise (empirical Bayes for rates, CONTEXT_PRIOR sessions' weight for values), so
 * contexts that differ by chance stay together and a home mode seen once or twice
 * falls back toward the mix. The time slope is fitted alongside, so a player who
 * moves to harder modes while improving keeps the improvement instead of having it
 * folded into the mode offset. With one context the observations come back unchanged.
 */

/** Value skills: weight, in typical sessions, that pulls a context's offset toward 0 (rates shrink by their own spread). */
export const CONTEXT_PRIOR = 1;
const ROUNDS = 25;

export interface ContextFit {
  /** Offsets by mode and by weapon, in the fitted scale (logit for rates). */
  mode: Record<string, number>;
  weapon: Record<string, number>;
  scale: 'logit' | 'value';
}

export interface AdjustedRow {
  session: CoachSession;
  /** The observation as recorded. */
  raw: Observation;
  /** The same observation in the skill's home mode (or the player's usual mix) and usual weapons. */
  adjusted: Observation;
}

const logit = (p: number) => Math.log(p / (1 - p));
const expit = (x: number) => 1 / (1 + Math.exp(-x));
const weaponOf = (s: CoachSession) => s.weapon || '?';

function rateValue(o: Extract<Observation, { kind: 'rate' }>): number {
  const half = 0.5 / o.trials;
  return logit(Math.min(1 - half, Math.max(half, o.successes / o.trials)));
}

/** Fits the offsets; null when the rows span a single mode and a single weapon. */
export function fitContexts(rows: readonly { session: CoachSession; raw: Observation }[]): ContextFit | null {
  if (rows.length < 2) return null;
  const modes = new Set(rows.map((r) => r.session.mode)), weapons = new Set(rows.map((r) => weaponOf(r.session)));
  if (modes.size < 2 && weapons.size < 2) return null;
  const scale = rows[0]!.raw.kind === 'rate' ? 'logit' : 'value';
  const x = rows.map((r) => (r.raw.kind === 'rate' ? rateValue(r.raw) : r.raw.value));
  // Rates weigh by their inverse sampling variance on the logit scale, n·p(1−p); values by their own
  // weight scaled so a typical session weighs 1.
  let w: number[], prior = CONTEXT_PRIOR;
  if (scale === 'logit') {
    const rate = rows.reduce((a, r) => a + (r.raw as { successes: number }).successes, 0) / rows.reduce((a, r) => a + (r.raw as { trials: number }).trials, 0);
    const p = Math.min(0.95, Math.max(0.05, rate));
    w = rows.map((r) => (r.raw as { trials: number }).trials * p * (1 - p));
  } else {
    const w0 = rows.map((r) => (r.raw as { weight: number }).weight);
    const typical = [...w0].sort((a, b) => a - b)[Math.floor(w0.length / 2)]! || 1;
    w = w0.map((v) => v / typical);
  }
  const W = w.reduce((a, b) => a + b, 0);
  const t = rows.map((_, i) => i);
  const tMean = t.reduce((a, v, i) => a + v * w[i]!, 0) / W;
  const tc = t.map((v) => v - tMean);
  const txx = tc.reduce((a, v, i) => a + w[i]! * v * v, 0);

  const mode: Record<string, number> = {}, weapon: Record<string, number> = {};
  for (const m of modes) mode[m] = 0;
  for (const g of weapons) weapon[g] = 0;
  let level = 0, slope = 0;
  const fitFactor = (offsets: Record<string, number>, keyOf: (i: number) => string, others: (i: number) => number) => {
    const num: Record<string, number> = {}, den: Record<string, number> = {};
    rows.forEach((_, i) => {
      const k = keyOf(i);
      num[k] = (num[k] ?? 0) + w[i]! * (x[i]! - others(i));
      den[k] = (den[k] ?? 0) + w[i]!;
    });
    let shrink = prior;
    if (scale === 'logit') {
      // Empirical Bayes: how far apart this player's contexts really are beyond sampling noise
      // (the spread of the raw offsets less their own variance, 1/weight). Contexts that differ by
      // no more than chance get offset 0; clearly different ones keep nearly their full offset.
      const keys = Object.keys(offsets), raw = keys.map((k) => num[k]! / den[k]!);
      const centre = keys.reduce((a, k, j) => a + den[k]! * raw[j]!, 0) / keys.reduce((a, k) => a + den[k]!, 0);
      const spread = keys.reduce((a, k, j) => { const d = raw[j]! - centre; return a + d * d - 1 / den[k]!; }, 0) / Math.max(1, keys.length - 1);
      shrink = spread > 1e-6 ? 1 / spread : Infinity;
    }
    for (const k of Object.keys(offsets)) offsets[k] = Number.isFinite(shrink) ? num[k]! / (den[k]! + shrink) : 0;
    // Centred on the player's own mix: the usual week reads the same before and after.
    const centre = rows.reduce((a, _, i) => a + w[i]! * offsets[keyOf(i)]!, 0) / W;
    for (const k of Object.keys(offsets)) offsets[k]! -= centre;
  };
  const modeKey = (i: number) => rows[i]!.session.mode, weaponKey = (i: number) => weaponOf(rows[i]!.session);
  for (let round = 0; round < ROUNDS; round++) {
    level = rows.reduce((a, _, i) => a + w[i]! * (x[i]! - slope * tc[i]! - mode[modeKey(i)]! - weapon[weaponKey(i)]!), 0) / W;
    slope = txx > 0 ? rows.reduce((a, _, i) => a + w[i]! * tc[i]! * (x[i]! - level - mode[modeKey(i)]! - weapon[weaponKey(i)]!), 0) / txx : 0;
    if (modes.size > 1) fitFactor(mode, modeKey, (i) => level + slope * tc[i]! + weapon[weaponKey(i)]!);
    if (weapons.size > 1) fitFactor(weapon, weaponKey, (i) => level + slope * tc[i]! + mode[modeKey(i)]!);
  }
  return { mode, weapon, scale };
}

/** The offset the fit gives this session's mode and weapon (0 for a context it has not seen). */
export function offsetOf(fit: ContextFit | null, session: CoachSession): number {
  return fit ? (fit.mode[session.mode] ?? 0) + (fit.weapon[weaponOf(session)] ?? 0) : 0;
}

/** Moves one observation by -offset on the fit's scale. */
export function shift(o: Observation, offset: number): Observation {
  if (!offset) return o;
  if (o.kind === 'value') return { ...o, value: o.value - offset };
  return { ...o, successes: o.trials * expit(rateValue(o) - offset) };
}

/** Sessions in time order with the skill's observation, raw and read in the skill's home mode. */
export function adjustedObservations(def: SkillDefinition, sessions: readonly CoachSession[]): AdjustedRow[] {
  const rows = [...sessions].sort((a, b) => a.createdAt - b.createdAt)
    .flatMap((session) => { const raw = def.observe(session); return raw ? [{ session, raw }] : []; });
  const fit = fitContexts(rows);
  const home = fit && def.home !== undefined ? fit.mode[def.home] ?? 0 : 0;
  return rows.map((r) => ({ ...r, adjusted: shift(r.raw, offsetOf(fit, r.session) - home) }));
}

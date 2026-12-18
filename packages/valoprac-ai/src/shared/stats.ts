export const sum = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
export const mean = (v: readonly number[]) => (v.length ? sum(v) / v.length : NaN);

export function quantile(values: readonly number[], q: number): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}
export const median = (v: readonly number[]) => quantile(v, 0.5);

export interface Interval { estimate: number; low: number; high: number }

/**
 * Beta-binomial posterior for a rate with an informative prior.
 * Returns the posterior mean and a normal-approximation 90% interval, clipped to [0,1].
 */
export function betaPosterior(successes: number, trials: number, priorMean: number, priorStrength: number): Interval {
  const a = priorMean * priorStrength + successes;
  const b = (1 - priorMean) * priorStrength + Math.max(0, trials - successes);
  const m = a / (a + b);
  const sd = Math.sqrt((a * b) / ((a + b) ** 2 * (a + b + 1)));
  return { estimate: m, low: Math.max(0, m - 1.645 * sd), high: Math.min(1, m + 1.645 * sd) };
}

/** Weighted mean with a standard error using the effective sample size (Kish). */
export function weightedMean(values: readonly number[], weights: readonly number[]): Interval & { effectiveN: number } {
  const w = sum(weights);
  if (!values.length || w <= 0) return { estimate: NaN, low: NaN, high: NaN, effectiveN: 0 };
  const m = sum(values.map((v, i) => v * weights[i]!)) / w;
  const variance = sum(values.map((v, i) => weights[i]! * (v - m) ** 2)) / w;
  const effectiveN = w ** 2 / sum(weights.map((x) => x * x));
  const se = effectiveN > 1 ? Math.sqrt(variance / (effectiveN - 1)) : Infinity;
  return { estimate: m, low: m - 1.645 * se, high: m + 1.645 * se, effectiveN };
}

/** Theil–Sen slope: median of pairwise slopes, robust to outlier sessions. */
export function theilSenSlope(xs: readonly number[], ys: readonly number[]): number {
  const slopes: number[] = [];
  for (let i = 0; i < xs.length; i++)
    for (let j = i + 1; j < xs.length; j++)
      if (xs[j] !== xs[i]) slopes.push((ys[j]! - ys[i]!) / (xs[j]! - xs[i]!));
  return slopes.length ? median(slopes) : 0;
}

/**
 * Theil–Sen slope with a standard error: residual spread from the fitted line,
 * divided by the spread of x, inflated slightly for the estimator's ~90%
 * efficiency. The residual spread is the plain RMS (n − 2 degrees of freedom),
 * not MAD: over a dozen sessions MAD runs low and calls wobble a trend, while an
 * outlier only makes this more cautious. `minSd` floors it, e.g. at the
 * sampling noise a rate can't escape even when per-session values tie.
 */
export function robustTrend(xs: readonly number[], ys: readonly number[], minSd = 0): { slope: number; se: number; intercept: number } {
  const slope = theilSenSlope(xs, ys);
  const n = xs.length;
  const intercept = n ? median(ys.map((y, i) => y - slope * xs[i]!)) : NaN;
  if (n < 3) return { slope, se: Infinity, intercept };
  const rss = sum(ys.map((y, i) => (y - intercept - slope * xs[i]!) ** 2));
  const sd = Math.max(minSd, Math.sqrt(rss / (n - 2)));
  const mx = mean(xs);
  const sxx = sum(xs.map((x) => (x - mx) ** 2));
  return { slope, se: sxx > 0 ? (1.05 * sd) / Math.sqrt(sxx) : Infinity, intercept };
}

export class Ewma {
  constructor(public readonly alpha: number, public value: number) {}
  push(x: number): number {
    this.value += this.alpha * (x - this.value);
    return this.value;
  }
}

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

/**
 * Do the last `recent` values sit where the line through the earlier ones says
 * they should? The mean of the recent values is compared with the line's mean
 * over the same sessions, within two standard errors of the difference (the
 * line's extrapolation error and both groups' scatter, floored at `minSd`).
 * `dir` is 1 when higher values are better.
 */
export function followsLine(values: readonly number[], recent: number, minSd = 0, dir: 1 | -1 = 1): boolean {
  const n = values.length, k = n - recent;
  if (k < 4 || recent < 2) return false;
  const early = values.slice(0, k), late = values.slice(k);
  const fit = robustTrend(early.map((_, i) => i), early, minSd);
  const spread = (ys: readonly number[], pred: (i: number) => number) =>
    Math.max(minSd, Math.sqrt(ys.reduce((t, y, i) => t + (y - pred(i)) ** 2, 0) / Math.max(1, ys.length - 1)));
  const sdEarly = spread(early, (i) => fit.intercept + fit.slope * i);
  const lateMean = late.reduce((t, y) => t + y, 0) / late.length;
  const sdLate = spread(late, () => lateMean);
  const xEarly = (k - 1) / 2, xLate = k + (recent - 1) / 2;
  const predicted = fit.intercept + fit.slope * xLate;
  const se = Math.sqrt((fit.se * (xLate - xEarly)) ** 2 + sdEarly ** 2 / k + sdLate ** 2 / recent);
  // Falling behind the line is the costly miss (a forecast for a player who stopped), so it is
  // caught at half a standard error; running ahead of it needs two. On simulated players a rise
  // that stopped 12 sessions ago is then still read as rising in ~15% of histories (12-session
  // reading: ~2%), while a steady +4 points per 10 sessions over 30 gets a forecast in ~76% (~15%).
  const behind = dir * (predicted - lateMean);
  return behind <= 0.5 * se && -behind <= 2 * se;
}

export class Ewma {
  constructor(public readonly alpha: number, public value: number) {}
  push(x: number): number {
    this.value += this.alpha * (x - this.value);
    return this.value;
  }
}

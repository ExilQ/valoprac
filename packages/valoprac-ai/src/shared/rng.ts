/**
 * Deterministic PRNG (Mulberry32). Every stochastic decision in the AI suite
 * draws from an instance of this class so a seed reproduces a whole session.
 */
export class SeededRandom {
  private state: number;
  private spareNormal: number | null = null;

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }

  /** Uniform in [0, 1). */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Standard normal via Box–Muller, caching the second variate. */
  normal(mean = 0, sd = 1): number {
    if (this.spareNormal !== null) {
      const z = this.spareNormal;
      this.spareNormal = null;
      return mean + sd * z;
    }
    let u = 0;
    while (u <= Number.EPSILON) u = this.next();
    const v = this.next();
    const r = Math.sqrt(-2 * Math.log(u));
    this.spareNormal = r * Math.sin(2 * Math.PI * v);
    return mean + sd * r * Math.cos(2 * Math.PI * v);
  }

  exponential(mean: number): number {
    let u = 0;
    while (u <= Number.EPSILON) u = this.next();
    return -mean * Math.log(u);
  }

  /**
   * Ex-Gaussian sample: Normal(mu, sigma) + Exponential(tau). The standard
   * descriptive model for human reaction-time distributions (right-skewed).
   */
  exGaussian(mu: number, sigma: number, tau: number): number {
    return this.normal(mu, sigma) + this.exponential(tau);
  }

  pick<T>(items: readonly T[]): T {
    if (!items.length) throw new Error('pick() on empty list');
    return items[Math.floor(this.next() * items.length)]!;
  }

  /** Independent child stream so subsystems do not perturb each other's sequences. */
  fork(salt: number): SeededRandom {
    return new SeededRandom((Math.imul(this.state ^ salt, 0x85ebca6b) ^ (salt << 7)) >>> 0);
  }

  getState(): number {
    return this.state;
  }

  setState(state: number): void {
    this.state = state >>> 0;
    this.spareNormal = null;
  }
}

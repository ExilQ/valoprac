import { aimAt, angularDistance, type Vec3 } from '../shared/math.ts';

/**
 * Where the player tends to appear. Each first sighting after a gap is a sample;
 * nearby samples (within `radius`) merge into one entry point. Counts decay so
 * a changed habit is relearnt within ~`halfLife` sightings. Bots use the
 * prediction to pre-aim; the coach uses it to tell the player they are readable.
 */
export interface HabitOptions {
  /** m: samples closer than this to an entry point count toward it. */
  radius?: number;
  /** Most entry points kept; the weakest is dropped beyond this. */
  maxPoints?: number;
  /** Sightings after which an old sample counts half. */
  halfLife?: number;
  /** Pseudo-count spread over the unknown alternatives (shrinks small samples). */
  prior?: number;
}

export interface EntryPoint {
  position: Vec3;
  /** Decayed sighting count. */
  weight: number;
}

export interface HabitPrediction {
  position: Vec3;
  /** Posterior share of sightings at this point among the candidates considered. */
  probability: number;
  /** 0..1, grows with the decayed number of sightings considered. */
  confidence: number;
  /** Decayed number of sightings considered. */
  samples: number;
}

/** What a bot needs from a habit model (lets hosts plug in their own). */
export interface HabitSource {
  predict(filter?: (point: Vec3) => boolean): HabitPrediction | null;
  /** Called by bots when the player appears after a gap. */
  record?(position: Vec3): void;
  /** Seconds the player stayed out of sight before this appearance. */
  recordDelay?(seconds: number): void;
  /** Typical re-peek delay [low, high] in seconds when the player's timing is consistent, else null. */
  delayWindow?(): readonly [number, number] | null;
  /** Increases on every change to the entry points; lets bots cache predictions. */
  readonly version?: number;
}

export interface Readability {
  /** 0..1 share of recent sightings at the most used entry (shrunk toward 0 for few samples). */
  share: number;
  /** Decayed number of sightings. */
  samples: number;
  /** Entries used at least about once recently. */
  entries: number;
}

export interface HabitSnapshot {
  points: { x: number; y: number; z: number; w: number }[];
  /** Recent re-peek delays, seconds (optional; older saves have none). */
  delays?: number[];
}

const DELAY_KEEP = 30;          // recent re-peek delays kept
const DELAY_MIN_SAMPLES = 6;
const DELAY_MAX_SPREAD = 1.5;   // s: an inter-quartile range wider than this is not a habit
const DELAY_RANGE: readonly [number, number] = [0.3, 10];

const CONFIDENCE_HALF = 5; // samples at which confidence reaches 0.5

export class PlayerHabits implements HabitSource {
  private points: EntryPoint[] = [];
  /** Bumped whenever the entry points change. */
  version = 0;
  private delays: number[] = [];
  private window: readonly [number, number] | null = null;
  private readonly radius: number;
  private readonly maxPoints: number;
  private readonly decay: number;
  private readonly prior: number;

  constructor(options: HabitOptions = {}) {
    this.radius = options.radius ?? 1.5;
    this.maxPoints = options.maxPoints ?? 12;
    this.decay = 2 ** (-1 / (options.halfLife ?? 20));
    this.prior = options.prior ?? 2;
  }

  /** Record a sighting (a Squad makes sure one sighting is reported once). */
  record(position: Vec3): void {
    this.version++;
    for (const p of this.points) p.weight *= this.decay;
    let nearest: EntryPoint | null = null, best = this.radius;
    for (const p of this.points) {
      const d = dist(p.position, position);
      if (d < best) { best = d; nearest = p; }
    }
    if (nearest) {
      const w = nearest.weight + 1;
      nearest.position = {
        x: nearest.position.x + (position.x - nearest.position.x) / w,
        y: nearest.position.y + (position.y - nearest.position.y) / w,
        z: nearest.position.z + (position.z - nearest.position.z) / w,
      };
      nearest.weight = w;
    } else {
      this.points.push({ position: { ...position }, weight: 1 });
      if (this.points.length > this.maxPoints) {
        this.points.sort((a, b) => b.weight - a.weight);
        this.points.length = this.maxPoints;
      }
    }
  }

  recordDelay(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < DELAY_RANGE[0] || seconds > DELAY_RANGE[1]) return;
    this.delays = [...this.delays, seconds].slice(-DELAY_KEEP);
    this.window = delayWindowOf(this.delays);
  }

  /** Inter-quartile range of recent re-peek delays, when narrow enough to anticipate. */
  delayWindow(): readonly [number, number] | null {
    return this.window;
  }

  get entries(): readonly EntryPoint[] {
    return this.points;
  }

  /** Most likely entry point among those passing `filter` (e.g. visible from a bot's spot). */
  predict(filter?: (point: Vec3) => boolean): HabitPrediction | null {
    const candidates = filter ? this.points.filter((p) => filter(p.position)) : this.points;
    if (!candidates.length) return null;
    let top = candidates[0]!, total = 0;
    for (const p of candidates) {
      total += p.weight;
      if (p.weight > top.weight) top = p;
    }
    return {
      position: { ...top.position },
      probability: top.weight / (total + this.prior),
      confidence: total / (total + CONFIDENCE_HALF),
      samples: total,
    };
  }

  /** Candidates a bot standing at `eye` can cover from its watch direction. */
  predictFrom(eye: Vec3, watch: Vec3, maxAngle: number): HabitPrediction | null {
    const center = aimAt(eye, watch);
    return this.predict((p) => angularDistance(center, aimAt(eye, p)) <= maxAngle);
  }

  /**
   * How readable the player is: share of recent sightings at their most used
   * entry, with the number of distinct entries used. Null below `minSamples`.
   */
  readability(minSamples = 10): Readability | null {
    const guess = this.predict();
    if (!guess || guess.samples < minSamples) return null;
    return { share: guess.probability, samples: guess.samples, entries: this.points.filter((p) => p.weight >= 1).length };
  }

  snapshot(): HabitSnapshot {
    const snap: HabitSnapshot = { points: this.points.map((p) => ({ ...p.position, w: round(p.weight) })) };
    if (this.delays.length) snap.delays = this.delays.map(round);
    return snap;
  }

  static restore(snap: HabitSnapshot | undefined, options?: HabitOptions): PlayerHabits {
    const h = new PlayerHabits(options);
    for (const p of snap?.points ?? [])
      if ([p.x, p.y, p.z, p.w].every(Number.isFinite) && p.w > 0) h.points.push({ position: { x: p.x, y: p.y, z: p.z }, weight: p.w });
    for (const d of Array.isArray(snap?.delays) ? snap.delays : []) h.recordDelay(d);
    return h;
  }
}

function delayWindowOf(delays: readonly number[]): readonly [number, number] | null {
  if (delays.length < DELAY_MIN_SAMPLES) return null;
  const sorted = [...delays].sort((a, b) => a - b);
  const q = (p: number) => {
    const i = (sorted.length - 1) * p, lo = Math.floor(i);
    return sorted[lo]! + (sorted[Math.min(sorted.length - 1, lo + 1)]! - sorted[lo]!) * (i - lo);
  };
  const low = q(0.25), high = q(0.75);
  return high - low <= DELAY_MAX_SPREAD ? [low, high] : null;
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const round = (v: number) => Math.round(v * 1000) / 1000;

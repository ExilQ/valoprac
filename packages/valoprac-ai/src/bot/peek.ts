import type { SeededRandom } from '../shared/rng.ts';
import type { Vec3 } from '../shared/math.ts';
import type { BotWorld } from './types.ts';

/**
 * Ways to come round a corner. What beats a held angle is not only the hands:
 * it is showing up somewhere, or at some moment, the holder is not ready for.
 */
export type PeekKind = 'wide' | 'tight' | 'jiggle' | 'quiet' | 'crouch';
export const PEEK_KINDS: readonly PeekKind[] = ['wide', 'tight', 'jiggle', 'quiet', 'crouch'];

const TIGHT = 0.45;          // m past the opening for a tight peek
const SWING = 0.8;           // m past the opening for a crouched swing or one out of a quiet approach
const BAIT_TURN = 0.25;      // m before the opening at which a jiggle turns back: momentum shows the shoulder
const BAIT_BACK = 0.6;       // m behind the opening a jiggle returns to
const QUIET_UNTIL = 0.3;     // m before the opening at which a quiet approach breaks into the swing
const BACK_LIMIT = 1.2;      // s after which a jiggle goes on even if it could not get back into cover
const PAUSE: readonly [number, number] = [0.12, 0.6]; // s in cover between a jiggle and the next move
const DUCK_FOR = 0.7;        // s
const STEPS = 40;            // samples of the path when looking for the opening

export interface PeekOrder { goal: Vec3; walk: boolean; crouch: boolean; /** Showing a shoulder and leaving: not here to fight yet. */ baiting: boolean }

/** One peek being carried out, from cover along the straight way to `to`. */
export class PeekMove {
  private readonly length: number;
  private readonly way: { x: number; z: number };
  /** m along the way at which the watched point first comes into view; null when cover never hides it. */
  private readonly opening: number | null;
  private baits: number;
  private phase: 'out' | 'back' | 'go';
  private resumeAt: number | null = null;
  private backBy = Infinity;
  private duckUntil: number | null = null;

  constructor(readonly kind: PeekKind, private readonly from: Vec3, private readonly to: Vec3, watch: Vec3, eyeHeight: number, world: BotWorld, private readonly rng: SeededRandom) {
    this.length = Math.hypot(to.x - from.x, to.z - from.z);
    this.way = this.length > 1e-6 ? { x: (to.x - from.x) / this.length, z: (to.z - from.z) / this.length } : { x: 0, z: 0 };
    let opening: number | null = null;
    for (let i = 0; i <= STEPS; i++) {
      const p = this.at((i / STEPS) * this.length);
      if (!world.lineOfSight({ x: p.x, y: p.y + eyeHeight, z: p.z }, watch)) continue;
      opening = i === 0 ? null : (i / STEPS) * this.length;
      break;
    }
    this.opening = opening;
    this.baits = kind === 'jiggle' && opening !== null ? (rng.chance(0.35) ? 2 : 1) : 0;
    this.phase = this.baits > 0 ? 'out' : 'go';
  }

  step(time: number, position: Vec3): PeekOrder {
    const at = (position.x - this.from.x) * this.way.x + (position.z - this.from.z) * this.way.z, open = this.opening;
    const order = (goal: Vec3, over: Partial<PeekOrder> = {}): PeekOrder => ({ goal, walk: false, crouch: false, baiting: false, ...over });
    if (open === null) return order(this.to);
    if (this.phase === 'out') {
      if (at < open - BAIT_TURN) return order(this.to, { baiting: true });
      this.phase = 'back';
      this.backBy = time + BACK_LIMIT;
      this.baits--;
    }
    if (this.phase === 'back') {
      const back = Math.max(0, open - BAIT_BACK), cover = this.at(back);
      if (this.resumeAt === null && (at <= back + 0.24 || time >= this.backBy)) this.resumeAt = time + this.rng.range(PAUSE[0], PAUSE[1]);
      if (this.resumeAt === null || time < this.resumeAt) return order(cover, { baiting: true });
      this.resumeAt = null;
      this.phase = this.baits > 0 ? 'out' : 'go';
    }
    const past = (d: number) => this.at(Math.min(this.length, open + d));
    switch (this.kind) {
      case 'jiggle':
      case 'tight': return order(past(TIGHT));
      case 'quiet': return order(past(SWING), { walk: at < open - QUIET_UNTIL });
      case 'crouch': {
        // The head is on its way down as it comes into view, under a crosshair held at head height.
        if (at >= open - 0.35) this.duckUntil ??= time + DUCK_FOR;
        return order(past(SWING), { crouch: this.duckUntil !== null && time < this.duckUntil });
      }
      default: return order(this.to);
    }
  }

  private at(d: number): Vec3 {
    return { x: this.from.x + this.way.x * d, y: this.from.y, z: this.from.z + this.way.z * d };
  }
}

export interface PeekRecord { won: number; lost: number }
export type PeekPlannerSnapshot = Partial<Record<PeekKind, PeekRecord>>;

/** What picks a bot's next peek (hosts may plug in their own). */
export interface PeekChooser { choose(rng: SeededRandom, kinds?: readonly PeekKind[]): PeekKind }

/**
 * Learns which peeks work against this player, from nothing but who won.
 * Thompson sampling over a win/loss count per kind that fades with time, so a
 * weakness gets practised more, and one the player has fixed stops being
 * singled out. A share of peeks stays random: a bot that always used its best
 * one would be as readable as a player who does.
 */
export class PeekPlanner implements PeekChooser {
  private readonly score = new Map<PeekKind, PeekRecord>();
  private readonly fade: number;
  private readonly explore: number;

  constructor(options: { halfLife?: number; explore?: number } = {}) {
    this.fade = Math.pow(2, -1 / (options.halfLife ?? 40));
    this.explore = options.explore ?? 0.4;
  }

  choose(rng: SeededRandom, kinds: readonly PeekKind[] = PEEK_KINDS): PeekKind {
    if (rng.chance(this.explore)) return kinds[Math.floor(rng.next() * kinds.length)]!;
    let best = kinds[0]!, top = -1;
    for (const k of kinds) {
      const r = this.score.get(k) ?? { won: 0, lost: 0 }, x = beta(rng, r.won + 1, r.lost + 1);
      if (x > top) { top = x; best = k; }
    }
    return best;
  }

  /** The bot's result with this kind of peek. A draw says nothing. */
  record(kind: PeekKind, botWon: boolean): void {
    for (const r of this.score.values()) { r.won *= this.fade; r.lost *= this.fade; }
    const r = this.score.get(kind) ?? { won: 0, lost: 0 };
    if (botWon) r.won++; else r.lost++;
    this.score.set(kind, r);
  }

  snapshot(): PeekPlannerSnapshot {
    return Object.fromEntries([...this.score].map(([k, r]) => [k, { ...r }]));
  }

  /** Unreadable entries are dropped. */
  static restore(state: unknown, options: { halfLife?: number; explore?: number } = {}): PeekPlanner {
    const p = new PeekPlanner(options), ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    if (state && typeof state === 'object')
      for (const k of PEEK_KINDS) {
        const r = (state as Record<string, Partial<PeekRecord> | undefined>)[k];
        if (r && ok(r.won) && ok(r.lost)) p.score.set(k, { won: r.won, lost: r.lost });
      }
    return p;
  }
}

function beta(rng: SeededRandom, a: number, b: number): number {
  const x = gamma(rng, a), y = gamma(rng, b);
  return x / (x + y);
}
/** Marsaglia and Tsang, for shapes of at least 1. */
function gamma(rng: SeededRandom, shape: number): number {
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = rng.normal(0, 1), u = 1 + c * x, v = u * u * u;
    if (v > 0 && Math.log(1 - rng.next()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

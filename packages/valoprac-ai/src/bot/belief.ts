import { aimAt, aimToDirection, horizontalDistance, wrapAngle, type Aim, type Vec3 } from '../shared/math.ts';
import type { SeededRandom } from '../shared/rng.ts';
import type { BotWorld } from './types.ts';

/**
 * Where the unseen player may be. A small cloud of guesses walks the map as a
 * person could, is pulled together by what the bot hears and saw last, and
 * loses the guesses standing where the bot is looking and sees nobody. From it
 * comes the one thing the hands need: where a head is most likely to show next.
 *
 * It uses only the host's geometry queries, the bot's own sightings and the
 * sounds it was given, never the player's real position.
 */
const GUESSES = 32;
const PERIOD = 0.05;             // s between updates
const RUN = 5.4, WALK = 2.6;     // m/s
const SPAWN_RADIUS = 4;          // m around the watch point, before anything is known
const HORIZON = 0.9;             // s ahead an appearance is looked for
const LOOK_STEP = 0.15;          // s
const CLEARED = Math.cos((40 * Math.PI) / 180); // looked at: within 40° of the crosshair
const CELL = 0.2;                // m, visibility memo grid
const EYE_MOVED = 0.12;          // m: the memo is dropped when the eye moves this far
const CUE_LINK = 0.8;            // s: two steps this close give a direction of travel
const FORGET = 6;                // s without news before the guesses start afresh around the watch point
const HEAD = 1.68;
const NOTICE = 1.6;              // reaction times a guess may stand in view before it is given up
const KNOWN_SPOT = 0.5;          // share of holders taken to stand exactly on the known spot
const OFF_SPOT = 1.3;            // m, SD of the others across the line of fire
const FULL_SHARE = 0.25;         // share of guesses about to show at which the estimate is followed fully
const NEAR = 0.02;               // rad: how far off the aim may be before the flick starts to cost time

interface Spot { aim: Aim; weight: number }

interface Guess { x: number; z: number; vx: number; vz: number; turnAt: number; /** s this guess has stood in plain view. */ shown: number }

export interface Appearance {
  /** Where the head is expected when the bot can act on it. */
  aim: Aim;
  /** 0..1: share of the guesses that could show within the horizon. */
  share: number;
}

export interface BeliefView {
  time: number;
  eye: Vec3;
  /** Height of the floor the bot stands on. */
  ground: number;
  velocity: Vec3;
  aim: Aim;
  /** The point this bot was told to watch. */
  watch: Vec3;
  /** Seconds from the head showing to the bot's shot: the aim is led by the travel in it. */
  lead: number;
  /** The bot is the one coming out: the player is taken to be holding a spot, not walking about. */
  attacking: boolean;
}

export class Belief {
  private guesses: Guess[] = [];
  private nextAt = -Infinity;
  private ground = 0;
  private lastCue: { x: number; z: number; time: number } | null = null;
  private memo = new Map<number, boolean>();
  private memoEye: Vec3 | null = null;
  private appearance: Appearance | null = null;
  /** Where the guesses behind `appearance` would show. */
  private spots: Spot[] = [];
  /** When the cloud was last set up or pulled together by a sighting or a sound. */
  private freshAt = -Infinity;

  constructor(private readonly world: BotWorld, private readonly rng: SeededRandom) {}

  /** The player was in sight at `position` this tick. */
  saw(position: Vec3, velocity: Vec3, time: number): void {
    this.freshAt = time;
    this.lastCue = null;
    this.appearance = null;
    this.nextAt = -Infinity;
    // A person who ducks out keeps going, turns back or stops: a spread of all three.
    this.guesses = Array.from({ length: GUESSES }, () => {
      const k = this.rng.range(-0.3, 1);
      return { x: position.x + this.rng.normal(0, 0.15), z: position.z + this.rng.normal(0, 0.15), vx: velocity.x * k, vz: velocity.z * k, turnAt: time + this.rng.range(0.3, 1.2), shown: 0 };
    });
  }

  /** A sound was heard at `position`, placed as well as the bot's ears allow. */
  heard(position: Vec3, from: Vec3, time: number, hearing: number): void {
    const sd = 0.15 + hearing * horizontalDistance(position, from);
    const x = position.x + this.rng.normal(0, sd), z = position.z + this.rng.normal(0, sd);
    const previous = this.lastCue && time - this.lastCue.time < CUE_LINK && time > this.lastCue.time ? this.lastCue : null;
    let vx = 0, vz = 0;
    if (previous) {
      vx = (x - previous.x) / (time - previous.time);
      vz = (z - previous.z) / (time - previous.time);
      const v = Math.hypot(vx, vz);
      if (v > RUN) { vx *= RUN / v; vz *= RUN / v; }
    }
    this.lastCue = { x, z, time };
    this.freshAt = time;
    this.guesses = Array.from({ length: GUESSES }, () => {
      const a = this.rng.range(-Math.PI, Math.PI), known = previous && this.rng.chance(0.75);
      return {
        x: x + this.rng.normal(0, sd), z: z + this.rng.normal(0, sd),
        vx: known ? vx : Math.sin(a) * RUN, vz: known ? vz : Math.cos(a) * RUN, turnAt: time + this.rng.range(0.3, 1), shown: 0,
      };
    });
    this.nextAt = -Infinity;
  }

  /**
   * Where to hold the crosshair. The point the bot was told to watch counts for
   * what the estimate leaves open (`read`: how far this bot follows it), and
   * the player's usual entry for as much as it is trusted. With a habit to
   * weigh, the bot picks the one place from which all of these are the
   * shortest flicks: halfway between two exits is aimed at neither.
   */
  aimFor(watch: Aim, read: number, view: BeliefView | null, usual: { aim: Aim; trust: number } | null): Aim {
    const next = view ? this.look(view) : null, known = next ? read * Math.min(1, next.share / FULL_SHARE) : 0;
    if (!usual) return next ? { yaw: watch.yaw + wrapAngle(next.aim.yaw - watch.yaw) * known, pitch: watch.pitch + (next.aim.pitch - watch.pitch) * known } : watch;
    const rest = 1 - usual.trust, all: Spot[] = [{ aim: usual.aim, weight: usual.trust }, { aim: watch, weight: rest * (1 - known) }], from = [usual.aim, watch];
    if (next) {
      const total = this.spots.reduce((t, s) => t + s.weight, 0);
      for (const s of this.spots) all.push({ aim: s.aim, weight: (rest * known * s.weight) / total });
      from.push(next.aim);
    }
    return cheapest(from, all);
  }

  /** Advance the cloud (a few times a second) and return where a head should show next, if anywhere. */
  look(view: BeliefView): Appearance | null {
    if (view.time < this.nextAt) return this.appearance;
    const dt = Number.isFinite(this.nextAt) ? PERIOD : 0;
    this.nextAt = view.time + PERIOD;
    this.ground = view.ground;
    if (view.time - this.freshAt > FORGET) this.guesses = [];
    if (!this.guesses.length) this.spawn(view);
    if (!this.guesses.length) return (this.appearance = null);
    this.advance(view, dt);
    return (this.appearance = this.expect(view));
  }

  private spawn(view: BeliefView): void {
    this.freshAt = view.time;
    this.lastCue = null;
    if (view.attacking) return this.spawnHolders(view);
    // Unseen ground near the watch point is where someone about to come out would be.
    for (let tries = 0; tries < GUESSES * 6 && this.guesses.length < GUESSES; tries++) {
      const r = SPAWN_RADIUS * Math.sqrt(this.rng.next()), a = this.rng.range(-Math.PI, Math.PI);
      const x = view.watch.x + Math.sin(a) * r, z = view.watch.z + Math.cos(a) * r;
      if (!this.walkable(x, z) || this.visible(view.eye, x, z)) continue;
      this.guesses.push(this.wander({ x, z, vx: 0, vz: 0, turnAt: 0, shown: 0 }, view.time));
    }
  }

  /** Someone holding stands on the spot this bot was told about, or a step or two off it. */
  private spawnHolders(view: BeliefView): void {
    for (let tries = 0; tries < GUESSES * 4 && this.guesses.length < GUESSES; tries++) {
      const known = this.rng.chance(KNOWN_SPOT), x = view.watch.x + (known ? 0 : this.rng.normal(0, OFF_SPOT)), z = view.watch.z + (known ? 0 : this.rng.normal(0, OFF_SPOT * 0.5));
      if (this.walkable(x, z)) this.guesses.push({ x, z, vx: 0, vz: 0, turnAt: Infinity, shown: 0 });
    }
  }

  private wander(g: Guess, time: number): Guess {
    const a = this.rng.range(-Math.PI, Math.PI), u = this.rng.next(), v = u < 0.3 ? 0 : u < 0.5 ? WALK : RUN;
    g.vx = Math.sin(a) * v;
    g.vz = Math.cos(a) * v;
    g.turnAt = time + this.rng.range(0.3, 1.2);
    return g;
  }

  private advance(view: BeliefView, dt: number): void {
    const look = aimToDirection(view.aim), gone: number[] = [];
    this.guesses.forEach((g, i) => {
      if (view.time >= g.turnAt) this.wander(g, view.time);
      const x = g.x + g.vx * dt, z = g.z + g.vz * dt;
      if (this.walkable(x, z)) { g.x = x; g.z = z; } else this.wander(g, view.time);
      const dx = g.x - view.eye.x, dz = g.z - view.eye.z, n = Math.hypot(dx, dz) || 1;
      if ((dx * look.x + dz * look.z) / n > CLEARED && this.visible(view.eye, g.x, g.z)) g.shown += dt;
      else g.shown = 0;
      // In plain view for longer than it takes to notice a person: nobody is there.
      if (g.shown > view.lead * NOTICE) gone.push(i);
    });
    // Looked there, nobody: those guesses restart from ones still possible.
    if (gone.length === this.guesses.length) { this.guesses = []; this.spawn(view); return; }
    const out = new Set(gone), left = this.guesses.filter((_, i) => !out.has(i));
    for (const i of gone) {
      const from = { ...this.rng.pick(left), shown: 0 };
      this.guesses[i] = view.attacking && from.turnAt === Infinity ? from : this.wander(from, view.time);
    }
  }

  /** The aim that is closest, on the scale the hand cares about, to where the guesses would show. */
  private expect(view: BeliefView): Appearance | null {
    const spots: Spot[] = this.spots = [];
    const eye = { ...view.eye }, moving = Math.hypot(view.velocity.x, view.velocity.z) > 0.3;
    for (const g of this.guesses) {
      for (let t = 0; t <= HORIZON; t += LOOK_STEP) {
        const x = g.x + g.vx * t, z = g.z + g.vz * t;
        if (!this.walkable(x, z)) break;
        // Own movement opens angles too: look from where the eye will be.
        const from = moving ? { x: eye.x + view.velocity.x * t, y: eye.y, z: eye.z + view.velocity.z * t } : eye;
        if (!(moving ? this.world.lineOfSight(from, { x, y: this.headY(), z }) : this.visible(eye, x, z))) continue;
        const at = { x: x + g.vx * view.lead, y: this.headY(), z: z + g.vz * view.lead };
        spots.push({ aim: aimAt(view.eye, this.walkable(at.x, at.z) ? at : { ...at, x, z }), weight: Math.exp(-t / 0.4) });
        break;
      }
    }
    if (!spots.length) return null;
    // A dozen of them as candidates is plenty.
    const stride = Math.max(1, Math.floor(spots.length / 12));
    const best = cheapest(spots.filter((_, i) => i % stride === 0).map((s) => s.aim), spots);
    return { aim: best, share: spots.length / this.guesses.length };
  }

  private headY(): number {
    return this.ground + HEAD;
  }

  private walkable(x: number, z: number): boolean {
    return this.world.isWalkable({ x, y: this.ground, z });
  }

  /** Line of sight to a head at (x, z), remembered per grid cell while the eye stays put. */
  private visible(eye: Vec3, x: number, z: number): boolean {
    const m = this.memoEye;
    if (!m || Math.abs(m.x - eye.x) + Math.abs(m.y - eye.y) + Math.abs(m.z - eye.z) > EYE_MOVED) {
      this.memo.clear();
      this.memoEye = { ...eye };
    }
    const i = Math.round(x / CELL), j = Math.round(z / CELL), key = i * 65536 + j;
    let v = this.memo.get(key);
    if (v === undefined) this.memo.set(key, (v = this.world.lineOfSight(this.memoEye!, { x: i * CELL, y: this.headY(), z: j * CELL })));
    return v;
  }
}

/** The candidate from which flicks to the weighted spots cost least (Fitts: time grows with the log of the angle; chords stand in for angles). */
function cheapest(candidates: readonly Aim[], spots: readonly Spot[]): Aim {
  const dirs = spots.map((s) => aimToDirection(s.aim));
  let best = candidates[0]!, least = Infinity;
  for (const candidate of candidates) {
    const c = aimToDirection(candidate);
    let cost = 0;
    for (let k = 0; k < dirs.length; k++) {
      const d = dirs[k]!;
      cost += spots[k]!.weight * Math.log2(1 + Math.sqrt((c.x - d.x) ** 2 + (c.y - d.y) ** 2 + (c.z - d.z) ** 2) / NEAR);
    }
    if (cost < least) { least = cost; best = candidate; }
  }
  return best;
}

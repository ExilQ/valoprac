import { EYE_HEIGHT_CROUCHED, EYE_HEIGHT_STANDING, CROUCH_RATE, integrateVelocity, VALOPRAC_MOVEMENT } from '../bot/movement.ts';
import { HEAD_RADIUS, spreadAt } from '../bot/motor.ts';
import type { BotAction, BotCommand, BotPerceptionInput, BotWorld, PlayerObservation, SoundCue } from '../bot/types.ts';
import { aimToDirection, horizontalSpeed, type Vec3 } from '../shared/math.ts';
import { SeededRandom } from '../shared/rng.ts';

/**
 * Headless 1v1 on a small map with real walls: both fighters see, shoot and
 * walk under the same geometry, may crouch, and may break line of sight and
 * come back. runDuel (duel.ts) is one corner peek in it; runArena is whole
 * fights, so two brains with identical hands can be compared on decisions.
 * Rules: rifle-like damage, stance-dependent spread, no recoil.
 */
export interface Wall { x0: number; z0: number; x1: number; z1: number; /** m; default 3.6 (nothing sees over it). */ height?: number }

export interface ArenaMap { walls: readonly Wall[]; bounds: Wall }

/** What the arena needs from a fighter: BotBrain fits, and so does any scripted player. */
export interface FighterBrain {
  step(input: BotPerceptionInput, dt: number): BotCommand;
}

export interface FighterConfig { brain: FighterBrain; position: Vec3; speedScale?: number }

/** The keys and mouse of one fighter for one tick: a BotCommand fits, and so does a person's input. */
export type FighterCommand = Pick<BotCommand, 'moveDirection' | 'walk' | 'crouch' | 'aim' | 'fire'> & { action?: BotAction };

export type HitRegion = 'head' | 'body' | 'leg' | 'wall' | 'miss';
/** One shot as it was taken, before the target moves on. */
export interface ShotEvent {
  by: 'a' | 'b';
  time: number;
  hit: HitRegion;
  /** m/s, and the spread (rad) that speed and stance gave. */
  speed: number;
  spread: number;
}

export interface ArenaConfig {
  map: ArenaMap;
  a: FighterConfig;
  b: FighterConfig;
  seed: number;
  health?: number;
  maxTime?: number;
  /** Called after every tick (for traces and tests). */
  onTick?: (time: number, a: FighterState, b: FighterState) => void;
}

export interface FighterState {
  position: Vec3; velocity: Vec3; crouch: number; health: number; shots: number; heads: number; hits: number;
  firstShot: number | null; action: BotAction | null; command: FighterCommand | null;
}

export interface ArenaResult { winner: 'a' | 'b' | 'draw'; time: number; a: FighterState; b: FighterState }

export const DT = 1 / 120;
const BODY_RADIUS = 0.28;
const DAMAGE = { head: 160, body: 40, leg: 34 } as const;
export const HEAD_ABOVE_EYE = 0.04;

export const eyeHeightAt = (crouch: number) => EYE_HEIGHT_STANDING + (EYE_HEIGHT_CROUCHED - EYE_HEIGHT_STANDING) * crouch;

/** True when the straight segment a→b meets no wall. */
export function segmentClear(map: ArenaMap, a: Vec3, b: Vec3): boolean {
  for (const w of map.walls) if (crosses(w, a, b)) return false;
  return true;
}

/** Slab test, written out per axis: this is the simulator's hottest call. */
function crosses(w: Wall, a: Vec3, b: Vec3): boolean {
  if ((a.x <= w.x0 && b.x <= w.x0) || (a.x >= w.x1 && b.x >= w.x1) || (a.z <= w.z0 && b.z <= w.z0) || (a.z >= w.z1 && b.z >= w.z1)) return false;
  const top = w.height ?? 3.6, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  let t0 = 0, t1 = 1;
  if (Math.abs(dx) >= 1e-9) {
    const p = (w.x0 - a.x) / dx, q = (w.x1 - a.x) / dx;
    t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
  } else if (a.x <= w.x0 || a.x >= w.x1) return false;
  if (Math.abs(dz) >= 1e-9) {
    const p = (w.z0 - a.z) / dz, q = (w.z1 - a.z) / dz;
    t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
  } else if (a.z <= w.z0 || a.z >= w.z1) return false;
  if (Math.abs(dy) >= 1e-9) {
    const p = -a.y / dy, q = (top - a.y) / dy;
    t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
  } else if (a.y <= 0 || a.y >= top) return false;
  return t1 > t0;
}

export function arenaWorld(map: ArenaMap): BotWorld {
  const m = map.bounds, r = BODY_RADIUS;
  return {
    lineOfSight: (a, b) => segmentClear(map, a, b),
    isWalkable: (p) => p.x - r > m.x0 && p.x + r < m.x1 && p.z - r > m.z0 && p.z + r < m.z1
      && !map.walls.some((w) => p.x + r > w.x0 && p.x - r < w.x1 && p.z + r > w.z0 && p.z - r < w.z1),
  };
}

export interface ArenaSetup {
  map: ArenaMap;
  seed: number;
  a: { position: Vec3; speedScale?: number };
  b: { position: Vec3; speedScale?: number };
  health?: number;
  /** m a running footstep carries in the open (×0.65 through a wall). */
  stepRadius?: number;
}

/**
 * One fight, tick by tick, so that a page can put a person in either seat:
 * read `observe()` once per tick, then `act()` with both commands.
 */
export class ArenaFight {
  readonly a: FighterState;
  readonly b: FighterState;
  readonly world: BotWorld;
  time = 0;
  winner: 'a' | 'b' | 'draw' | null = null;
  /** Shots of the latest tick. */
  shots: ShotEvent[] = [];
  private readonly map: ArenaMap;
  private readonly rng: SeededRandom;
  private readonly nextStep = { a: 0, b: 0 };
  private readonly scale: { a: number; b: number };
  private readonly stepRadius: number;

  constructor(setup: ArenaSetup) {
    this.map = setup.map;
    this.world = arenaWorld(setup.map);
    this.rng = new SeededRandom(setup.seed ^ 0x5bd1e995);
    this.scale = { a: setup.a.speedScale ?? 1, b: setup.b.speedScale ?? 1 };
    this.stepRadius = setup.stepRadius ?? 18;
    const fresh = (position: Vec3): FighterState => ({
      position: { ...position }, velocity: { x: 0, y: 0, z: 0 }, crouch: 0, health: setup.health ?? 150,
      shots: 0, heads: 0, hits: 0, firstShot: null, action: null, command: null,
    });
    this.a = fresh(setup.a.position);
    this.b = fresh(setup.b.position);
  }

  /** What each side sees and hears now. Both read the same state before either acts: no first-mover advantage. */
  observe(): { a: BotPerceptionInput; b: BotPerceptionInput } {
    const { a, b } = this;
    return { a: { ...this.view('a'), sounds: this.footsteps(b, a, 'b') }, b: { ...this.view('b'), sounds: this.footsteps(a, b, 'a') } };
  }

  /** What one side sees now, without sounds; reading it changes nothing. */
  view(seat: 'a' | 'b'): Omit<BotPerceptionInput, 'sounds'> {
    const [self, other] = seat === 'a' ? [this.a, this.b] : [this.b, this.a];
    return {
      time: this.time,
      self: { position: self.position, velocity: self.velocity, health: self.health, crouch: self.crouch },
      player: this.sight(self, other),
    };
  }

  act(ca: FighterCommand, cb: FighterCommand): void {
    const { a, b } = this;
    this.shots = [];
    this.move(a, ca, this.scale.a);
    this.move(b, cb, this.scale.b);
    const alive = b.health > 0;
    if (ca.fire) this.shoot(a, b, ca, 'a');
    if (cb.fire && alive) this.shoot(b, a, cb, 'b');
    if (a.health <= 0 || b.health <= 0) this.winner = a.health <= 0 && b.health <= 0 ? 'draw' : a.health <= 0 ? 'b' : 'a';
  }

  private footsteps(source: FighterState, listener: FighterState, key: 'a' | 'b'): SoundCue[] {
    if (horizontalSpeed(source.velocity) <= 2.7 || this.time < this.nextStep[key]) return [];
    this.nextStep[key] = this.time + 0.33;
    const up = (p: Vec3) => ({ x: p.x, y: 1, z: p.z });
    return [{ position: { ...source.position }, radius: this.stepRadius, occluded: !segmentClear(this.map, up(source.position), up(listener.position)) }];
  }

  private sight(self: FighterState, other: FighterState): PlayerObservation | null {
    const eye = eyeOfFighter(self);
    const dx = other.position.x - eye.x, dz = other.position.z - eye.z, n = Math.hypot(dx, dz) || 1;
    const head = headOfFighter(other), top = head.y;
    // Head, both shoulders, chest and legs across the line of sight.
    const at = (side: number, y: number): Vec3 => ({ x: other.position.x - (dz / n) * side, y, z: other.position.z + (dx / n) * side });
    const samples = [head, at(-0.28, top - 0.4), at(0.28, top - 0.4), at(0, top - 0.5), at(0, 0.5)];
    const seen = samples.filter((p) => segmentClear(this.map, eye, p)).length;
    return seen ? { visibleFraction: seen / samples.length, head, velocity: other.velocity } : null;
  }

  private move(f: FighterState, cmd: FighterCommand, speedScale: number): void {
    f.command = cmd;
    f.action = cmd.action ?? null;
    integrateVelocity(f.velocity, { moveDirection: cmd.moveDirection, walk: cmd.walk, crouch: cmd.crouch, speedScale }, DT, VALOPRAC_MOVEMENT);
    // Slide along walls one axis at a time.
    for (const axis of ['x', 'z'] as const) {
      const next = { ...f.position, [axis]: f.position[axis] + f.velocity[axis] * DT };
      if (this.world.isWalkable(next)) f.position[axis] = next[axis];
      else f.velocity[axis] = 0;
    }
    const goal = cmd.crouch ? 1 : 0;
    f.crouch += Math.sign(goal - f.crouch) * Math.min(Math.abs(goal - f.crouch), DT * CROUCH_RATE);
  }

  private shoot(shooter: FighterState, target: FighterState, cmd: FighterCommand, by: 'a' | 'b'): void {
    shooter.shots++;
    shooter.firstShot ??= this.time;
    const speed = horizontalSpeed(shooter.velocity), full = spreadAt(speed, { crouch: shooter.crouch > 0.5 }), spread = full / Math.SQRT2;
    const dir = aimToDirection({ yaw: cmd.aim.yaw + this.rng.normal(0, spread), pitch: cmd.aim.pitch + this.rng.normal(0, spread) });
    const hit = this.resolve(shooter, target, dir);
    if (hit === 'head') shooter.heads++;
    if (hit === 'head' || hit === 'body' || hit === 'leg') { shooter.hits++; target.health -= DAMAGE[hit]; }
    this.shots.push({ by, time: this.time, hit, speed, spread: full });
  }

  private resolve(shooter: FighterState, target: FighterState, dir: Vec3): HitRegion {
    const eye = eyeOfFighter(shooter);
    // Where the ray passes the vertical plane through the target facing the shooter.
    const rx = target.position.x - eye.x, rz = target.position.z - eye.z, range = Math.hypot(rx, rz) || 1;
    const nx = rx / range, nz = rz / range, forward = dir.x * nx + dir.z * nz;
    if (forward < 1e-6) return 'miss';
    const t = range / forward, p = { x: eye.x + dir.x * t, y: eye.y + dir.y * t, z: eye.z + dir.z * t };
    if (!segmentClear(this.map, eye, p)) return 'wall';
    const side = -(p.x - target.position.x) * nz + (p.z - target.position.z) * nx;
    const top = headOfFighter(target).y, dy = p.y - top, legs = top - 1.15;
    if (Math.hypot(side, dy) <= HEAD_RADIUS) return 'head';
    if (Math.abs(side) <= 0.25 && dy < -HEAD_RADIUS && p.y >= legs) return 'body';
    if (Math.abs(side) <= 0.22 && p.y < legs && p.y >= 0) return 'leg';
    return 'miss';
  }
}

export const eyeOfFighter = (f: Pick<FighterState, 'position' | 'crouch'>): Vec3 => ({ x: f.position.x, y: eyeHeightAt(f.crouch), z: f.position.z });
export const headOfFighter = (f: Pick<FighterState, 'position' | 'crouch'>): Vec3 => ({ x: f.position.x, y: eyeHeightAt(f.crouch) + HEAD_ABOVE_EYE, z: f.position.z });

export function runArena(config: ArenaConfig): ArenaResult {
  const maxTime = config.maxTime ?? 12, fight = new ArenaFight(config);
  const { a, b } = fight;
  for (; fight.time < maxTime; fight.time += DT) {
    const seen = fight.observe();
    fight.act(config.a.brain.step(seen.a, DT), config.b.brain.step(seen.b, DT));
    config.onTick?.(fight.time, a, b);
    if (fight.winner) return { winner: fight.winner, time: fight.time, a, b };
  }
  return { winner: 'draw', time: maxTime, a, b };
}

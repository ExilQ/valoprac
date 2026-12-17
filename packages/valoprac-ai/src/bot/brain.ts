import { aimAt, aimToDirection, angularDistance, horizontalDistance, horizontalSpeed, wrapAngle, type Aim, type Vec3 } from '../shared/math.ts';
import { SeededRandom } from '../shared/rng.ts';
import { AimController, type SelfMotion } from './aim.ts';
import { hitChance, spreadAt } from './motor.ts';
import type { HabitSource } from './habits.ts';
import { integrateVelocity, VALOPRAC_MOVEMENT, type MovementParams } from './movement.ts';
import { ALERT_DURATION, Perception } from './perception.ts';
import { STYLES, type BotSkillProfile, type BotStyle } from './profiles.ts';
import type { Anchor, BotAction, BotCommand, BotPerceptionInput, BotWorld } from './types.ts';

export const HEAD_RADIUS = 0.17; // m, VALOPRAC target head sphere (0.34 m diameter)
const EYE_HEIGHT = 1.64;         // m, VALOPRAC standing eye height
const HYSTERESIS = 0.1;
const MIN_DWELL = 0.25;          // s
/** s of sightings the pursuit estimate of the target's motion is taken over. */
const PURSUIT_WINDOW = 0.08;
/** m/s below which the target counts as stopping, not moving. */
const STEADY_SPEED = 1;
/** Pursuit gain after `steady` s of steady target motion: none for the first 0.1 s, full by 0.25 s. */
const pursuitGain = (steady: number) => Math.min(1, Math.max(0, (steady - 0.1) / 0.15));
/** Share of the pursuit's look-ahead the bot counts as uncertainty in where the target is. */
const PURSUIT_DOUBT = 0.5;
const pointOf = (h: { aim: Aim; eye: Vec3; range: number }): Vec3 => {
  const d = aimToDirection(h.aim);
  return { x: h.eye.x + d.x * h.range, y: h.eye.y + d.y * h.range, z: h.eye.z + d.z * h.range };
};
const HISTORY = 96;              // ticks of target history (0.8 s at 120 Hz)
const SIGHTING_GAP = 1;          // s unseen before a reappearance counts as a new sighting
const SIGHTING_DELAY = 0.2;      // s after appearing: where the first shot is taken, not where cover ends
const ANTICIPATE_MARGIN = 0.3;  // s around the player's usual re-peek window
const STRAFE_HOLD = 0.16;       // s of A or D between taps before counter-strafing
const STRAFE_PROBE = 0.6;       // m: a strafe needs walkable ground this far to the side
const THREAT_RATE = 4;           // /s: chance per second of being shot first while holding fire in a duel
const WAIT_MARGIN = 0.05;        // a wait must be judged this much better than firing now
const HABIT_FIELD = Math.PI / 4; // only entries within 45° of the anchor's watch are pre-aimed
const OFF_ANGLE_MIN = 0.8;       // m to the side of the anchor for an off-angle hold
const OFF_ANGLE_MAX = 1.8;

export interface BotBrainConfig {
  profile: BotSkillProfile;
  style?: BotStyle;
  anchors: readonly Anchor[];
  world: BotWorld;
  seed: number;
  startAnchor?: number;
  movement?: MovementParams;
  eyeHeight?: number;
  /** Player habit model: bots record sightings and pre-aim toward the usual entry. */
  habits?: HabitSource;
}

/**
 * Optional link to teammates (see Squad). Bots sharing one anchor list use it
 * to avoid stacking on the same spot and to take turns peeking.
 */
export interface TeamLink {
  anchorFree(index: number, self: BotBrain): boolean;
  claimAnchor(index: number, self: BotBrain): void;
  teammatesPeeking(self: BotBrain): number;
  /** False when a teammate already reported this sighting (shared habit model). */
  claimSighting?(time: number, self: BotBrain): boolean;
}

export const headAngularRadius = (eye: Vec3, head: Vec3) =>
  Math.atan2(HEAD_RADIUS, Math.max(0.5, Math.hypot(head.x - eye.x, head.y - eye.y, head.z - eye.z)));

/**
 * A defender brain: honest perception → utility-based action choice → human
 * motor model (reaction, Fitts flick + correction, counter-strafe, tap fire).
 * Step it at the host's fixed rate (VALOPRAC: 120 Hz).
 */
export class BotBrain {
  profile: BotSkillProfile;
  style: BotStyle;
  readonly perception: Perception;
  action: BotAction = 'hold';
  anchorIndex: number;

  private readonly rng: SeededRandom;
  /** Own stream for picking hold spots, so the other draws stay as they were. */
  private readonly spotRng: SeededRandom;
  /** Off-angle spot for the anchor it was picked for (null: hold on the anchor itself). */
  private holdSpot: { anchor: number; position: Vec3 } | null = null;
  private readonly aimCtl: AimController;
  private readonly anchors: readonly Anchor[];
  private readonly world: BotWorld;
  private readonly movement: MovementParams;
  private readonly eyeHeight: number;
  private readonly habits: HabitSource | null;
  private lastVisibleAt = -Infinity;
  private sightingAt: number | null = null;
  private sightingDelay: number | null = null;
  private habitCache: { version: number; eye: Vec3; watch: Vec3; aim: Aim } | null = null;
  private actionSince = 0;
  private holdOffset: Aim = { yaw: 0, pitch: 0 };
  private willStop = true;
  /** Sideways strafe between taps: which side, and until when the key is held. */
  private strafe: { side: 1 | -1; until: number } | null = null;
  private strafeSide: 1 | -1 = 1;
  /** Counter-strafe of the current engagement: when it starts, the key held, and when it is let go. */
  private stop: { at: number; direction: { x: number; z: number } | null; crossedAt: number | null; release: number; done: boolean } | null = null;
  private lastShot = -Infinity;
  private lastFlickAt = -Infinity;
  private moveDirection = { x: 0, z: 0 };
  private destinationAnchor: number;
  private readonly history: { time: number; aim: Aim; eye: Vec3; range: number }[] = [];
  /** Angle (rad) the last perceived target was moved ahead of the sighting by pursuit. */
  private pursuitShift = 0;
  private previousTargetAim: Aim | null = null;
  private previousVelocity: Vec3 | null = null;
  private motion: SelfMotion = { selfRate: { yaw: 0, pitch: 0 }, acceleration: 0 };
  private targetRate: Aim = { yaw: 0, pitch: 0 };
  private forced: { action: BotAction; until: number } | null = null;
  /** Time of the first detection of the player, for analytics (null if never). */
  firstDetectionAt: number | null = null;
  /** Set by a Squad; null for a lone bot. */
  team: TeamLink | null = null;
  /** Where the host last placed this bot (from the latest step). */
  lastPosition: Vec3 | null = null;

  constructor(config: BotBrainConfig) {
    if (!config.anchors.length) throw new Error('BotBrain needs at least one anchor');
    this.profile = config.profile;
    this.style = config.style ?? STYLES.anchor;
    this.anchors = config.anchors;
    this.world = config.world;
    this.movement = config.movement ?? VALOPRAC_MOVEMENT;
    this.eyeHeight = config.eyeHeight ?? EYE_HEIGHT;
    this.habits = config.habits ?? null;
    this.rng = new SeededRandom(config.seed);
    this.perception = new Perception(this.rng.fork(1));
    this.anchorIndex = this.destinationAnchor = (config.startAnchor ?? 0) % config.anchors.length;
    this.sampleHoldOffset();
    this.spotRng = this.rng.fork(3);
    this.pickHoldSpot(this.anchorIndex);
    const anchor = this.anchors[this.anchorIndex]!;
    this.aimCtl = new AimController(this.restAim(this.eye(this.holdPoint), anchor.watch), this.rng.fork(2));
  }

  /**
   * Where the bot holds its current anchor: the anchor itself, or an off-angle
   * spot beside it (profile.offAngle). Hosts that place bots at round start
   * should spawn them here; otherwise the bot walks there from the anchor.
   */
  get holdPoint(): Vec3 {
    const spot = this.holdSpot;
    return spot && spot.anchor === this.anchorIndex ? spot.position : this.anchors[this.anchorIndex]!.position;
  }

  /** Swap mechanical skill between rounds (e.g. from the Director). */
  setProfile(profile: BotSkillProfile): void {
    this.profile = profile;
  }

  /**
   * Host/script order, e.g. a sequenced drill telling this defender to peek now.
   * The order outranks every action except engaging a detected player.
   */
  command(action: Exclude<BotAction, 'engage'>, time: number, duration = Infinity): void {
    this.forced = { action, until: time + duration };
    if (this.action !== 'engage' && this.action !== action) this.enterIdleAction(action, time);
  }

  get aim(): Aim {
    return this.aimCtl.aim;
  }

  /** The anchor the bot is holding or heading to. */
  get targetAnchor(): number {
    return this.action === 'reposition' || this.action === 'retreat' ? this.destinationAnchor : this.anchorIndex;
  }

  /** A teammate's callout reaches this bot (already delayed by the squad). */
  inform(position: Vec3, time: number): void {
    this.perception.receiveCallout(position, time);
  }

  step(input: BotPerceptionInput, dt: number): BotCommand {
    const { time, self, player } = input;
    this.lastPosition = { ...self.position };
    const eye = this.eye(self.position);
    const pv = this.previousVelocity;
    this.motion.acceleration = pv ? Math.hypot(self.velocity.x - pv.x, self.velocity.z - pv.z) / dt : 0;
    this.previousVelocity = { ...self.velocity };
    this.anticipate(time);
    this.perception.update(input, eye, this.aimCtl.aim, this.profile, dt);
    if (this.perception.detected && this.firstDetectionAt === null) this.firstDetectionAt = time;

    let targetAim: Aim | null = null;
    if (player && player.visibleFraction > 0) {
      if (time - this.lastVisibleAt >= SIGHTING_GAP) {
        this.sightingAt = time;
        this.sightingDelay = Number.isFinite(this.lastVisibleAt) ? time - this.lastVisibleAt : null;
      }
      this.lastVisibleAt = time;
      if (this.sightingAt !== null && time - this.sightingAt >= SIGHTING_DELAY) {
        if (this.habits && (this.team?.claimSighting?.(this.sightingAt, this) ?? true)) {
          this.habits.record?.(player.head);
          if (this.sightingDelay !== null) this.habits.recordDelay?.(this.sightingDelay);
        }
        this.sightingAt = null;
      }
      targetAim = aimAt(eye, player.head);
      if (this.previousTargetAim)
        this.targetRate = {
          yaw: wrapAngle(targetAim.yaw - this.previousTargetAim.yaw) / dt,
          pitch: (targetAim.pitch - this.previousTargetAim.pitch) / dt,
        };
      this.previousTargetAim = targetAim;
      this.history.push({ time, aim: targetAim, eye: { ...eye }, range: Math.hypot(player.head.x - eye.x, player.head.y - eye.y, player.head.z - eye.z) });
      if (this.history.length > HISTORY) this.history.shift();
    } else {
      this.previousTargetAim = null;
      this.history.length = 0;
      // Ducked back before the first-shot moment: that glimpse is not an entry point.
      this.sightingAt = null;
    }

    const utility = this.scoreActions(time, self.health);
    this.chooseAction(time, utility, eye, targetAim);

    // --- Aim -------------------------------------------------------------------
    let desired: Aim;
    let width = 0.01;
    if (this.action === 'engage' && targetAim && player) {
      desired = this.perceivedTarget(time, eye) ?? targetAim;
      width = headAngularRadius(eye, player.head);
      const drift = angularDistance(this.aimCtl.aim, desired);
      if (!this.aimCtl.flicking && drift > width * 6 && time - this.lastFlickAt > this.profile.reaction.mu) {
        this.aimCtl.startFlick(desired, this.targetRate, time, this.profile, width * 2, this.motion);
        this.lastFlickAt = time;
      }
    } else {
      desired = this.idleAim(eye, self.position);
    }
    this.motion.selfRate = this.selfRate(eye, self.velocity, desired, this.action === 'engage' && player ? player.head : this.idleReference(self.position));
    const aim = this.aimCtl.step(time, dt, desired, this.profile, this.motion);

    // --- Movement -----------------------------------------------------------------
    const speed = horizontalSpeed(self.velocity);
    let counterStrafe = false;
    let walk = false;
    if (this.action === 'engage') {
      if (this.strafe && time < this.strafe.until && targetAim) {
        // A/D between taps: sideways to the line of fire, so the opponent's aim has to follow.
        const d = aimToDirection(targetAim), n = Math.hypot(d.x, d.z) || 1;
        this.moveDirection = { x: (-d.z / n) * this.strafe.side, z: (d.x / n) * this.strafe.side };
      } else {
        if (this.strafe) {
          // Strafe over: counter-strafe now, so the next tap is taken standing.
          this.strafe = null;
          this.stop = { at: time, direction: null, crossedAt: null, release: this.rng.normal(0, this.profile.coupling.releaseNoise), done: false };
        }
        const cs = this.counterStrafe(time, self.velocity, speed);
        if (cs) { this.moveDirection = cs.direction; counterStrafe = cs.pressing; }
      }
      // else: before the stop starts (or for a run-and-gun bot), keep the previous input.
    } else {
      const goal = this.movementGoal(self.position);
      this.moveDirection = goal ? this.steer(self.position, self.velocity, goal) : { x: 0, z: 0 };
      walk = this.action === 'investigate' && this.style.patience > 0.5;
    }

    // --- Fire -----------------------------------------------------------------------
    let fire = false;
    let aimError: number | null = null;
    let hit: number | null = null;
    if (this.action === 'engage' && targetAim && player) {
      const perceived = this.perceivedTarget(time, eye) ?? targetAim;
      aimError = angularDistance(aim, perceived);
      // The shot leaves after this tick's keys act: judge the spread at the speed
      // the bot will have then, which a counter-strafe in progress is bringing down.
      // Only judged when a shot is possible at all (not mid-flick, tap interval over).
      if (!this.aimCtl.flicking && time - this.lastShot >= this.profile.fire.tapInterval) {
        const next = horizontalSpeed(integrateVelocity({ ...self.velocity }, { moveDirection: this.moveDirection, walk, crouch: false, speedScale: this.profile.movement.speedScale }, dt, this.movement));
        hit = this.headHitChance(aimError, width, next);
        fire = hit >= this.profile.fire.minHitChance && !this.betterToWait(time, hit, aimError, width, next);
      }
      if (fire) {
        this.lastShot = time;
        if (this.willStop && this.rng.chance(this.profile.coupling.strafe)) {
          // Alternate sides, but only onto ground the bot can stand on.
          const side = this.strafeSideToward(self.position, targetAim);
          if (side) this.strafe = { side, until: time + STRAFE_HOLD };
        }
      }
    }

    return {
      moveDirection: { ...this.moveDirection },
      counterStrafe,
      walk,
      crouch: false,
      aim: { ...aim },
      fire,
      action: this.action,
      debug: { detected: this.perception.detected, detectAt: this.perception.detectAt, aimError, hitChance: hit, utility },
    };
  }

  // ---------------------------------------------------------------------------

  private scoreActions(time: number, health: number): Partial<Record<BotAction, number>> {
    const p = this.perception, s = this.style;
    const anchor = this.anchors[this.anchorIndex]!;
    const heardRecency = p.heard ? Math.max(0, 1 - (time - p.heard.time) / ALERT_DURATION) : 0;
    const holdTime = this.action === 'hold' ? time - this.actionSince : 0;
    const u: Partial<Record<BotAction, number>> = {
      engage: p.detected ? 1.2 : 0,
      hold: 0.35 + 0.25 * s.patience,
      investigate: p.heard && !p.detected ? 0.1 + 0.75 * s.investigate * heardRecency : 0,
      reposition: !p.detected && time - p.lostContactAt < s.repositionWindow && this.anchors.length > 1 ? 0.55 + 0.2 * (1 - s.aggression) : 0,
      // Take turns: a second simultaneous peek mostly feeds the player a second duel.
      peek: anchor.peekTo && !p.detected ? s.aggression * Math.min(1, holdTime / (2 + 6 * s.patience)) * (this.team?.teammatesPeeking(this) ? 0.25 : 1) : 0,
      retreat: health < 60 && !p.detected ? 0.7 : 0,
    };
    if (this.forced && time < this.forced.until) u[this.forced.action] = Math.max(u[this.forced.action] ?? 0, 0.8);
    u[this.action] = (u[this.action] ?? 0) + HYSTERESIS;
    return u;
  }

  private chooseAction(time: number, utility: Partial<Record<BotAction, number>>, eye: Vec3, targetAim: Aim | null): void {
    let best: BotAction = this.action, bestScore = -Infinity;
    for (const [action, score] of Object.entries(utility) as [BotAction, number][])
      if (score > bestScore) { best = action; bestScore = score; }
    if (best === this.action) return;
    const preempt = best === 'engage';
    if (!preempt && time - this.actionSince < MIN_DWELL) return;

    if (best === 'engage') {
      if (!targetAim) return;
      this.action = best;
      this.actionSince = time;
      this.willStop = this.rng.chance(this.profile.fire.stopBeforeShoot);
      const width = Math.atan2(HEAD_RADIUS, 10) * 2;
      // Coordination: a skilled hand times the counter-strafe so the stop lands with
      // the flick; an unskilled one lands its aim first and only then starts braking.
      // The flick is aimed for that planned path, not for running on.
      const c = this.profile.coupling;
      const speed = this.previousVelocity ? horizontalSpeed(this.previousVelocity) : 0; // this tick's velocity
      const brakeTime = speed / this.movement.reverseAcceleration;
      const brakeAt = (d: number) => d - c.coordination * Math.min(d, brakeTime);
      const travel = this.willStop ? (d: number) => this.travelShare(speed, brakeAt(d), d) : undefined;
      const flick = this.aimCtl.startFlick(targetAim, this.targetRate, time, this.profile, this.perceivedWidth(eye) ?? width, travel ? { ...this.motion, travel } : this.motion);
      this.lastFlickAt = time;
      this.strafe = null;
      this.stop = this.willStop ? { at: time + brakeAt(flick), direction: null, crossedAt: null, release: this.rng.normal(0, c.releaseNoise), done: false } : null;
      return;
    }
    this.enterIdleAction(best, time);
  }

  /** Entry bookkeeping shared by utility transitions and host orders. */
  private enterIdleAction(action: Exclude<BotAction, 'engage'>, time: number): void {
    this.action = action;
    this.stop = null;
    this.strafe = null;
    this.actionSince = time;
    if (action === 'reposition' || action === 'retreat') this.destinationAnchor = this.pickOtherAnchor();
    if (action === 'hold') {
      this.anchorIndex = this.destinationAnchor;
      // A new anchor gets its own spot; coming back to the same one keeps it.
      if (this.holdSpot?.anchor !== this.anchorIndex) this.pickHoldSpot(this.anchorIndex);
    }
    this.team?.claimAnchor(this.targetAnchor, this);
    this.sampleHoldOffset();
    this.aimCtl.cancelFlick();
  }

  private perceivedWidth(eye: Vec3): number | null {
    const seen = this.perception.lastSeen;
    return seen ? headAngularRadius(eye, seen.position) * 2 : null;
  }

  /** How long (s) the target had been moving the same way at a steady clip, up to sighting `at`. */
  private steadyMotion(at: number): number {
    const h = this.history, seen = h[at]!;
    let dir: number | null = null, since = seen.time;
    for (let i = at; i > 0; i--) {
      const a = pointOf(h[i - 1]!), b = pointOf(h[i]!), dt = h[i]!.time - h[i - 1]!.time;
      if (dt <= 0) continue;
      const vx = (b.x - a.x) / dt, vz = (b.z - a.z) / dt;
      if (Math.hypot(vx, vz) < STEADY_SPEED) break;
      const d = Math.atan2(vz, vx);
      if (dir === null) dir = d;
      else if (Math.abs(wrapAngle(d - dir)) > 0.5) break;
      since = h[i - 1]!.time;
    }
    return seen.time - since;
  }

  /** Target direction as the bot saw it one visuomotor delay ago, carried on by pursuit. */
  private perceivedTarget(time: number, eye: Vec3): Aim | null {
    if (!this.history.length) return null;
    const lag = this.profile.reaction.mu * 0.5;
    let at = 0;
    for (let i = this.history.length - 1; i >= 0; i--) if (this.history[i]!.time <= time - lag) { at = i; break; }
    const seen = this.history[at]!;
    let point = pointOf(seen);
    this.pursuitShift = 0;
    // Pursuit: a target that has been moving steadily is followed where it is
    // now, not where it was a visuomotor delay ago. The bot extrapolates the
    // motion it saw over the last PURSUIT_WINDOW by that delay, as far as its
    // lead allows; a target that just stopped is overshot for that moment, as
    // a person's aim is.
    // Pursuit builds up over the first part of a steady movement, as a
    // person's eye and hand take that long to lock on to a moving target.
    const lead = this.profile.aim.lead * pursuitGain(this.steadyMotion(at));
    let from = at;
    while (from > 0 && seen.time - this.history[from - 1]!.time <= PURSUIT_WINDOW) from--;
    const span = seen.time - this.history[from]!.time;
    if (lead > 0 && span >= PURSUIT_WINDOW / 2) {
      // Velocity over each half of the window: the newer one is the speed, the
      // change between them the acceleration, so a target that is braking is
      // followed to where it stops rather than past it.
      let mid = from;
      while (mid < at && this.history[mid]!.time - this.history[from]!.time < span / 2) mid++;
      const a = pointOf(this.history[from]!), b = pointOf(this.history[mid]!);
      const h1 = this.history[mid]!.time - this.history[from]!.time, h2 = seen.time - this.history[mid]!.time;
      const tau = Math.max(0, time - seen.time);
      if (h1 > 0 && h2 > 0) {
        const shift = (axis: 'x' | 'y' | 'z') => {
          const v1 = (point[axis] - b[axis]) / h2, v0 = (b[axis] - a[axis]) / h1;
          const acc = (v1 - v0) / ((h1 + h2) / 2);
          // Constant acceleration until the velocity reaches zero, then stopped.
          const tStop = acc * v1 < 0 ? Math.min(tau, -v1 / acc) : tau;
          return (v1 * tStop + 0.5 * acc * tStop * tStop) * lead;
        };
        const moved = { x: point.x + shift('x'), y: point.y + shift('y'), z: point.z + shift('z') };
        this.pursuitShift = angularDistance(aimAt(eye, point), aimAt(eye, moved));
        point = moved;
      }
    }
    // Efference copy: the bot knows how far it has itself moved since that
    // sighting, so it re-projects the point from where its eye is now, and
    // takes the part of that shift its coordination accounts for.
    const then = aimAt(seen.eye, point), now = aimAt(eye, point), c = this.profile.coupling.compensation;
    return { yaw: then.yaw + wrapAngle(now.yaw - then.yaw) * c, pitch: then.pitch + (now.pitch - then.pitch) * c };
  }

  private idleAim(eye: Vec3, position: Vec3): Aim {
    const p = this.perception;
    if (this.action === 'investigate' && p.heard) return aimAt(eye, { ...p.heard.position, y: position.y + this.eyeHeight - 0.04 });
    if (this.action === 'retreat' && p.lastSeen) return aimAt(eye, p.lastSeen.position);
    const anchor = this.anchors[this.action === 'reposition' ? this.destinationAnchor : this.anchorIndex]!;
    return this.restAim(eye, anchor.watch);
  }

  /**
   * The counter-strafe as keys, not as a velocity target: from the scheduled
   * start the bot holds the key opposite to its motion at that moment, and
   * lets go around when speed falls under the accuracy threshold, early or
   * late by the tier's timing noise. Late release keeps pushing it back the
   * other way (over-strafe); early release leaves friction to finish the stop.
   * Returns null when there is nothing to do yet.
   */
  private counterStrafe(time: number, velocity: Vec3, speed: number): { direction: { x: number; z: number }; pressing: boolean } | null {
    const st = this.stop;
    if (!st || time < st.at) return null;
    if (st.done) return { direction: { x: 0, z: 0 }, pressing: false };
    const threshold = this.movement.accuracyVelocityThreshold * 0.85;
    if (!st.direction) {
      if (speed <= threshold) { st.done = true; return { direction: { x: 0, z: 0 }, pressing: false }; }
      st.direction = { x: -velocity.x / speed, z: -velocity.z / speed };
    }
    // Speed along the original direction of travel (negative once pushed back).
    const along = -(velocity.x * st.direction.x + velocity.z * st.direction.z);
    if (st.crossedAt === null && along <= threshold) st.crossedAt = time;
    // Early release: let go while still this fast, so friction has to finish the stop.
    const early = st.release < 0 && along <= threshold - st.release * this.movement.reverseAcceleration;
    if (early || (st.crossedAt !== null && time >= st.crossedAt + Math.max(0, st.release))) {
      st.done = true;
      return { direction: { x: 0, z: 0 }, pressing: false };
    }
    return { direction: st.direction, pressing: true };
  }

  /** Next A/D side (alternating) whose ground is walkable, or null if neither is. */
  private strafeSideToward(position: Vec3, targetAim: Aim): 1 | -1 | null {
    const d = aimToDirection(targetAim), n = Math.hypot(d.x, d.z) || 1;
    const first: 1 | -1 = this.strafeSide === 1 ? -1 : 1;
    for (const side of [first, -first as 1 | -1]) {
      const probe = { x: position.x + (-d.z / n) * side * STRAFE_PROBE, y: position.y, z: position.z + (d.x / n) * side * STRAFE_PROBE };
      if (this.world.isWalkable(probe)) { this.strafeSide = side; return side; }
    }
    return null;
  }

  /**
   * Share of `speed × duration` the bot still covers in `duration` seconds when
   * it starts counter-strafing after `brakeAt` seconds (constant reverse
   * acceleration until stopped).
   */
  private travelShare(speed: number, brakeAt: number, duration: number): number {
    if (speed < 1e-6 || duration <= 0) return 1;
    const a = this.movement.reverseAcceleration, coast = Math.min(brakeAt, duration);
    const t = Math.min(duration - coast, speed / a);
    return (speed * coast + speed * t - 0.5 * a * t * t) / (speed * duration);
  }

  /**
   * Fire now, or hold for the stop that is already on its way? Waiting buys the
   * standing spread but gives the opponent time to shoot first. A coordinated
   * bot weighs the two (it knows when its counter-strafe will land); a poorly
   * coordinated one barely sees the gain and fires on what it has.
   */
  private betterToWait(time: number, now: number, aimError: number, radius: number, speed: number): boolean {
    const st = this.stop, threshold = this.movement.accuracyVelocityThreshold;
    if (!st || st.done || speed <= threshold) return false;
    const start = Math.max(0, st.at - time);
    const brake = this.movement.reverseAcceleration;
    const wait = start + (speed - threshold) / brake;
    const still = this.headHitChance(aimError, radius, threshold);
    const gain = still * Math.max(0, 1 - THREAT_RATE * wait) - now;
    return this.profile.coupling.coordination * gain > WAIT_MARGIN;
  }

  /**
   * The bot's own estimate of the chance this tap hits the head: the aim's
   * distance from where the target is believed to be, the spread at the bot's
   * speed, and how far the target may have moved during the visuomotor delay
   * that the bot does not lead. How much of the movement spread it counts is
   * its coordination: a novice judges the shot by the crosshair alone and fires
   * on the run; a coordinated player knows moving shots scatter.
   */
  private headHitChance(aimError: number, radius: number, speed: number): number {
    const standing = spreadAt(0, { movement: this.movement });
    const spread = (standing + (spreadAt(speed, { movement: this.movement }) - standing) * this.profile.coupling.coordination) / Math.SQRT2;
    const other = Math.hypot(this.targetRate.yaw - this.motion.selfRate.yaw, this.targetRate.pitch - this.motion.selfRate.pitch);
    const delay = this.profile.reaction.mu * 0.5;
    const drift = other * delay * (1 - this.profile.aim.lead);
    // Own motion the hand does not cancel is the bot's own uncertainty too.
    const own = Math.hypot(this.motion.selfRate.yaw, this.motion.selfRate.pitch) * delay * (1 - this.profile.coupling.compensation);
    // The target may have braked or turned since the sighting the pursuit ran
    // ahead from: the further ahead, the less sure the bot is where it is.
    const doubt = this.pursuitShift * PURSUIT_DOUBT;
    return hitChance(aimError, Math.hypot(spread, drift, own, doubt, this.profile.aim.jitter), radius);
  }

  /** The point the idle aim is about: what the bot listens toward, its last sighting, or its anchor's watch. */
  private idleReference(position: Vec3): Vec3 {
    const p = this.perception;
    if (this.action === 'investigate' && p.heard) return p.heard.position;
    if (this.action === 'retreat' && p.lastSeen) return p.lastSeen.position;
    return this.anchors[this.action === 'reposition' ? this.destinationAnchor : this.anchorIndex]!.watch;
  }

  /**
   * Bearing rate (rad/s) that the bot's own velocity causes toward a point at
   * the reference's distance along the current aim: strafing 5 m/s past a head
   * 10 m away swings it by about 0.5 rad/s.
   */
  private selfRate(eye: Vec3, velocity: Vec3, aim: Aim, reference: Vec3): Aim {
    if (Math.abs(velocity.x) + Math.abs(velocity.z) < 1e-6) return { yaw: 0, pitch: 0 };
    const r = Math.max(0.5, Math.hypot(reference.x - eye.x, reference.y - eye.y, reference.z - eye.z));
    const d = aimToDirection(aim);
    const point = { x: eye.x + d.x * r, y: eye.y + d.y * r, z: eye.z + d.z * r };
    const h = 0.01;
    const now = aimAt(eye, point), next = aimAt({ x: eye.x + velocity.x * h, y: eye.y, z: eye.z + velocity.z * h }, point);
    return { yaw: wrapAngle(next.yaw - now.yaw) / h, pitch: (next.pitch - now.pitch) / h };
  }

  private restAim(eye: Vec3, watch: Vec3): Aim {
    const a = this.watchAim(eye, watch);
    return { yaw: a.yaw + this.holdOffset.yaw, pitch: a.pitch + this.holdOffset.pitch };
  }

  /**
   * The player usually re-peeks a steady time after ducking out: be alert
   * around then (faster reaction, as after hearing a step). Needs a habit model
   * with consistent timing; tiers without habit reading skip it.
   */
  private anticipate(time: number): void {
    if (!this.habits?.delayWindow || this.profile.adaptation <= 0 || !Number.isFinite(this.lastVisibleAt)) return;
    const w = this.habits.delayWindow();
    if (!w) return;
    const since = time - this.lastVisibleAt;
    if (since >= w[0] - ANTICIPATE_MARGIN && since <= w[1] + ANTICIPATE_MARGIN) this.perception.expectContact(time + 0.1);
  }

  /**
   * Direction to hold: the anchor's watch point, pulled toward the player's
   * usual entry when the habit model is confident and the tier reads habits.
   */
  private watchAim(eye: Vec3, watch: Vec3): Aim {
    const k = this.profile.adaptation;
    if (!this.habits || k <= 0) return aimAt(eye, watch);
    const v = this.habits.version, c = this.habitCache;
    // The habit model changes only on a new sighting; the bot's eye only when it moves.
    if (v !== undefined && c && c.version === v && c.watch === watch && Math.abs(c.eye.x - eye.x) + Math.abs(c.eye.y - eye.y) + Math.abs(c.eye.z - eye.z) < 0.01)
      return c.aim;
    const aim = this.biasedWatchAim(this.habits, eye, watch, k);
    if (v !== undefined) this.habitCache = { version: v, eye: { ...eye }, watch, aim };
    return aim;
  }

  private biasedWatchAim(habits: HabitSource, eye: Vec3, watch: Vec3, k: number): Aim {
    const base = aimAt(eye, watch);
    const guess = habits.predict((p) => angularDistance(base, aimAt(eye, p)) <= HABIT_FIELD);
    if (!guess) return base;
    const w = k * guess.confidence * Math.min(1, Math.max(0, (guess.probability - 0.3) / 0.4));
    if (w <= 0) return base;
    const g = aimAt(eye, guess.position);
    return { yaw: base.yaw + wrapAngle(g.yaw - base.yaw) * w, pitch: base.pitch + (g.pitch - base.pitch) * w };
  }

  /**
   * Off-angle: with the tier's chance, hold from a spot 0.8–1.8 m to the side
   * of the anchor (across the line to its watch point) that is walkable and
   * still sees the watch point. Players pre-aim the usual spot, so the bot is
   * found a flick away from where they expected it.
   */
  private pickHoldSpot(index: number): void {
    this.holdSpot = null;
    const chance = this.profile.offAngle ?? 0;
    if (chance <= 0 || !this.spotRng.chance(chance)) return;
    const anchor = this.anchors[index]!;
    const dx = anchor.watch.x - anchor.position.x, dz = anchor.watch.z - anchor.position.z, n = Math.hypot(dx, dz);
    if (n < 1e-6) return;
    const distance = this.spotRng.range(OFF_ANGLE_MIN, OFF_ANGLE_MAX);
    const first: 1 | -1 = this.spotRng.chance(0.5) ? 1 : -1;
    for (const side of [first, -first]) {
      const position = { x: anchor.position.x + (-dz / n) * side * distance, y: anchor.position.y, z: anchor.position.z + (dx / n) * side * distance };
      if (this.world.isWalkable(position) && this.world.lineOfSight(this.eye(position), anchor.watch)) {
        this.holdSpot = { anchor: index, position };
        return;
      }
    }
  }

  private sampleHoldOffset(): void {
    const e = this.profile.crosshairPlacementError / Math.SQRT2;
    this.holdOffset = { yaw: this.rng.normal(0, e), pitch: this.rng.normal(0, e) };
  }

  private movementGoal(position: Vec3): Vec3 | null {
    const p = this.perception;
    switch (this.action) {
      case 'hold': return this.holdPoint;
      case 'peek': { const a = this.anchors[this.anchorIndex]!; return a.peekTo ?? a.position; }
      case 'reposition':
      case 'retreat': return this.anchors[this.destinationAnchor]!.position;
      case 'investigate': {
        if (!p.heard || horizontalDistance(p.heard.position, position) < 3) return null;
        return p.heard.position;
      }
      default: return null;
    }
  }

  /** Head for the goal, releasing input early enough that braking ends on it. */
  private steer(position: Vec3, velocity: Vec3, goal: Vec3): { x: number; z: number } {
    const dx = goal.x - position.x, dz = goal.z - position.z, d = Math.hypot(dx, dz);
    const v = horizontalSpeed(velocity);
    const stopping = (v * v) / (2 * (this.movement.groundDeceleration + this.movement.friction * v)) + 0.05;
    if (d < 0.2 || d <= stopping) return { x: 0, z: 0 };
    const step = { x: position.x + (dx / d) * 0.3, y: position.y, z: position.z + (dz / d) * 0.3 };
    if (!this.world.isWalkable(step)) return { x: 0, z: 0 };
    return { x: dx / d, z: dz / d };
  }

  private pickOtherAnchor(): number {
    if (this.anchors.length < 2) return this.anchorIndex;
    const others = this.anchors.map((_, i) => i).filter((i) => i !== this.anchorIndex);
    const free = this.team ? others.filter((i) => this.team!.anchorFree(i, this)) : others;
    return this.rng.pick(free.length ? free : others);
  }

  private eye(position: Vec3): Vec3 {
    return { x: position.x, y: position.y + this.eyeHeight, z: position.z };
  }
}

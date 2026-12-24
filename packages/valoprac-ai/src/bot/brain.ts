import { aimAt, aimToDirection, angularDistance, horizontalDistance, horizontalSpeed, wrapAngle, type Aim, type Vec3 } from '../shared/math.ts';
import { SeededRandom } from '../shared/rng.ts';
import { AimController, type SelfMotion } from './aim.ts';
import { HEAD_RADIUS, hitChance, spreadAt } from './motor.ts';
import type { HabitSource } from './habits.ts';
import { Belief } from './belief.ts';
import { Feet, sideways } from './feet.ts';
import { EYE_HEIGHT_CROUCHED, EYE_HEIGHT_STANDING, integrateVelocity, VALOPRAC_MOVEMENT, type MovementParams } from './movement.ts';
import { PEEK_KINDS, PeekMove, type PeekChooser, type PeekKind, type PeekOrder } from './peek.ts';
import { ALERT_DURATION, Perception, type Memory } from './perception.ts';
import { reactionMedian, STYLES, type BotSkillProfile, type BotStyle } from './profiles.ts';
import { TargetTrack } from './target.ts';
import type { Anchor, BotAction, BotCommand, BotPerceptionInput, BotWorld } from './types.ts';

const HYSTERESIS = 0.1;
const MIN_DWELL = 0.25;          // s
/** Share of the pursuit's look-ahead the bot counts as uncertainty in where the target is. */
const PURSUIT_DOUBT = 0.15;
const SIGHTING_GAP = 1;          // s unseen before a reappearance counts as a new sighting
const SIGHTING_DELAY = 0.2;      // s after appearing: where the first shot is taken, not where cover ends
const ANTICIPATE_MARGIN = 0.3;  // s around the player's usual re-peek window
const STRAFE_DOUBT = 2;
/** s of A or D between taps before counter-strafing: short and uneven, so it cannot be led. */
const STRAFE_MIN = 0.08, STRAFE_MAX = 0.16;
/** A strafe is over by this share of the tap interval, so that it does not delay the next tap. */
const STRAFE_FIT = 0.8;
const THREAT_RATE = 4;            // /s: chance per second of being shot first while holding fire in a duel
const WAIT_MARGIN = 0.05;        // a wait must be judged this much better than firing now
const LEAD = 1;                  // share of the reaction the held aim runs ahead of an appearance
const CLICK_POINT = 0.7;        // share of a flick after which the crosshair is close enough to click
const PEEK_CLICK = 0.08;         // s from noticing the player to the click on a planned peek
const PEEK_PAUSE = 0.25;         // s a planned peek stands still for before moving on
const SPOT_LOOKS = 5;            // hold spots compared before taking one
const DUCK_MIN = 0.35, DUCK_MAX = 0.8; // s a duck in a fight lasts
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
  /** Picks how each peek is done, and may learn what works on this player. Without it the bot runs straight out. */
  peeks?: PeekChooser;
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
  /** Own stream for the timing of peeks. */
  private readonly peekRng: SeededRandom;
  private readonly aimCtl: AimController;
  private readonly anchors: readonly Anchor[];
  private readonly world: BotWorld;
  private readonly movement: MovementParams;
  private readonly eyeHeight: number;
  private readonly habits: HabitSource | null;
  private lastVisibleAt = -Infinity;
  private sightingAt: number | null = null;
  private sightingDelay: number | null = null;
  private habitCache: { version: number; eye: Vec3; watch: Vec3; entry: { aim: Aim; trust: number } | null } | null = null;
  private actionSince = 0;
  private holdOffset: Aim = { yaw: 0, pitch: 0 };
  private willStop = true;
  /** Sideways strafe between taps: which side, and until when the key is held. */
  private strafe: { side: 1 | -1; until: number } | null = null;
  private readonly feet: Feet;
  private readonly track = new TargetTrack();
  private readonly belief: Belief;
  /** The sound or callout last passed on to the belief. */
  private lastCue: Memory | null = null;
  private wasDetected = false;
  private lastShot = -Infinity;
  /** The bot's estimate that none of its taps in this fight has hit the head. */
  private unsettled = 1;
  /** Hit chance judged for the latest shot opportunity. */
  private lastHit = 0;
  /** A click already on its way: when it lands. */
  private clickAt: number | null = null;
  /** Whether the spot being peeked was in view last tick (null: not peeking yet). */
  private spotOpen: boolean | null = null;
  private peekStopUntil = -Infinity;
  /** How the current peek is done; null for the plain run to the peek spot. */
  private peekKind: PeekKind | null = null;
  private peekPlain = false;
  private ordered = false;
  private peek: PeekMove | null = null;
  private readonly peeks: PeekChooser | null;
  /** The kind of peek last carried out (null: none, or the plain run), for whoever keeps the score. */
  peekedAs: PeekKind | null = null;
  private peekOrder: PeekOrder | null = null;
  private duckUntil = -Infinity;
  private ducking = false;
  private lastFlickAt = -Infinity;
  private moveDirection = { x: 0, z: 0 };
  private destinationAnchor: number;
  private previousVelocity: Vec3 | null = null;
  private previousEyeHeight: number | null = null;
  private motion: SelfMotion = { selfRate: { yaw: 0, pitch: 0 }, acceleration: 0 };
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
    this.feet = new Feet(this.movement, this.world);
    this.eyeHeight = config.eyeHeight ?? EYE_HEIGHT_STANDING;
    this.habits = config.habits ?? null;
    this.peeks = config.peeks ?? null;
    this.rng = new SeededRandom(config.seed);
    this.perception = new Perception(this.rng.fork(1));
    this.anchorIndex = this.destinationAnchor = (config.startAnchor ?? 0) % config.anchors.length;
    this.belief = new Belief(this.world, this.rng.fork(4));
    this.sampleHoldOffset();
    this.spotRng = this.rng.fork(3);
    this.peekRng = new SeededRandom(config.seed ^ 0x3c6ef372);
    this.pickHoldSpot(this.anchorIndex);
    const anchor = this.anchors[this.anchorIndex]!;
    const start = this.eye(this.holdPoint);
    const at = this.belief.aimFor(aimAt(start, anchor.watch), 0, null, this.usualEntry(start, anchor.watch));
    this.aimCtl = new AimController({ yaw: at.yaw + this.holdOffset.yaw, pitch: at.pitch + this.holdOffset.pitch }, this.rng.fork(2));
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

  /** Swap mechanical skill between rounds (e.g. from the matchmaker). */
  setProfile(profile: BotSkillProfile): void {
    this.profile = profile;
  }

  /**
   * Host/script order, e.g. a sequenced drill telling this defender to peek now.
   * The order outranks every action except engaging a detected player.
   * `peek` picks how a peek is done (see PeekKind); without it the bot runs straight out.
   */
  command(action: Exclude<BotAction, 'engage'>, time: number, duration = Infinity, peek: PeekKind | null = null): void {
    this.forced = { action, until: time + duration };
    this.peekKind = peek;
    this.ordered = peek !== null;
    this.peekPlain = false;
    this.peek = this.peekOrder = null;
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
    const eye = this.eye(self.position, self.crouch);
    const pv = this.previousVelocity;
    this.motion.acceleration = pv ? Math.hypot(self.velocity.x - pv.x, self.velocity.z - pv.z) / dt : 0;
    this.previousVelocity = { ...self.velocity };
    this.anticipate(time);
    this.perception.update(input, eye, this.aimCtl.aim, this.profile, dt);
    if (this.perception.detected && this.firstDetectionAt === null) this.firstDetectionAt = time;

    this.informBelief(time, eye);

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
      targetAim = this.track.see(time, dt, eye, player.head);
    } else {
      this.track.lose();
      // Ducked back before the first-shot moment: that glimpse is not an entry point.
      this.sightingAt = null;
    }

    this.peekOrder = this.action === 'peek' ? this.peekMove(self.position, self.crouch !== undefined)?.step(time, self.position) ?? null : null;
    const utility = this.scoreActions(time, self.health);
    this.chooseAction(time, utility, eye, targetAim);

    // --- Aim -------------------------------------------------------------------
    let desired: Aim;
    let width = 0.01;
    if (this.action === 'engage' && targetAim && player) {
      desired = this.track.perceived(time, eye, this.profile) ?? targetAim;
      width = headAngularRadius(eye, player.head);
      const drift = angularDistance(this.aimCtl.aim, desired);
      if (!this.aimCtl.flicking && drift > width * 6 && time - this.lastFlickAt > this.profile.reaction.mu) {
        this.aimCtl.startFlick(desired, this.track.rate, time, this.profile, width * 2, this.motion);
        this.lastFlickAt = time;
      }
    } else {
      desired = this.idleAim(time, eye, self.position, self.velocity);
    }
    this.motion.selfRate = this.selfRate(eye, { ...self.velocity, y: this.previousEyeHeight === null ? 0 : (eye.y - this.previousEyeHeight) / dt }, desired, this.action === 'engage' && player ? player.head : this.idleReference(self.position));
    this.previousEyeHeight = eye.y;
    const aim = this.aimCtl.step(time, dt, desired, this.profile, this.motion);

    this.ducking = this.action === 'engage' ? time < this.duckUntil : !!this.peekOrder?.crouch && self.crouch !== undefined;

    // --- Movement -----------------------------------------------------------------
    let counterStrafe = false;
    let walk = false;
    if (this.action === 'engage') {
      if (this.strafe && time < this.strafe.until && targetAim) {
        // A/D between taps: sideways to the line of fire, so the opponent's aim has to follow.
        this.moveDirection = sideways(targetAim, this.strafe.side);
      } else {
        if (this.strafe) {
          // Strafe over: counter-strafe now, so the next tap is taken standing.
          this.strafe = null;
          this.feet.plan(time, this.rng.normal(0, this.profile.coupling.releaseNoise));
        }
        const cs = this.feet.counterStrafe(time, self.velocity);
        if (cs) { this.moveDirection = cs.direction; counterStrafe = cs.pressing; }
      }
      // else: before the stop starts (or for a run-and-gun bot), keep the previous input.
    } else {
      const goal = this.movementGoal(self.position);
      this.moveDirection = goal ? this.feet.steer(self.position, self.velocity, goal) : { x: 0, z: 0 };
      if (this.action === 'peek') {
        if (!this.peekOrder?.baiting) this.planPeekStop(time, eye, self.velocity);
        const cs = this.feet.counterStrafe(time, self.velocity);
        if (cs && time < this.peekStopUntil) { this.moveDirection = cs.direction; counterStrafe = cs.pressing; }
        else if (cs) this.feet.stop = null;
      }
      walk = this.action === 'investigate' ? this.style.patience > 0.5 : !!this.peekOrder?.walk;
    }

    // --- Fire -----------------------------------------------------------------------
    let fire = false;
    let aimError: number | null = null;
    let hit: number | null = null;
    if (this.action === 'engage' && targetAim && player) {
      const perceived = this.track.perceived(time, eye, this.profile) ?? targetAim;
      aimError = angularDistance(aim, perceived);
      // The shot leaves after this tick's keys act: judge the spread at the speed
      // the bot will have then, which a counter-strafe in progress is bringing down.
      // Only judged when a shot is possible at all (not mid-flick, tap interval over).
      // Late in a flick the crosshair is all but there: the click may be timed to
      // its arrival, as far as the hand can place a click (sense.clickTiming).
      const sloppy = this.profile.sense?.clickTiming ?? Infinity, sweep = this.aimCtl.flickSpeed(time);
      if (this.clickAt !== null) {
        fire = time >= this.clickAt;
      } else if ((!this.aimCtl.flicking || Number.isFinite(sloppy)) && time - this.lastShot >= this.profile.fire.tapInterval) {
        const next = horizontalSpeed(integrateVelocity({ ...self.velocity }, { moveDirection: this.moveDirection, walk, crouch: this.ducking, speedScale: this.profile.movement.speedScale }, dt, this.movement));
        hit = this.headHitChance(aimError, width, next, sweep > 0 ? sweep * sloppy : 0);
        this.lastHit = hit;
        fire = hit >= this.profile.fire.minHitChance && !this.betterToWait(time, hit, aimError, width, next);
        if (fire && sweep > 0) {
          this.clickAt = time + Math.abs(this.rng.normal(0, sloppy));
          fire = time >= this.clickAt;
        }
      }
      if (fire) {
        this.lastShot = time;
        this.clickAt = null;
        if (self.crouch !== undefined && !this.ducking && this.rng.chance(this.profile.sense?.crouch ?? 0)) this.duckUntil = time + this.rng.range(DUCK_MIN, DUCK_MAX);
        // A tap that probably misses is best followed by another; it is when the taps
        // should have settled it and have not that being hard to hit pays.
        this.unsettled *= 1 - (hit ?? this.lastHit);
        if (this.willStop && this.rng.chance(this.profile.coupling.strafe * (1 - this.unsettled) ** STRAFE_DOUBT)) {
          // Alternate sides, but only onto ground the bot can stand on.
          const side = this.feet.nextSide(self.position, targetAim);
          if (side && this.strafePays(time, width)) this.strafe = { side, until: time + Math.min(this.rng.range(STRAFE_MIN, STRAFE_MAX), STRAFE_FIT * this.profile.fire.tapInterval) };
        }
      }
    }

    return {
      moveDirection: { ...this.moveDirection },
      counterStrafe,
      walk,
      crouch: this.ducking,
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
      // Showing a shoulder to draw a shot: leave even if the player was seen.
      engage: p.detected && !this.peekOrder?.baiting ? 1.2 : 0,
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
      // The click comes when the crosshair is close enough, a little before the
      // flick ends, so that is when a bot that times its clicks wants to be still.
      const ready = Number.isFinite(this.profile.sense?.clickTiming ?? Infinity) ? CLICK_POINT : 1;
      const brakeAt = (d: number) => ready * d - c.coordination * Math.min(ready * d, brakeTime);
      const travel = this.willStop ? (d: number) => this.feet.travelShare(speed, brakeAt(d), d) : undefined;
      const flick = this.aimCtl.startFlick(targetAim, this.track.rate, time, this.profile, this.perceivedWidth(eye) ?? width, travel ? { ...this.motion, travel } : this.motion);
      this.lastFlickAt = time;
      // A swing that came out ducking stays down for the first taps.
      if (this.ducking) this.duckUntil = time + this.rng.range(DUCK_MIN, DUCK_MAX);
      this.unsettled = 1;
      this.strafe = null;
      // Already stopping for a planned peek: that stop stands.
      if (this.feet.stop && !this.feet.stop.done && time >= this.feet.stop.at) { /* keep it */ }
      else if (this.willStop) this.feet.plan(time + brakeAt(flick), this.rng.normal(0, c.releaseNoise));
      else this.feet.stop = null;
      return;
    }
    this.enterIdleAction(best, time);
  }

  /** Entry bookkeeping shared by utility transitions and host orders. */
  private enterIdleAction(action: Exclude<BotAction, 'engage'>, time: number): void {
    this.action = action;
    this.feet.stop = null;
    this.strafe = null;
    this.clickAt = null;
    this.spotOpen = null;
    this.duckUntil = -Infinity;
    this.actionSince = time;
    if (action === 'peek') {
      // Out again from wherever the bot stands now. Its own choice is made afresh, an ordered kind stands.
      this.peek = null;
      this.peekPlain = false;
      if (this.peeks && !this.ordered) this.peekKind = null;
    }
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

  /** The peek under way, set up from where the bot stands when it starts. */
  private peekMove(position: Vec3, canCrouch: boolean): PeekMove | null {
    if (this.peek) return this.peek;
    const a = this.anchors[this.anchorIndex]!;
    if (!a.peekTo) return null;
    if (!this.peekKind && this.peeks && !this.peekPlain) {
      // A bot that does not read situations just runs out; one that partly does, sometimes.
      this.peekPlain = !this.peekRng.chance(this.profile.sense?.read ?? 0);
      if (!this.peekPlain) this.peekKind = this.peeks.choose(this.peekRng, canCrouch ? PEEK_KINDS : PEEK_KINDS.filter((k) => k !== 'crouch'));
    }
    if (!this.peekKind) return null;
    this.peekedAs = this.peekKind;
    return (this.peek = new PeekMove(this.peekKind, { ...position }, a.peekTo, a.watch, this.eyeHeight, this.world, this.peekRng));
  }

  /**
   * A planned peek: the bot knows which spot it is swinging out on, so the
   * moment that spot comes into view it already knows when it will want to be
   * still, one reaction and a short correction later, and stops for that
   * instead of waiting to have seen someone. If nobody is there it moves on.
   */
  private planPeekStop(time: number, eye: Vec3, velocity: Vec3): void {
    const plan = this.profile.sense?.read ?? 0, watch = this.anchors[this.anchorIndex]!.watch;
    if (plan <= 0) return;
    const open = this.world.lineOfSight(eye, watch);
    if (open && this.spotOpen === false && this.rng.chance(plan)) {
      const c = this.profile.coupling, brake = horizontalSpeed(velocity) / this.movement.reverseAcceleration;
      const act = reactionMedian(this.profile.reaction) * this.profile.alertFactor + PEEK_CLICK;
      const at = time + Math.max(0, act - brake * c.coordination) + Math.abs(this.rng.normal(0, c.releaseNoise));
      this.feet.plan(at, this.rng.normal(0, c.releaseNoise));
      this.peekStopUntil = at + brake + PEEK_PAUSE;
    }
    this.spotOpen = open;
  }

  private perceivedWidth(eye: Vec3): number | null {
    const seen = this.perception.lastSeen;
    return seen ? headAngularRadius(eye, seen.position) * 2 : null;
  }

  private idleAim(time: number, eye: Vec3, position: Vec3, velocity: Vec3): Aim {
    const p = this.perception;
    if (this.action === 'investigate' && p.heard) return aimAt(eye, { ...p.heard.position, y: position.y + this.eyeHeight - 0.04 });
    if (this.action === 'retreat' && p.lastSeen) return aimAt(eye, p.lastSeen.position);
    const anchor = this.anchors[this.action === 'reposition' ? this.destinationAnchor : this.anchorIndex]!;
    const read = this.profile.sense?.read ?? 0;
    // The watch point this bot was given, what the map and the sounds suggest, and
    // where this player usually shows, weighed as one question: which one spot to watch.
    const at = this.belief.aimFor(aimAt(eye, anchor.watch), read, read > 0 ? {
      time, eye, velocity, watch: anchor.watch, aim: this.aimCtl.aim, ground: position.y,
      lead: LEAD * reactionMedian(this.profile.reaction), attacking: this.action === 'peek',
    } : null, this.usualEntry(eye, anchor.watch));
    return { yaw: at.yaw + this.holdOffset.yaw, pitch: at.pitch + this.holdOffset.pitch };
  }

  /** Pass what the bot saw or heard on to its estimate of where the player is. */
  private informBelief(time: number, eye: Vec3): void {
    const p = this.perception;
    if (this.wasDetected && !p.detected && p.lastSeen) this.belief.saw(p.lastSeen.position, p.lastSeen.velocity, time);
    this.wasDetected = p.detected;
    if (p.heard && p.heard !== this.lastCue) {
      this.lastCue = p.heard;
      if (!p.detected) this.belief.heard(p.heard.position, eye, time, 0.12 - 0.09 * (this.profile.sense?.read ?? 0));
    }
  }

  /**
   * Fire now, or hold for the stop that is already on its way? Waiting buys the
   * standing spread but gives the opponent time to shoot first. A coordinated
   * bot weighs the two (it knows when its counter-strafe will land); a poorly
   * coordinated one barely sees the gain and fires on what it has.
   */
  private betterToWait(time: number, now: number, aimError: number, radius: number, speed: number): boolean {
    const st = this.feet.stop, threshold = this.movement.accuracyVelocityThreshold;
    if (!st || st.done || speed <= threshold) return false;
    const start = Math.max(0, st.at - time);
    const brake = this.movement.reverseAcceleration;
    const wait = start + (speed - threshold) / brake;
    const still = this.headHitChance(aimError, radius, threshold);
    const gain = still * Math.max(0, 1 - THREAT_RATE * wait) - now;
    return this.profile.coupling.coordination * gain > WAIT_MARGIN;
  }

  /**
   * Whether to press A or D now. Standing, a strafe makes the opponent's aim
   * follow. Ducked, the bot is slow and its head has already moved: a strafe
   * is worth it only to someone who would also shoot at that speed; anyone who
   * has to stop first only delays the next tap.
   */
  private strafePays(time: number, width: number): boolean {
    if (!this.ducking && time >= this.duckUntil) return true;
    const m = this.movement;
    return this.headHitChance(0, width, m.maxSpeed * m.crouchModifier * this.profile.movement.speedScale) >= this.profile.fire.minHitChance;
  }

  /**
   * The bot's own estimate of the chance this tap hits the head: the aim's
   * distance from where the target is believed to be, the spread at the bot's
   * speed, and how far the target may have moved during the visuomotor delay
   * that the bot does not lead. How much of the movement spread it counts is
   * its coordination: a novice judges the shot by the crosshair alone and fires
   * on the run; a coordinated player knows moving shots scatter.
   */
  private headHitChance(aimError: number, radius: number, speed: number, extra = 0): number {
    const standing = spreadAt(0, { movement: this.movement });
    const spread = (standing + (spreadAt(speed, { movement: this.movement }) - standing) * this.profile.coupling.coordination) / Math.SQRT2;
    const other = Math.hypot(this.track.rate.yaw - this.motion.selfRate.yaw, this.track.rate.pitch - this.motion.selfRate.pitch);
    const delay = this.profile.reaction.mu * 0.5;
    const drift = other * delay * (1 - this.track.lead);
    // Own motion the hand does not cancel is the bot's own uncertainty too.
    const own = Math.hypot(this.motion.selfRate.yaw, this.motion.selfRate.pitch) * delay * (1 - this.profile.coupling.compensation);
    // The target may have braked or turned since the sighting the pursuit ran
    // ahead from: the further ahead, the less sure the bot is where it is.
    const doubt = this.track.shift * PURSUIT_DOUBT;
    return hitChance(aimError, Math.hypot(spread, drift, own, doubt, extra, this.profile.aim.jitter), radius);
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
    if (Math.abs(velocity.x) + Math.abs(velocity.y) + Math.abs(velocity.z) < 1e-6) return { yaw: 0, pitch: 0 };
    const r = Math.max(0.5, Math.hypot(reference.x - eye.x, reference.y - eye.y, reference.z - eye.z));
    const d = aimToDirection(aim);
    const point = { x: eye.x + d.x * r, y: eye.y + d.y * r, z: eye.z + d.z * r };
    const h = 0.01;
    const now = aimAt(eye, point), next = aimAt({ x: eye.x + velocity.x * h, y: eye.y + velocity.y * h, z: eye.z + velocity.z * h }, point);
    return { yaw: wrapAngle(next.yaw - now.yaw) / h, pitch: (next.pitch - now.pitch) / h };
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
   * The player's usual entry near the watch point and how far to trust it: when
   * the habit model is confident and the tier reads habits. Null without one.
   */
  private usualEntry(eye: Vec3, watch: Vec3): { aim: Aim; trust: number } | null {
    const k = this.profile.adaptation;
    if (!this.habits || k <= 0) return null;
    const v = this.habits.version, c = this.habitCache;
    // The habit model changes only on a new sighting; the bot's eye only when it moves.
    if (v !== undefined && c && c.version === v && c.watch === watch && Math.abs(c.eye.x - eye.x) + Math.abs(c.eye.y - eye.y) + Math.abs(c.eye.z - eye.z) < 0.01)
      return c.entry;
    const base = aimAt(eye, watch);
    const guess = this.habits.predict((p) => angularDistance(base, aimAt(eye, p)) <= HABIT_FIELD);
    const trust = guess ? k * guess.confidence * Math.min(1, Math.max(0, (guess.probability - 0.3) / 0.4)) : 0;
    const entry = guess && trust > 0 ? { aim: aimAt(eye, guess.position), trust } : null;
    if (v !== undefined) this.habitCache = { version: v, eye: { ...eye }, watch, entry };
    return entry;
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
    const read = this.profile.sense?.read ?? 0;
    let least = Infinity;
    // Someone who reads the map compares a few spots and takes the one open to
    // the fewest approaches; otherwise the first that works will do.
    for (let look = 0; look < (read > 0 ? SPOT_LOOKS : 1); look++) {
      const distance = this.spotRng.range(OFF_ANGLE_MIN, OFF_ANGLE_MAX);
      const first: 1 | -1 = this.spotRng.chance(0.5) ? 1 : -1;
      for (const side of [first, -first]) {
        const position = { x: anchor.position.x + (-dz / n) * side * distance, y: anchor.position.y, z: anchor.position.z + (dx / n) * side * distance };
        if (!this.world.isWalkable(position) || !this.world.lineOfSight(this.eye(position), anchor.watch)) continue;
        const open = read > 0 ? this.openness(position, anchor.watch) * read + this.spotRng.range(0, 0.1) : 0;
        if (open < least) { least = open; this.holdSpot = { anchor: index, position }; }
        break;
      }
    }
  }

  /** Share of the ground around the watch point that can see (and shoot) a bot standing at `position`. */
  private openness(position: Vec3, watch: Vec3): number {
    const eye = this.eye(position);
    let seen = 0, ground = 0;
    for (let ring = 1; ring <= 3; ring++)
      for (let k = 0; k < 8; k++) {
        const a = (k + ring / 3) * (Math.PI / 4), p = { x: watch.x + Math.sin(a) * ring * 1.3, y: watch.y, z: watch.z + Math.cos(a) * ring * 1.3 };
        if (!this.world.isWalkable({ ...p, y: position.y })) continue;
        ground++;
        if (this.world.lineOfSight(eye, p)) seen++;
      }
    return ground ? seen / ground : 0;
  }

  private sampleHoldOffset(): void {
    const e = this.profile.crosshairPlacementError / Math.SQRT2;
    this.holdOffset = { yaw: this.rng.normal(0, e), pitch: this.rng.normal(0, e) };
  }

  private movementGoal(position: Vec3): Vec3 | null {
    const p = this.perception;
    switch (this.action) {
      case 'hold': return this.holdPoint;
      case 'peek': { if (this.peekOrder) return this.peekOrder.goal; const a = this.anchors[this.anchorIndex]!; return a.peekTo ?? a.position; }
      case 'reposition':
      case 'retreat': return this.anchors[this.destinationAnchor]!.position;
      case 'investigate': {
        if (!p.heard || horizontalDistance(p.heard.position, position) < 3) return null;
        return p.heard.position;
      }
      default: return null;
    }
  }

  private pickOtherAnchor(): number {
    if (this.anchors.length < 2) return this.anchorIndex;
    const others = this.anchors.map((_, i) => i).filter((i) => i !== this.anchorIndex);
    const free = this.team ? others.filter((i) => this.team!.anchorFree(i, this)) : others;
    return this.rng.pick(free.length ? free : others);
  }

  private eye(position: Vec3, crouch = 0): Vec3 {
    return { x: position.x, y: position.y + this.eyeHeight + (EYE_HEIGHT_CROUCHED - EYE_HEIGHT_STANDING) * crouch, z: position.z };
  }
}

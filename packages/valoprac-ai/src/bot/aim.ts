import { angularDistance, wrapAngle, type Aim } from '../shared/math.ts';
import type { SeededRandom } from '../shared/rng.ts';
import type { BotSkillProfile } from './profiles.ts';

/** Minimum-jerk position profile for a normalized time τ ∈ [0,1]. */
export const minimumJerk = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 - 15 * t + 6 * t * t));

/** Fitts' law movement time for amplitude D and target width W (radians). */
export function fittsTime(profile: BotSkillProfile, amplitude: number, width: number): number {
  return profile.aim.fittsA + profile.aim.fittsB * Math.log2(amplitude / Math.max(width, 1e-4) + 1);
}

interface Flick { from: Aim; to: Aim; start: number; duration: number }

/**
 * What the bot's own body is doing this tick, as the aim sees it.
 * `selfRate` is how fast its own movement swings the bearing to what it aims
 * at (rad/s); `acceleration` is its horizontal acceleration (m/s²).
 */
export interface SelfMotion {
  selfRate: Aim;
  acceleration: number;
  /**
   * Share of `selfRate × duration` the body will still turn the bearing over
   * the next `duration` seconds: 1 if it keeps moving, less if a stop is
   * already planned. Lets a flick aim where the target will be once the bot
   * has braked, not where it would be if it ran on.
   */
  travel?: (duration: number) => number;
}

const STILL: SelfMotion = { selfRate: { yaw: 0, pitch: 0 }, acceleration: 0 };

/**
 * Two-phase human aiming: a ballistic flick (Fitts duration, minimum-jerk path,
 * amplitude-proportional landing error) followed by closed-loop correction with
 * finite gain and jitter.
 */
export class AimController {
  aim: Aim;
  private flick: Flick | null = null;

  constructor(initial: Aim, private readonly rng: SeededRandom) {
    this.aim = { ...initial };
  }

  get flicking(): boolean {
    return this.flick !== null;
  }

  /** How fast the flick is turning the crosshair right now (rad/s); 0 when no flick is under way. */
  flickSpeed(time: number): number {
    const f = this.flick;
    if (!f) return 0;
    const t = Math.min(1, Math.max(0, (time - f.start) / f.duration));
    return (angularDistance(f.from, f.to) * 30 * t * t * (1 - t) * (1 - t)) / f.duration; // minimum-jerk velocity
  }

  /**
   * `targetRate` is the bearing rate the bot observes; the part caused by its
   * own movement (`motion.selfRate`) is predicted by the efference copy
   * (`coupling.compensation`), the rest is the target's own motion (`aim.lead`).
   */
  startFlick(target: Aim, targetRate: Aim, time: number, profile: BotSkillProfile, targetWidth: number, motion: SelfMotion = STILL): number {
    const amplitude = angularDistance(this.aim, target);
    const duration = fittsTime(profile, amplitude, targetWidth);
    const lead = profile.aim.lead, comp = profile.coupling.compensation * (motion.travel?.(duration) ?? 1), self = motion.selfRate;
    const predicted = {
      yaw: target.yaw + ((targetRate.yaw - self.yaw) * lead + self.yaw * comp) * duration,
      pitch: target.pitch + ((targetRate.pitch - self.pitch) * lead + self.pitch * comp) * duration,
    };
    const sd = (profile.aim.landingNoise * amplitude + profile.aim.landingFloor) / Math.SQRT2;
    const to = { yaw: predicted.yaw + this.rng.normal(0, sd), pitch: predicted.pitch + this.rng.normal(0, sd) };
    this.flick = { from: { ...this.aim }, to, start: time, duration };
    return duration;
  }

  cancelFlick(): void {
    this.flick = null;
  }

  /**
   * One tick. While correcting, the hand cancels the predicted share of its own
   * movement's bearing change (feed-forward) before closing the remaining gap
   * (feedback); key presses add noise in proportion to how hard the body
   * accelerates. During a flick the path is ballistic and only that noise applies.
   */
  step(time: number, dt: number, target: Aim, profile: BotSkillProfile, motion: SelfMotion = STILL): Aim {
    const shake = profile.coupling.disturbance * motion.acceleration * Math.sqrt(dt * 120);
    if (this.flick) {
      const f = this.flick;
      const s = minimumJerk((time - f.start) / f.duration);
      this.aim.yaw = f.from.yaw + wrapAngle(f.to.yaw - f.from.yaw) * s;
      this.aim.pitch = f.from.pitch + (f.to.pitch - f.from.pitch) * s;
      if (shake > 0) {
        // The disturbance moves the hand, so it bends the rest of the flick too.
        const dy = this.rng.normal(0, shake), dp = this.rng.normal(0, shake);
        f.from.yaw += dy; f.to.yaw += dy; f.from.pitch += dp; f.to.pitch += dp;
        this.aim.yaw += dy; this.aim.pitch += dp;
      }
      if (time - f.start >= f.duration) this.flick = null;
      return this.aim;
    }
    const k = Math.min(1, profile.aim.correctionGain * dt);
    const j = Math.hypot(profile.aim.jitter * Math.sqrt(dt * 120), shake);
    const comp = profile.coupling.compensation;
    this.aim.yaw += motion.selfRate.yaw * comp * dt;
    this.aim.pitch += motion.selfRate.pitch * comp * dt;
    this.aim.yaw += wrapAngle(target.yaw - this.aim.yaw) * k + this.rng.normal(0, j);
    this.aim.pitch += (target.pitch - this.aim.pitch) * k + this.rng.normal(0, j);
    return this.aim;
  }
}

import { aimAt, angularDistance, clamp, horizontalDistance, type Aim, type Vec3 } from '../shared/math.ts';
import type { SeededRandom } from '../shared/rng.ts';
import type { BotSkillProfile } from './profiles.ts';
import type { BotPerceptionInput } from './types.ts';

export const ALERT_DURATION = 3.3; // s, matches VALOPRAC tactical hearing
export const OCCLUDED_HEARING_FACTOR = 0.65;
const MIN_EXPOSURE_FOR_TIMING = 0.25;
const GLIMPSE_ALERT = 1.0; // s

export interface Memory { position: Vec3; time: number }

/**
 * Honest perception: the bot knows only what the host reports as visible or
 * audible. Detection is scheduled one sampled reaction time after the player
 * becomes visible: evidence accrues each visible tick (slower for slivers and
 * peripheral targets) and is discarded if the player disappears first.
 */
export class Perception {
  detected = false;
  detectAt: number | null = null;
  lastSeen: (Memory & { velocity: Vec3 }) | null = null;
  heard: Memory | null = null;
  lostContactAt = -Infinity;
  alertUntil = -Infinity;
  private evidence = 0;
  private requiredEvidence = 0;

  constructor(private readonly rng: SeededRandom) {}

  alerted(time: number): boolean {
    return time < this.alertUntil || time - this.lostContactAt < 1.5;
  }

  update(input: BotPerceptionInput, eye: Vec3, aim: Aim, profile: BotSkillProfile, dt: number): void {
    const { time, player } = input;
    for (const s of input.sounds) {
      const radius = s.radius * (s.occluded ? OCCLUDED_HEARING_FACTOR : 1);
      if (horizontalDistance(s.position, input.self.position) <= radius) {
        this.heard = { position: { ...s.position }, time };
        this.alertUntil = time + ALERT_DURATION;
      }
    }

    if (!player || player.visibleFraction <= 0) {
      if (this.detected) this.lostContactAt = time;
      // A glimpse that built up a good share of the evidence puts the bot on alert.
      else if (this.requiredEvidence > 0 && this.evidence > 0.4 * this.requiredEvidence)
        this.alertUntil = Math.max(this.alertUntil, time + GLIMPSE_ALERT);
      this.detected = false;
      this.detectAt = null;
      this.evidence = 0;
      this.requiredEvidence = 0;
      return;
    }

    if (!this.detected) {
      if (this.requiredEvidence === 0) {
        const r = profile.reaction;
        this.requiredEvidence = clamp(this.rng.exGaussian(r.mu, r.sigma, r.tau), 0.08, r.mu + 5 * r.tau);
      }
      // Evidence accrues at real-time speed for a fully exposed target on the
      // crosshair; slivers and peripheral targets accrue more slowly.
      const offAngle = angularDistance(aim, aimAt(eye, player.head));
      const alert = this.alerted(time) ? profile.alertFactor : 1;
      const rate = Math.sqrt(Math.max(player.visibleFraction, MIN_EXPOSURE_FOR_TIMING)) / ((1 + profile.peripheralPenalty * offAngle) * alert);
      this.evidence += rate * dt;
      if (this.evidence >= this.requiredEvidence) {
        this.detected = true;
        this.detectAt = time;
      } else this.detectAt = time + (this.requiredEvidence - this.evidence) / rate;
    }
    if (this.detected) this.lastSeen = { position: { ...player.head }, velocity: { ...player.velocity }, time };
  }

  /**
   * A teammate's callout ("seen here", "I'm down"): remembered like a heard
   * sound and puts the bot on alert. It never reveals where the player is now.
   */
  receiveCallout(position: Vec3, time: number): void {
    if (this.heard && this.heard.time > time) return; // keep the fresher memory
    this.heard = { position: { ...position }, time };
    this.alertUntil = Math.max(this.alertUntil, time + ALERT_DURATION);
  }

  /** The bot expects contact (e.g. it is the one peeking a known angle). */
  expectContact(until: number): void {
    this.alertUntil = Math.max(this.alertUntil, until);
  }

  reset(): void {
    this.detected = false;
    this.detectAt = null;
    this.lastSeen = null;
    this.heard = null;
    this.lostContactAt = -Infinity;
    this.alertUntil = -Infinity;
    this.evidence = 0;
    this.requiredEvidence = 0;
  }
}

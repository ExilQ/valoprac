import { aimAt, aimToDirection, angularDistance, wrapAngle, type Aim, type Vec3 } from '../shared/math.ts';
import type { BotSkillProfile } from './profiles.ts';

/** s of sightings the pursuit estimate of the target's motion is taken over. */
const PURSUIT_WINDOW = 0.08;
/** m/s below which the target counts as stopping, not moving. */
const STEADY_SPEED = 1;
/**
 * Pursuit gain after `steady` s of steady target motion. A trained eye locks on
 * to a moving target within about 0.08 s, an untrained one takes 0.3 s.
 */
const pursuitGain = (steady: number, lead: number) => {
  const full = 0.06 + 0.3 * (1 - lead), start = full * 0.4;
  return Math.min(1, Math.max(0, (steady - start) / (full - start)));
};
const HISTORY = 96; // ticks of target history (0.8 s at 120 Hz)

interface Sighting { time: number; aim: Aim; eye: Vec3; range: number }

const pointOf = (h: Sighting): Vec3 => {
  const d = aimToDirection(h.aim);
  return { x: h.eye.x + d.x * h.range, y: h.eye.y + d.y * h.range, z: h.eye.z + d.z * h.range };
};

/**
 * What the bot's eye has of the visible player: a short track of sightings,
 * read back one visuomotor delay late and carried forward by pursuit.
 */
export class TargetTrack {
  /** Bearing rate (rad/s) of the target over the last tick. */
  rate: Aim = { yaw: 0, pitch: 0 };
  /** Angle (rad) the last perceived target was moved ahead of the sighting by pursuit. */
  shift = 0;
  /** 0..1: share of the target's motion the last perceived position made up for. */
  lead = 0;
  private readonly history: Sighting[] = [];
  private previous: Aim | null = null;

  see(time: number, dt: number, eye: Vec3, head: Vec3): Aim {
    const aim = aimAt(eye, head);
    if (this.previous)
      this.rate = { yaw: wrapAngle(aim.yaw - this.previous.yaw) / dt, pitch: (aim.pitch - this.previous.pitch) / dt };
    this.previous = aim;
    this.history.push({ time, aim, eye: { ...eye }, range: Math.hypot(head.x - eye.x, head.y - eye.y, head.z - eye.z) });
    if (this.history.length > HISTORY) this.history.shift();
    return aim;
  }

  lose(): void {
    this.previous = null;
    this.history.length = 0;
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
  perceived(time: number, eye: Vec3, profile: BotSkillProfile): Aim | null {
    if (!this.history.length) return null;
    const lag = profile.reaction.mu * 0.5;
    let at = 0;
    for (let i = this.history.length - 1; i >= 0; i--) if (this.history[i]!.time <= time - lag) { at = i; break; }
    const seen = this.history[at]!;
    let point = pointOf(seen);
    this.shift = 0;
    this.lead = 0;
    // Pursuit: a target that has been moving steadily is followed where it is
    // now, not where it was a visuomotor delay ago. The bot extrapolates the
    // motion it saw over the last PURSUIT_WINDOW by that delay, as far as its
    // lead allows; a target that just stopped is overshot for that moment, as
    // a person's aim is.
    // Pursuit builds up over the first part of a steady movement, as a
    // person's eye and hand take that long to lock on to a moving target.
    const lead = profile.aim.lead * pursuitGain(this.steadyMotion(at), profile.aim.lead);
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
        this.shift = angularDistance(aimAt(eye, point), aimAt(eye, moved));
        point = moved;
        this.lead = lead;
      }
    }
    // Efference copy: the bot knows how far it has itself moved since that
    // sighting, so it re-projects the point from where its eye is now, and
    // takes the part of that shift its coordination accounts for.
    const then = aimAt(seen.eye, point), now = aimAt(eye, point), c = profile.coupling.compensation;
    return { yaw: then.yaw + wrapAngle(now.yaw - then.yaw) * c, pitch: then.pitch + (now.pitch - then.pitch) * c };
  }
}

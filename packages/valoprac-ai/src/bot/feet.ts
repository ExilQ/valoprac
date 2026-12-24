import { aimToDirection, horizontalSpeed, type Aim, type Vec3 } from '../shared/math.ts';
import type { MovementParams } from './movement.ts';
import type { BotWorld } from './types.ts';

const STRAFE_PROBE = 0.6; // m: a strafe needs walkable ground this far to the side

export interface Direction { x: number; z: number }
export const STANDSTILL: Direction = { x: 0, z: 0 };

/** Sideways unit vector to an aim: +1 and −1 are the two strafe keys. */
export function sideways(aim: Aim, side: 1 | -1): Direction {
  const d = aimToDirection(aim), n = Math.hypot(d.x, d.z) || 1;
  return { x: (-d.z / n) * side, z: (d.x / n) * side };
}

/** One planned stop: when it starts, the key held, and when it is let go. */
export interface Stop { at: number; direction: Direction | null; crossedAt: number | null; release: number; done: boolean }

/** The bot's feet as keys: stopping, strafing and walking to a goal. */
export class Feet {
  stop: Stop | null = null;
  private side: 1 | -1 = 1;

  constructor(private readonly movement: MovementParams, private readonly world: BotWorld) {}

  plan(at: number, release: number): void {
    this.stop = { at, direction: null, crossedAt: null, release, done: false };
  }

  /**
   * The counter-strafe as keys, not as a velocity target: from the scheduled
   * start the bot holds the key opposite to its motion at that moment, and
   * lets go around when speed falls under the accuracy threshold, early or
   * late by the tier's timing noise. Late release keeps pushing it back the
   * other way (over-strafe); early release leaves friction to finish the stop.
   * Returns null when there is nothing to do yet.
   */
  counterStrafe(time: number, velocity: Vec3): { direction: Direction; pressing: boolean } | null {
    const st = this.stop, speed = horizontalSpeed(velocity);
    if (!st || time < st.at) return null;
    if (st.done) return { direction: STANDSTILL, pressing: false };
    const threshold = this.movement.accuracyVelocityThreshold * 0.85;
    if (!st.direction) {
      if (speed <= threshold) { st.done = true; return { direction: STANDSTILL, pressing: false }; }
      st.direction = { x: -velocity.x / speed, z: -velocity.z / speed };
    }
    // Speed along the original direction of travel (negative once pushed back).
    const along = -(velocity.x * st.direction.x + velocity.z * st.direction.z);
    if (st.crossedAt === null && along <= threshold) st.crossedAt = time;
    // Early release: let go while still this fast, so friction has to finish the stop.
    const early = st.release < 0 && along <= threshold - st.release * this.movement.reverseAcceleration;
    if (early || (st.crossedAt !== null && time >= st.crossedAt + Math.max(0, st.release))) {
      st.done = true;
      return { direction: STANDSTILL, pressing: false };
    }
    return { direction: st.direction, pressing: true };
  }

  /** Next A/D side (alternating) whose ground is walkable, or null if neither is. */
  nextSide(position: Vec3, aim: Aim): 1 | -1 | null {
    const first: 1 | -1 = this.side === 1 ? -1 : 1;
    for (const side of [first, -first as 1 | -1]) {
      const d = sideways(aim, side);
      if (this.world.isWalkable({ x: position.x + d.x * STRAFE_PROBE, y: position.y, z: position.z + d.z * STRAFE_PROBE })) { this.side = side; return side; }
    }
    return null;
  }

  /**
   * Share of `speed × duration` the bot still covers in `duration` seconds when
   * it starts counter-strafing after `brakeAt` seconds (constant reverse
   * acceleration until stopped).
   */
  travelShare(speed: number, brakeAt: number, duration: number): number {
    if (speed < 1e-6 || duration <= 0) return 1;
    const a = this.movement.reverseAcceleration, coast = Math.min(brakeAt, duration);
    const t = Math.min(duration - coast, speed / a);
    return (speed * coast + speed * t - 0.5 * a * t * t) / (speed * duration);
  }

  /** Head for the goal, releasing input early enough that braking ends on it. */
  steer(position: Vec3, velocity: Vec3, goal: Vec3): Direction {
    const dx = goal.x - position.x, dz = goal.z - position.z, d = Math.hypot(dx, dz);
    const v = horizontalSpeed(velocity);
    const stopping = (v * v) / (2 * (this.movement.groundDeceleration + this.movement.friction * v)) + 0.05;
    if (d < 0.2 || d <= stopping) return STANDSTILL;
    const step = { x: position.x + (dx / d) * 0.3, y: position.y, z: position.z + (dz / d) * 0.3 };
    if (!this.world.isWalkable(step)) return STANDSTILL;
    return { x: dx / d, z: dz / d };
  }
}

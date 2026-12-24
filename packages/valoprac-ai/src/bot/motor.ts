import { clamp } from '../shared/math.ts';
import { VALOPRAC_MOVEMENT, type MovementParams } from './movement.ts';

/**
 * Where movement and aim meet: how much a shot spreads at a given speed, and
 * how likely a shot is to land on the head given where the crosshair is, how
 * the shooter is moving and how sure it is of the target's position. The bot
 * decides to fire on this number, and the duel simulator resolves shots with
 * the same spread curve, so the bot's judgement and the outcome agree.
 */
export interface SpreadModel {
  /** Spread (rad, SD of the 2D shot cone) at or below the accuracy threshold. */
  standing: number;
  /** Spread (rad) at `fullSpeed` and above. */
  moving: number;
  /** Speed (m/s) at which spread reaches `moving`; between the threshold and this it rises linearly. */
  fullSpeed: number;
  /** Crouching narrows spread by this factor (≤ 1). */
  crouchFactor: number;
}

/** m: head sphere radius (VALOPRAC targets: 0.34 m across). */
export const HEAD_RADIUS = 0.17;

const deg = (d: number) => (d * Math.PI) / 180;

/** Provisional rifle-like values (not measured from any game). */
export const DEFAULT_SPREAD: SpreadModel = { standing: deg(0.2), moving: deg(2.2), fullSpeed: 2.7, crouchFactor: 0.85 };

/**
 * Spread at a horizontal speed. Below the accuracy threshold a shot is as
 * accurate as standing; above it, inaccuracy grows with speed instead of
 * jumping, so a shot just after a late counter-strafe is only slightly worse.
 */
export function spreadAt(speed: number, options: { crouch?: boolean; spread?: SpreadModel; movement?: MovementParams } = {}): number {
  const s = options.spread ?? DEFAULT_SPREAD, threshold = (options.movement ?? VALOPRAC_MOVEMENT).accuracyVelocityThreshold;
  const t = clamp((speed - threshold) / Math.max(1e-6, s.fullSpeed - threshold), 0, 1);
  return (s.standing + (s.moving - s.standing) * t) * (options.crouch ? s.crouchFactor : 1);
}

/** Exponentially scaled modified Bessel function I0(x)·e^(−x), x ≥ 0 (Abramowitz & Stegun 9.8.1–9.8.2). */
function besselI0e(x: number): number {
  if (x < 3.75) {
    const t = (x / 3.75) ** 2;
    return Math.exp(-x) * (1 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492 + t * (0.2659732 + t * (0.0360768 + t * 0.0045813))))));
  }
  const t = 3.75 / x;
  return (0.39894228 + t * (0.01328592 + t * (0.00225319 + t * (-0.00157565 + t * (0.00916281 + t * (-0.02057706 + t * (0.02635537 + t * (-0.01647633 + t * 0.00392377)))))))) / Math.sqrt(x);
}

/**
 * Chance that a shot lands within `radius` of the target point when the aim
 * sits `offset` away and the shot is scattered by an isotropic 2D Gaussian
 * with per-axis SD `sigma` (all in radians). Exact up to quadrature: the
 * integral of the Rice density over the disc.
 */
export function hitChance(offset: number, sigma: number, radius: number): number {
  if (radius <= 0) return 0;
  if (sigma < radius / 60) return offset <= radius ? 1 : 0;
  // Far outside or deep inside the disc the answer is 0 or 1 to ~1e-6.
  if (offset - radius > 5.5 * sigma) return 0;
  if (radius - offset > 5.5 * sigma) return 1;
  const n = 48, h = radius / n, s2 = sigma * sigma;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const rho = i * h;
    const f = (rho / s2) * Math.exp(-((rho - offset) ** 2) / (2 * s2)) * besselI0e((rho * offset) / s2);
    sum += f * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2);
  }
  return clamp((sum * h) / 3, 0, 1);
}

import type { Vec3 } from '../shared/math.ts';

/**
 * Ground movement in the same form as VALOPRAC's provisional SI profile
 * (src/config/movement.ts): bounded acceleration toward the desired velocity,
 * a stronger reverse acceleration, and Coulomb-plus-linear braking with no input.
 */
export interface MovementParams {
  maxSpeed: number;
  groundAcceleration: number;
  reverseAcceleration: number;
  groundDeceleration: number;
  friction: number;
  walkModifier: number;
  crouchModifier: number;
  accuracyVelocityThreshold: number;
}

export const VALOPRAC_MOVEMENT: MovementParams = {
  maxSpeed: 5.4, groundAcceleration: 38, reverseAcceleration: 45, groundDeceleration: 20, friction: 3.5,
  walkModifier: 0.48, crouchModifier: 0.36, accuracyVelocityThreshold: 0.65,
};

/** Eye heights (m) and how fast a crouch goes in (share per second), as in VALOPRAC. */
export const EYE_HEIGHT_STANDING = 1.64;
export const EYE_HEIGHT_CROUCHED = 1.12;
export const CROUCH_RATE = 4;

export interface MoveIntent { moveDirection: { x: number; z: number }; walk: boolean; crouch: boolean; speedScale?: number }

/** Advance horizontal velocity by one fixed step. Mutates and returns `velocity`. */
export function integrateVelocity(velocity: Vec3, intent: MoveIntent, dt: number, p: MovementParams = VALOPRAC_MOVEMENT): Vec3 {
  const { x: ix, z: iz } = intent.moveDirection;
  const inputLength = Math.hypot(ix, iz);
  if (inputLength < 1e-6) {
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed > 0) {
      const next = Math.max(0, speed - (p.groundDeceleration + p.friction * speed) * dt);
      velocity.x *= next / speed;
      velocity.z *= next / speed;
    }
    return velocity;
  }
  const modifier = (intent.crouch ? p.crouchModifier : intent.walk ? p.walkModifier : 1) * (intent.speedScale ?? 1);
  const target = p.maxSpeed * modifier;
  const dx = (ix / inputLength) * target - velocity.x;
  const dz = (iz / inputLength) * target - velocity.z;
  const reversing = velocity.x * ix + velocity.z * iz < 0;
  const maxDelta = (reversing ? p.reverseAcceleration : p.groundAcceleration) * dt;
  const delta = Math.hypot(dx, dz);
  const scale = delta > maxDelta ? maxDelta / delta : 1;
  velocity.x += dx * scale;
  velocity.z += dz * scale;
  return velocity;
}

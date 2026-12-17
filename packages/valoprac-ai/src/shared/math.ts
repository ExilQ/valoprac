export interface Vec3 { x: number; y: number; z: number }
export interface Aim { yaw: number; pitch: number }

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** Exact at both ends (t = 0 → a, t = 1 → b). */
export const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t;
export const horizontalSpeed = (v: Vec3) => Math.hypot(v.x, v.z);
export const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const horizontalDistance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Wrap an angle to (-PI, PI]. */
export function wrapAngle(a: number): number {
  a %= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  else if (a > Math.PI) a -= 2 * Math.PI;
  return a;
}

/**
 * Convention used across the suite: yaw = atan2(dx, dz), pitch = atan2(dy, horizontal).
 * Adapters convert to the host engine's camera convention.
 */
export function aimAt(from: Vec3, to: Vec3): Aim {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

export function aimToDirection(aim: Aim): Vec3 {
  const c = Math.cos(aim.pitch);
  return { x: Math.sin(aim.yaw) * c, y: Math.sin(aim.pitch), z: Math.cos(aim.yaw) * c };
}

/** Great-circle angle between two aim directions (radians). */
export function angularDistance(a: Aim, b: Aim): number {
  const da = aimToDirection(a), db = aimToDirection(b);
  const dot = clamp(da.x * db.x + da.y * db.y + da.z * db.z, -1, 1);
  return Math.acos(dot);
}

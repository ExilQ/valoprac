import { integrateVelocity, VALOPRAC_MOVEMENT, type MovementParams } from '../bot/movement.ts';
import type { BotCommand, BotWorld, SoundCue } from '../bot/types.ts';
import { analyzeShots, storeShotPatterns, type ShotLike } from '../coach/shots.ts';
import type { CoachSession, SummaryLike } from '../coach/types.ts';
import { aimToDirection, type Vec3 } from '../shared/math.ts';

/**
 * Bridges between VALOPRAC's runtime/data shapes and the AI contracts.
 * Only structural types are used, so this compiles against both the public
 * 2.3.0 snapshot and the newer live source without importing either.
 */

/** VALOPRAC's ShotEvent; the extra fields feed the shot-by-shot analysis when present. */
export type ValopracShotLike = Partial<ShotLike> & { firstShot: boolean; hit: string };

/** Structural subset of VALOPRAC's SessionData (src/engine/types.ts). */
export interface ValopracSessionLike {
  id: string;
  createdAt: number;
  mode: string;
  weapon: string;
  duration: number;
  shots?: readonly ValopracShotLike[];
  summary: SummaryLike;
  settings?: { sensitivity?: number };
}

export function fromValopracSession(data: ValopracSessionLike, tags: string[] = [], drillId?: string): CoachSession {
  const session: CoachSession = {
    id: data.id,
    createdAt: data.createdAt,
    mode: data.mode,
    weapon: data.weapon,
    durationSec: data.duration,
    summary: data.summary,
  };
  // Trust the first-shot count only when the detailed log is complete
  // (VALOPRAC can cap stored shot details; see SessionData.detailLimit).
  if (data.shots && data.shots.length && data.shots.length === data.summary.shots)
    session.firstShots = data.shots.filter((s) => s.firstShot).length;
  if (data.settings?.sensitivity) session.sensitivity = data.settings.sensitivity;
  if (tags.length) session.tags = [...tags];
  if (drillId) session.drillId = drillId;
  const patterns = shotPatternsOf(data);
  if (patterns) session.shotPatterns = patterns;
  return session;
}

/** The session's shots in the shape analyzeShots reads; empty when the log lacks timestamps. */
export function shotsFromValopracSession(data: ValopracSessionLike): ShotLike[] {
  return (data.shots ?? []).filter((s): s is ValopracShotLike & { timestamp: number } => typeof s.timestamp === 'number')
    .map((s) => ({ ...s, targetId: s.targetId ?? null }) as ShotLike);
}

/** Stored pattern summary for a session, or undefined when the log is too short to read. */
function shotPatternsOf(data: ValopracSessionLike): CoachSession['shotPatterns'] {
  const shots = shotsFromValopracSession(data);
  if (shots.length < 30) return undefined;
  return storeShotPatterns(analyzeShots(shots, data.mode));
}

/** VALOPRAC FootstepEvent → SoundCue. `occluded` comes from the host's lineClear test. */
export function footstepToSoundCue(event: { position: Vec3; radius: number }, occluded: boolean): SoundCue {
  return { position: { ...event.position }, radius: event.radius, occluded };
}

/** Tactical-map helpers (`lineClear`, `canOccupy` from src/engine/tactical/map.ts) → BotWorld. */
export function tacticalWorld(
  lineClear: (x: number, z: number, toX: number, toZ: number) => boolean,
  canOccupy: (x: number, z: number, radius?: number) => boolean,
): BotWorld {
  return {
    lineOfSight: (a, b) => lineClear(a.x, a.z, b.x, b.z),
    isWalkable: (p) => canOccupy(p.x, p.z),
  };
}

/** Minimal mutable shape of VALOPRAC's Target used by the bot driver. */
export interface TargetLike {
  position: Vec3;
  velocity: Vec3;
  crouch: number;
}

/**
 * Apply one bot command to a target for one fixed step. Movement uses the same
 * Coulomb-plus-linear model as the player; blocked steps stop the target.
 * Returns the world-space aim direction for rendering the bot's weapon/head and
 * for the host's authoritative shot ray when `command.fire` is true.
 */
export function applyBotCommand(target: TargetLike, command: BotCommand, dt: number, world: BotWorld, movement: MovementParams = VALOPRAC_MOVEMENT): Vec3 {
  integrateVelocity(target.velocity, command, dt, movement);
  const next = { x: target.position.x + target.velocity.x * dt, y: target.position.y, z: target.position.z + target.velocity.z * dt };
  if (world.isWalkable(next)) {
    target.position.x = next.x;
    target.position.z = next.z;
  } else {
    target.velocity.x = 0;
    target.velocity.z = 0;
  }
  const crouchGoal = command.crouch ? 1 : 0;
  target.crouch += Math.sign(crouchGoal - target.crouch) * Math.min(Math.abs(crouchGoal - target.crouch), dt * 4);
  return aimToDirection(command.aim);
}

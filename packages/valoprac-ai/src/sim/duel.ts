import { BotBrain } from '../bot/brain.ts';
import { EYE_HEIGHT_STANDING } from '../bot/movement.ts';
import { STYLES, type BotSkillProfile, type BotStyle } from '../bot/profiles.ts';
import type { HabitSource } from '../bot/habits.ts';
import { vec3, type Vec3 } from '../shared/math.ts';
import { SeededRandom } from '../shared/rng.ts';
import { ArenaFight, arenaWorld, DT, HEAD_ABOVE_EYE, type ArenaMap, type ShotEvent } from './arena.ts';

/**
 * One corner peek in the arena: a peeker (the simulated player, driven by the
 * same brain as the bots) strafes out from cover at x < 0 toward a defender
 * holding the corner edge. Used for calibration and tests; the rules are the
 * arena's.
 */
export interface DuelConfig {
  seed: number;
  defender: BotSkillProfile;
  peeker: BotSkillProfile;
  defenderStyle?: BotStyle;
  distance?: number;        // m between the lines of the two agents
  peekWidth?: number;       // m past the edge the peeker aims to stop at
  peekerWalks?: boolean;    // quiet approach: no footstep cue
  maxTime?: number;         // s
  /** Starting health of both agents (default 150). Higher values make sustained exchanges, where movement between shots matters. */
  health?: number;
  /** Where the defender's anchor watches (default: the corner edge at head height). */
  defenderWatch?: Vec3;
  /** Habit model the defender records into and pre-aims from. */
  defenderHabits?: HabitSource;
}

export interface DuelResult {
  winner: 'peeker' | 'defender' | 'draw';
  time: number;
  /** First tick any part of the peeker was visible to the defender. */
  peekerVisibleAt: number | null;
  defenderDetectAt: number | null;
  defenderFirstShotAt: number | null;
  peekerFirstShotAt: number | null;
  shots: { peeker: number; defender: number };
  heads: { peeker: number; defender: number };
  /** Every shot: who fired, when, the shooter's horizontal speed, and what it hit. */
  shotLog: ShotRecord[];
}

export interface ShotRecord extends Pick<ShotEvent, 'time' | 'speed' | 'hit'> { by: 'peeker' | 'defender' }

/** The cover box in front of the peeker; its edge is at x = 0. */
export const CORNER_WALL = { x0: -4, z0: -1, x1: 0, z1: -0.3, height: 3 } as const;
export const CORNER_START_X = -1.2;
/** The usual spot of a defender holding the corner. */
export const cornerAnchor = (distance: number): Vec3 => vec3(1.5, 0, -distance);
export const cornerMap = (distance: number): ArenaMap => ({
  walls: [CORNER_WALL],
  bounds: { x0: -6, z0: -distance - 6, x1: 6, z1: 4 },
});

export function runDuel(config: DuelConfig): DuelResult {
  const rng = new SeededRandom(config.seed);
  const distance = config.distance ?? 12, maxTime = config.maxTime ?? 5;
  const headY = EYE_HEIGHT_STANDING + HEAD_ABOVE_EYE;
  const peekStart = vec3(CORNER_START_X, 0, 0), anchor = cornerAnchor(distance);
  const map = cornerMap(distance), world = arenaWorld(map);

  const defender = new BotBrain({
    profile: config.defender, style: config.defenderStyle ?? STYLES.anchor, world, seed: rng.next() * 2 ** 32,
    anchors: [{ position: anchor, watch: config.defenderWatch ?? vec3(0, headY, 0) }],
    ...(config.defenderHabits ? { habits: config.defenderHabits } : {}),
  });
  const peeker = new BotBrain({
    profile: config.peeker, style: STYLES.aggressor, world, seed: rng.next() * 2 ** 32,
    anchors: [{ position: peekStart, watch: { ...anchor, y: headY }, peekTo: vec3(config.peekWidth ?? 0.9, 0, 0) }],
  });
  peeker.command('peek', 0);
  peeker.perception.expectContact(Infinity); // the peeker knows the angle is held

  const fight = new ArenaFight({
    map, seed: rng.next() * 2 ** 32, ...(config.health === undefined ? {} : { health: config.health }),
    a: { position: peekStart, speedScale: config.peeker.movement.speedScale },
    // The round starts with the defender on its chosen spot (an off-angle for some
    // tiers), while the peeker pre-aims the usual spot, the anchor.
    b: { position: defender.holdPoint, speedScale: config.defender.movement.speedScale },
  });
  const { a, b } = fight, shotLog: ShotRecord[] = [];
  let visibleAt: number | null = null;
  for (; fight.time < maxTime && !fight.winner; fight.time += DT) {
    const seen = fight.observe();
    if (config.peekerWalks) seen.b.sounds = [];
    if (seen.b.player) visibleAt ??= fight.time;
    fight.act(peeker.step(seen.a, DT), defender.step(seen.b, DT));
    for (const s of fight.shots) shotLog.push({ by: s.by === 'a' ? 'peeker' : 'defender', time: s.time, speed: s.speed, hit: s.hit });
  }
  return {
    winner: fight.winner === 'a' ? 'peeker' : fight.winner === 'b' ? 'defender' : 'draw',
    time: Math.min(fight.time, maxTime),
    peekerVisibleAt: visibleAt,
    defenderDetectAt: defender.firstDetectionAt,
    defenderFirstShotAt: b.firstShot,
    peekerFirstShotAt: a.firstShot,
    shots: { peeker: a.shots, defender: b.shots },
    heads: { peeker: a.heads, defender: b.heads },
    shotLog,
  };
}

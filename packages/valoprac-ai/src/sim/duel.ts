import { BotBrain } from '../bot/brain.ts';
import { integrateVelocity, VALOPRAC_MOVEMENT } from '../bot/movement.ts';
import { HEAD_RADIUS, spreadAt } from '../bot/motor.ts';
import { STYLES, type BotSkillProfile, type BotStyle } from '../bot/profiles.ts';
import type { HabitSource } from '../bot/habits.ts';
import type { BotCommand, BotPerceptionInput, BotWorld, SoundCue } from '../bot/types.ts';
import { aimToDirection, horizontalSpeed, vec3, type Vec3 } from '../shared/math.ts';
import { SeededRandom } from '../shared/rng.ts';

/**
 * Headless corner-peek duel. A peeker (the simulated player, driven by the same
 * brain as the bots) strafes out from cover at x < 0 toward a defender holding
 * the corner edge. Visibility is the exposed body share past the edge. Shots
 * are resolved against head/body/leg regions with stance-dependent spread.
 * Provisional geometry and spread values; used for calibration and tests.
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

export interface ShotRecord { by: 'peeker' | 'defender'; time: number; speed: number; hit: 'head' | 'body' | 'leg' | 'miss' }

const DT = 1 / 120;
const DAMAGE = { head: 160, body: 40, leg: 34 } as const; // rifle-like, provisional
const BODY_HALF_WIDTH = 0.3;
const EYE = 1.64;

/** The corner as the brains may query it: a wall just in front of the peeker's line, ending at x = 0. */
export const cornerWorld: BotWorld = {
  lineOfSight: (a, b) => {
    const front = -0.05;
    if ((a.z - front) * (b.z - front) >= 0) return true;
    return a.x + ((b.x - a.x) * (front - a.z)) / (b.z - a.z) >= 0;
  },
  isWalkable: (p) => Math.abs(p.x) < 6,
};

interface Agent { role: 'peeker' | 'defender'; brain: BotBrain; position: Vec3; velocity: Vec3; health: number; profile: BotSkillProfile; shots: number; heads: number; firstShot: number | null }

const exposure = (x: number) => Math.min(1, Math.max(0, (x + BODY_HALF_WIDTH) / (2 * BODY_HALF_WIDTH)));
const head = (p: Vec3): Vec3 => ({ x: p.x, y: p.y + EYE + 0.04, z: p.z });

export function runDuel(config: DuelConfig): DuelResult {
  const rng = new SeededRandom(config.seed);
  const distance = config.distance ?? 12;
  const peekWidth = config.peekWidth ?? 0.9;
  const maxTime = config.maxTime ?? 5;
  const peekStart = vec3(-1.2, 0, 0);
  const defenderPos = vec3(1.5, 0, -distance);
  const edgeHead = vec3(0, EYE + 0.04, 0);

  const defender: Agent = {
    role: 'defender',
    brain: new BotBrain({
      profile: config.defender, style: config.defenderStyle ?? STYLES.anchor, world: cornerWorld, seed: rng.next() * 2 ** 32,
      anchors: [{ position: defenderPos, watch: config.defenderWatch ?? edgeHead }],
      ...(config.defenderHabits ? { habits: config.defenderHabits } : {}),
    }),
    position: { ...defenderPos }, velocity: vec3(), health: config.health ?? 150, profile: config.defender, shots: 0, heads: 0, firstShot: null,
  };
  // The round starts with the defender on its chosen spot (an off-angle for some
  // tiers), while the peeker pre-aims the usual spot, the anchor.
  defender.position = { ...defender.brain.holdPoint };
  const peeker: Agent = {
    role: 'peeker',
    brain: new BotBrain({
      profile: config.peeker, style: STYLES.aggressor, world: cornerWorld, seed: rng.next() * 2 ** 32,
      anchors: [{ position: peekStart, watch: head(defenderPos), peekTo: vec3(peekWidth, 0, 0) }],
    }),
    position: { ...peekStart }, velocity: vec3(), health: config.health ?? 150, profile: config.peeker, shots: 0, heads: 0, firstShot: null,
  };
  peeker.brain.command('peek', 0);
  peeker.brain.perception.expectContact(Infinity); // the peeker knows the angle is held
  const shotRng = rng.fork(99);
  let nextStep = 0;
  let visibleAt: number | null = null;
  const shotLog: ShotRecord[] = [];

  for (let time = 0; time < maxTime; time += DT) {
    const sounds: SoundCue[] = [];
    if (!config.peekerWalks && horizontalSpeed(peeker.velocity) > 2.7 && time >= nextStep) {
      sounds.push({ position: { ...peeker.position }, radius: 18 });
      nextStep = time + 0.33;
    }
    const peekerVisible = exposure(peeker.position.x);
    if (peekerVisible > 0) visibleAt ??= time;
    const dCmd = defender.brain.step(observe(time, defender, peeker, peekerVisible, sounds), DT);
    const pCmd = peeker.brain.step(observe(time, peeker, defender, peekerVisible, []), DT);

    move(defender, dCmd);
    move(peeker, pCmd);
    if (dCmd.fire) shotLog.push(fire(defender, peeker, dCmd, time, shotRng, peekerVisible));
    if (pCmd.fire) shotLog.push(fire(peeker, defender, pCmd, time, shotRng, 1));

    const pDead = peeker.health <= 0, dDead = defender.health <= 0;
    if (pDead || dDead) return result(pDead && dDead ? 'draw' : pDead ? 'defender' : 'peeker', time);
  }
  return result('draw', maxTime);

  function result(winner: DuelResult['winner'], time: number): DuelResult {
    return {
      winner, time,
      peekerVisibleAt: visibleAt,
      defenderDetectAt: defender.brain.firstDetectionAt,
      defenderFirstShotAt: defender.firstShot,
      peekerFirstShotAt: peeker.firstShot,
      shots: { peeker: peeker.shots, defender: defender.shots },
      heads: { peeker: peeker.heads, defender: defender.heads },
      shotLog,
    };
  }
}

function observe(time: number, self: Agent, other: Agent, visibility: number, sounds: SoundCue[]): BotPerceptionInput {
  return {
    time,
    self: { position: self.position, velocity: self.velocity, health: self.health },
    player: visibility > 0 && other.health > 0 ? { visibleFraction: visibility, head: head(other.position), velocity: other.velocity } : null,
    sounds,
  };
}

function move(agent: Agent, cmd: BotCommand): void {
  integrateVelocity(agent.velocity, { ...cmd, speedScale: agent.profile.movement.speedScale }, DT, VALOPRAC_MOVEMENT);
  agent.position.x += agent.velocity.x * DT;
  agent.position.z += agent.velocity.z * DT;
}

function fire(shooter: Agent, target: Agent, cmd: BotCommand, time: number, rng: SeededRandom, targetExposure: number): ShotRecord {
  shooter.shots++;
  shooter.firstShot ??= time;
  const speed = horizontalSpeed(shooter.velocity);
  const record: ShotRecord = { by: shooter.role, time, speed, hit: 'miss' };
  const spread = spreadAt(speed, { crouch: cmd.crouch });
  const yaw = cmd.aim.yaw + rng.normal(0, spread / Math.SQRT2);
  const pitch = cmd.aim.pitch + rng.normal(0, spread / Math.SQRT2);
  const dir = aimToDirection({ yaw, pitch });
  const eye = { x: shooter.position.x, y: shooter.position.y + EYE, z: shooter.position.z };
  if (Math.abs(dir.z) < 1e-6) return record;
  const t = (target.position.z - eye.z) / dir.z;
  if (t <= 0) return record;
  const hit = { x: eye.x + dir.x * t, y: eye.y + dir.y * t };
  // Cover: the defender sees only the part of the peeker past the wall edge (x > 0).
  if (targetExposure < 1 && hit.x < 0) return record;
  const h = head(target.position);
  const dx = hit.x - target.position.x, dy = hit.y - h.y;
  if (Math.hypot(dx, dy) <= HEAD_RADIUS) {
    target.health -= DAMAGE.head;
    shooter.heads++;
    record.hit = 'head';
  } else if (Math.abs(dx) <= 0.25 && dy < -HEAD_RADIUS && dy >= -1.15) { target.health -= DAMAGE.body; record.hit = 'body'; }
  else if (Math.abs(dx) <= 0.22 && dy < -1.15 && dy >= -1.7) { target.health -= DAMAGE.leg; record.hit = 'leg'; }
  return record;
}

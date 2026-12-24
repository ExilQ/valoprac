import { clamp, lerp } from '../shared/math.ts';

/**
 * Skill parameters for a bot. Tier anchors are provisional trainer references
 * drawn from human-performance research ranges (reaction-time distributions,
 * Fitts' law coefficients), not values measured from any specific player or game.
 */
export interface BotSkillProfile {
  /** Ex-Gaussian reaction time parameters, seconds. */
  reaction: { mu: number; sigma: number; tau: number };
  /** Extra reaction fraction per radian of angle between crosshair and target. */
  peripheralPenalty: number;
  /** Reaction multiplier while alerted (heard a sound / expecting contact). */
  alertFactor: number;
  aim: {
    /** Fitts' law intercept (s) and slope (s/bit). */
    fittsA: number;
    fittsB: number;
    /** Landing error SD as a fraction of flick amplitude (signal-dependent noise). */
    landingNoise: number;
    /** Constant landing error floor (rad). */
    landingFloor: number;
    /** Proportional correction gain after the flick (1/s). */
    correctionGain: number;
    /** Steady-state jitter SD while correcting (rad). */
    jitter: number;
    /** Fraction of target motion the bot leads (0 = none, 1 = perfect). */
    lead: number;
  };
  /** Pre-aim error while holding an angle (rad). */
  crosshairPlacementError: number;
  fire: {
    /**
     * Trigger discipline: fire when the chance of a head hit (motor.hitChance:
     * aim error, spread at the current speed, target-motion uncertainty)
     * reaches this. Low values take hopeful shots on the move; high values
     * wait for the stop and the settled aim.
     */
    minHitChance: number;
    /** Probability of braking below the accuracy threshold before shooting. */
    stopBeforeShoot: number;
    /** Minimum interval between taps (s). */
    tapInterval: number;
  };
  movement: {
    /** Fraction of the host's max speed the bot uses while peeking/relocating. */
    speedScale: number;
  };
  /**
   * How movement and aim work together (see motor.ts and DESIGN 3.4a).
   * Skill here is coordination, not raw speed: the same hands that strafe
   * also aim, and good players make the two help each other.
   */
  coupling: {
    /**
     * 0..1: share of the bearing change caused by the bot's own movement that
     * the aim cancels in advance (an efference copy). 0 = the crosshair lags
     * behind every strafe and is dragged back by correction; 1 = it stays put.
     */
    compensation: number;
    /** Aim noise per tick (rad) for each m/s² of the bot's own acceleration: key presses shaking the mouse hand. */
    disturbance: number;
    /**
     * 0..1: how well the counter-strafe is timed to the flick. 1 = braking
     * starts so the stop lands as the flick does; 0 = the bot first lands its
     * aim, then starts braking. Also how fully the bot counts its own movement
     * spread when judging a shot, and how much it weighs waiting for the stop.
     */
    coordination: number;
    /** SD (s) of when the counter-strafe key is released: late release drives the bot back the other way. */
    releaseNoise: number;
    /**
     * 0..1: chance of strafing sideways (A/D) once the taps so far should have
     * ended the fight and did not (scaled by how likely that was), then counter-strafing to be still again for the next tap. Moving
     * between shots makes the bot harder to hit; stopping for each shot keeps
     * its own shots accurate. Needs the coordination above to pay off.
     */
    strafe: number;
  };
  /**
   * 0..1: how far the bot shifts its pre-aim toward where the player usually
   * appears (needs a habit model; see PlayerHabits). Reading habits is a game-sense
   * skill, so it rises with the tier.
   */
  adaptation: number;
  /**
   * 0..1: chance of holding from an off-angle, a spot to the side of the
   * anchor (see BotBrain.holdPoint), instead of the anchor itself. A player
   * who pre-aims the usual spot then has to flick to find the bot, which takes
   * away much of the peeker's edge. Picking such spots is game sense, so it
   * rises with the tier; it never changes the bot's mechanics or what it can see.
   */
  offAngle: number;
  /** What the bot makes of the situation (see belief.ts and tactics.ts): game sense, not faster hands. */
  sense: {
    /** 0..1: how far the crosshair follows the bot's own estimate of where an unseen player will show, instead of resting on the watch point. */
    read: number;
    /** SD (s) of when a click lands against when it was meant to. A click may be timed to the end of a flick; the sloppier the timing, the later it is safe. */
    clickTiming: number;
    /** 0..1: chance of ducking with a shot, which takes the head out of the opponent's crosshair. Needs a host that reports `self.crouch`. */
    crouch: number;
  };
}

export type BotTier = 'novice' | 'intermediate' | 'advanced' | 'pro' | 'elite';
export const TIERS: readonly BotTier[] = ['novice', 'intermediate', 'advanced', 'pro', 'elite'];

const deg = (d: number) => (d * Math.PI) / 180;

export const TIER_PROFILES: Record<BotTier, BotSkillProfile> = {
  novice: {
    reaction: { mu: 0.25, sigma: 0.035, tau: 0.11 },
    peripheralPenalty: 0.45, alertFactor: 0.9,
    aim: { fittsA: 0.1, fittsB: 0.1, landingNoise: 0.14, landingFloor: deg(0.35), correctionGain: 7, jitter: deg(0.12), lead: 0.2 },
    crosshairPlacementError: deg(3.0),
    fire: { minHitChance: 0.1, stopBeforeShoot: 0.35, tapInterval: 0.22 },
    movement: { speedScale: 0.85 },
    coupling: { compensation: 0.2, disturbance: deg(0.012), coordination: 0.1, releaseNoise: 0.045, strafe: 0.05 },
    adaptation: 0.2, offAngle: 0,
    sense: { read: 0, clickTiming: 0.06, crouch: 0 },
  },
  intermediate: {
    reaction: { mu: 0.2, sigma: 0.025, tau: 0.075 },
    peripheralPenalty: 0.35, alertFactor: 0.85,
    aim: { fittsA: 0.08, fittsB: 0.075, landingNoise: 0.1, landingFloor: deg(0.25), correctionGain: 10, jitter: deg(0.08), lead: 0.45 },
    crosshairPlacementError: deg(1.8),
    fire: { minHitChance: 0.2, stopBeforeShoot: 0.65, tapInterval: 0.17 },
    movement: { speedScale: 0.92 },
    coupling: { compensation: 0.45, disturbance: deg(0.007), coordination: 0.35, releaseNoise: 0.03, strafe: 0.25 },
    adaptation: 0.4, offAngle: 0.1,
    sense: { read: 0.3, clickTiming: 0.04, crouch: 0.3 },
  },
  advanced: {
    reaction: { mu: 0.17, sigma: 0.02, tau: 0.055 },
    peripheralPenalty: 0.28, alertFactor: 0.8,
    aim: { fittsA: 0.065, fittsB: 0.06, landingNoise: 0.07, landingFloor: deg(0.16), correctionGain: 14, jitter: deg(0.05), lead: 0.7 },
    crosshairPlacementError: deg(0.9),
    fire: { minHitChance: 0.35, stopBeforeShoot: 0.85, tapInterval: 0.14 },
    movement: { speedScale: 1 },
    coupling: { compensation: 0.65, disturbance: deg(0.004), coordination: 0.6, releaseNoise: 0.018, strafe: 0.5 },
    adaptation: 0.6, offAngle: 0.25,
    sense: { read: 0.6, clickTiming: 0.025, crouch: 0.6 },
  },
  pro: {
    reaction: { mu: 0.15, sigma: 0.015, tau: 0.04 },
    peripheralPenalty: 0.22, alertFactor: 0.75,
    aim: { fittsA: 0.05, fittsB: 0.045, landingNoise: 0.05, landingFloor: deg(0.1), correctionGain: 18, jitter: deg(0.03), lead: 0.85 },
    crosshairPlacementError: deg(0.4),
    fire: { minHitChance: 0.5, stopBeforeShoot: 0.97, tapInterval: 0.12 },
    movement: { speedScale: 1 },
    coupling: { compensation: 0.82, disturbance: deg(0.002), coordination: 0.82, releaseNoise: 0.01, strafe: 0.75 },
    adaptation: 0.8, offAngle: 0.45,
    sense: { read: 0.85, clickTiming: 0.016, crouch: 0.8 },
  },
  /**
   * Headroom above 'pro' so the matchmaker still has room against the strongest
   * peekers (calibration showed 'pro' bots alone could not hold them at the
   * target win rate). Reaction stays within human range; the gain is mostly
   * consistency: tighter placement, steadier landing and near-certain braking.
   */
  elite: {
    reaction: { mu: 0.125, sigma: 0.012, tau: 0.035 },
    peripheralPenalty: 0.18, alertFactor: 0.72,
    aim: { fittsA: 0.04, fittsB: 0.035, landingNoise: 0.035, landingFloor: deg(0.07), correctionGain: 24, jitter: deg(0.02), lead: 0.95 },
    crosshairPlacementError: deg(0.25),
    fire: { minHitChance: 0.6, stopBeforeShoot: 1, tapInterval: 0.11 },
    movement: { speedScale: 1 },
    coupling: { compensation: 0.92, disturbance: deg(0.001), coordination: 0.95, releaseNoise: 0.006, strafe: 0.9 },
    adaptation: 0.9, offAngle: 0.7,
    sense: { read: 1, clickTiming: 0.012, crouch: 0.9 },
  },
};

type Numeric = { [k: string]: number | Numeric };

function blend<T>(a: T, b: T, t: number): T {
  const out: Numeric = {};
  for (const key of Object.keys(a as object)) {
    const va = (a as Numeric)[key]!, vb = (b as Numeric)[key]!;
    out[key] = typeof va === 'number' ? lerp(va, vb as number, t) : blend(va, vb, t);
  }
  return out as T;
}

/** Continuous difficulty d ∈ [0,1] → profile, interpolating between tier anchors. */
export function profileForDifficulty(difficulty: number): BotSkillProfile {
  const d = clamp(difficulty, 0, 1) * (TIERS.length - 1);
  const i = Math.min(TIERS.length - 2, Math.floor(d));
  return blend(TIER_PROFILES[TIERS[i]!], TIER_PROFILES[TIERS[i + 1]!], d - i);
}

export const tierDifficulty = (tier: BotTier) => TIERS.indexOf(tier) / (TIERS.length - 1);

export function nearestTier(difficulty: number): BotTier {
  return TIERS[Math.round(clamp(difficulty, 0, 1) * (TIERS.length - 1))]!;
}

/** Decision style: only shifts utility weights, never raw mechanical skill. */
export interface BotStyle {
  aggression: number;   // 0..1 — willingness to peek first / re-peek
  patience: number;     // 0..1 — preference to keep holding an angle
  investigate: number;  // 0..1 — tendency to move toward heard sounds
  repositionWindow: number; // s after losing contact during which relocating is attractive
}

export type BotStyleId = 'anchor' | 'aggressor' | 'lurker';
export const STYLES: Record<BotStyleId, BotStyle> = {
  anchor: { aggression: 0.15, patience: 0.9, investigate: 0.3, repositionWindow: 1.2 },
  aggressor: { aggression: 0.85, patience: 0.25, investigate: 0.8, repositionWindow: 0.6 },
  lurker: { aggression: 0.35, patience: 0.6, investigate: 0.55, repositionWindow: 2.2 },
};

/** Approximate median of an ex-Gaussian (accurate when sigma << tau). */
export const reactionMedian = (r: BotSkillProfile['reaction']) => r.mu + r.tau * Math.LN2;

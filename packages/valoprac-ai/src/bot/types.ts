import type { Aim, Vec3 } from '../shared/math.ts';

export interface SoundCue {
  position: Vec3;
  /** Audible radius (m) as emitted by the host footstep system. */
  radius: number;
  /** True if geometry blocks the direct path; radius is reduced like VALOPRAC (×0.65). */
  occluded?: boolean;
}

export interface PlayerObservation {
  /** 0..1 share of the player's body the host considers visible to this bot. */
  visibleFraction: number;
  head: Vec3;
  velocity: Vec3;
}

export interface BotPerceptionInput {
  time: number;
  self: {
    position: Vec3;
    velocity: Vec3;
    health: number;
    /** 0 standing … 1 fully crouched. Hosts that report it let the bot crouch in fights; without it the bot stays standing. */
    crouch?: number;
  };
  player: PlayerObservation | null;
  sounds: readonly SoundCue[];
}

/** Host-provided spatial queries. Implemented over VALOPRAC's tactical map in production. */
export interface BotWorld {
  lineOfSight(a: Vec3, b: Vec3): boolean;
  isWalkable(p: Vec3): boolean;
}

/** A place the bot may hold, with the direction it should watch. */
export interface Anchor {
  position: Vec3;
  /** Point the crosshair should rest on (usually where an enemy head would appear). */
  watch: Vec3;
  /** Optional position the bot steps to when it decides to peek. */
  peekTo?: Vec3;
}

export type BotAction = 'hold' | 'engage' | 'investigate' | 'reposition' | 'peek' | 'retreat';

export interface BotCommand {
  /** Normalized desired horizontal direction; {0,0} means brake/stand. */
  moveDirection: { x: number; z: number };
  /** True when the bot is actively counter-strafing (opposite input) to stop. */
  counterStrafe: boolean;
  walk: boolean;
  crouch: boolean;
  aim: Aim;
  fire: boolean;
  action: BotAction;
  debug: {
    detected: boolean;
    detectAt: number | null;
    aimError: number | null;
    /** The bot's own estimate of a head hit if it fired now (motor.hitChance); null unless it could fire this tick (engaging, not mid-flick, tap interval over). Low-coordination tiers underrate their movement spread. */
    hitChance: number | null;
    utility: Partial<Record<BotAction, number>>;
  };
}

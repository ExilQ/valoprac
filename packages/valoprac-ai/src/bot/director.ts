import { clamp } from '../shared/math.ts';
import { Ewma } from '../shared/stats.ts';
import { profileForDifficulty, type BotSkillProfile } from './profiles.ts';

export type EngagementOutcome = 'win' | 'loss' | 'draw';
const SCORE: Record<EngagementOutcome, number> = { win: 1, loss: 0, draw: 0.5 };
/** Early-fight gain: ×(1 + 2·e^(−n/10)), i.e. ×3 at the start, ×1.7 after 7 fights, ≈×1 after 30. */
const WARM_BOOST = 2;
const WARM_FIGHTS = 10;

export interface DirectorOptions {
  /** Player win rate to hold (flow zone). */
  targetWinRate?: number;
  initialDifficulty?: number;
  gain?: number;
  maxStep?: number;
  deadZone?: number;
  smoothing?: number;
}

export interface DirectorState {
  difficulty: number;
  targetWinRate: number;
  smoothedWinRate: number;
  engagements: number;
}

/**
 * Adaptive difficulty: nudges bot difficulty so the player's smoothed win
 * rate stays near the target. Rate-limited and dead-zoned so the bot does not
 * visibly swing after each fight.
 */
export class Director {
  difficulty: number;
  targetWinRate: number;
  engagements = 0;
  private readonly ewma: Ewma;
  private readonly gain: number;
  private readonly maxStep: number;
  private readonly deadZone: number;

  constructor(options: DirectorOptions = {}) {
    this.targetWinRate = clamp(options.targetWinRate ?? 0.6, 0.2, 0.9);
    this.difficulty = clamp(options.initialDifficulty ?? 0.35, 0, 1);
    this.gain = options.gain ?? 0.08;
    this.maxStep = options.maxStep ?? 0.05;
    this.deadZone = options.deadZone ?? 0.03;
    this.ewma = new Ewma(options.smoothing ?? 0.15, this.targetWinRate);
  }

  /**
   * `adjust` re-bases a fight against a bot of another difficulty onto this
   * one: the expected-score difference between the two (e.g. about −0.2 for a
   * win against a much easier bot), so easy wins don't read as mastery.
   */
  record(outcome: EngagementOutcome, adjust = 0): number {
    this.engagements++;
    const n = this.engagements;
    const y = clamp(SCORE[outcome] + adjust, 0, 1);
    // First fights: the starting difficulty is a guess, so average the results
    // so far (the target counts as one prior fight) instead of a slow EWMA, and
    // take larger steps that settle to the usual gain. Measured on the
    // simulator, a novice or elite player reaches their level in 8–9 fights
    // instead of 16–20; long-run jitter is unchanged. The per-fight cap stays,
    // so the bot never visibly jumps between two fights.
    const alpha = Math.max(this.ewma.alpha, 1 / (n + 1));
    this.ewma.value += alpha * (y - this.ewma.value);
    const rate = this.ewma.value;
    const warm = 1 + WARM_BOOST * Math.exp(-n / WARM_FIGHTS);
    const error = rate - this.targetWinRate;
    if (Math.abs(error) > this.deadZone)
      this.difficulty = clamp(this.difficulty + clamp(this.gain * warm * error, -this.maxStep, this.maxStep), 0, 1);
    return this.difficulty;
  }

  /** Player request: "harder" lowers the target win rate, "easier" raises it. */
  shiftTarget(direction: 'harder' | 'easier'): number {
    this.targetWinRate = clamp(this.targetWinRate + (direction === 'harder' ? -0.1 : 0.1), 0.3, 0.85);
    return this.targetWinRate;
  }

  profile(offset = 0): BotSkillProfile {
    return profileForDifficulty(this.difficulty + offset);
  }

  get smoothedWinRate(): number {
    return this.ewma.value;
  }

  snapshot(): DirectorState {
    return { difficulty: this.difficulty, targetWinRate: this.targetWinRate, smoothedWinRate: this.ewma.value, engagements: this.engagements };
  }

  static restore(state: DirectorState, options: DirectorOptions = {}): Director {
    const d = new Director({ ...options, targetWinRate: state.targetWinRate, initialDifficulty: state.difficulty });
    d.ewma.value = state.smoothedWinRate;
    d.engagements = state.engagements;
    return d;
  }
}

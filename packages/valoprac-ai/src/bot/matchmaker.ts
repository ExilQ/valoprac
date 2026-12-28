import { clamp } from '../shared/math.ts';
import { Ewma } from '../shared/stats.ts';
import { profileForDifficulty, type BotSkillProfile } from './profiles.ts';

export type EngagementOutcome = 'win' | 'loss' | 'draw';
const SCORE: Record<EngagementOutcome, number> = { win: 1, loss: 0, draw: 0.5 };

/**
 * How fast the player's win chance falls as the bot gets harder: logistic,
 * this many logits per unit of difficulty. Measured on the arena (player tiers
 * 0..1 against bots 0..1, six maps): 5.3 to 7.
 */
const SLOPE = 6;
/**
 * Slopes measured for opponents other than this repository's bot. VALOPRAC's own
 * DefenderAI changes the outcome far less: docs/ADAPTIVE_BOT.md (13.42) reports one
 * player's win rate falling by 10 to 20 points from difficulty 0 to 1, about 0.4 to
 * 0.9 logits; scripted players, not people.
 */
export const MATCH_SLOPES = { arenaBot: SLOPE, siteDefender: 0.8 } as const;
/** Strength may lie outside the bots' 0..1: a player can be weaker than the easiest bot or stronger than the hardest. */
const RANGE: readonly [number, number] = [-0.4, 1.5];
const START_DOUBT = 0.3;
/** SD a player's strength may move by between two fights: learning, tiredness, a good day. */
const DRIFT = 0.015;
const MAX_DOUBT = 0.4;
/** Points the belief is updated over (±3 SD). */
const POINTS = 25;
const RECENT = 0.12;

export const ratingOf = (strength: number) => 800 + 800 * strength;
export const strengthOf = (rating: number) => (rating - 800) / 800;

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
/** Averaging a logistic over a normal flattens it by about this much (MacKay's approximation). */
const flatten = (doubt: number, slope: number) => 1 / Math.sqrt(1 + (Math.PI / 8) * (slope * doubt) ** 2);

export interface MatchmakerOptions {
  /** Player win rate to hold (flow zone). */
  targetWinRate?: number;
  /** Difficulty of the first bot; the player is first taken to be as strong as makes that one right. */
  initialDifficulty?: number;
  /** Most the difficulty moves between two fights, so the bot does not visibly jump. */
  maxStep?: number;
  /**
   * Logits of the player's win chance lost per unit of difficulty against the bot
   * this estimate is for (MATCH_SLOPES). Not saved: pass the same one on restore.
   * Changing it changes every later difficulty, so replays must keep theirs.
   */
  slope?: number;
}

export interface MatchmakerState {
  /** Bot difficulty the player beats half the time, and the SD of that belief. */
  strength: number;
  doubt: number;
  difficulty: number;
  targetWinRate: number;
  /** Share of recent fights won, for display. */
  recentWinRate: number;
  fights: number;
}

/**
 * One estimate of how strong the player is, and the bot that suits it.
 *
 * Every fight is evidence about one number, `strength`, on the bots' own
 * difficulty scale; a win against a hard bot says more than one against an easy
 * bot, and an expected result says little. The next bot is the one the player
 * should beat at the target rate. The coach's rating, the plan's expected wins
 * and the bot's level all read this same estimate.
 */
export class Matchmaker {
  strength: number;
  doubt: number;
  difficulty: number;
  targetWinRate: number;
  fights: number;
  private readonly recent: Ewma;
  private readonly maxStep: number;
  readonly slope: number;

  constructor(options: MatchmakerOptions = {}, state?: MatchmakerState) {
    this.targetWinRate = state?.targetWinRate ?? clamp(options.targetWinRate ?? 0.6, 0.2, 0.9);
    this.difficulty = state?.difficulty ?? clamp(options.initialDifficulty ?? 0.31, 0, 1);
    this.maxStep = options.maxStep ?? 0.05;
    this.slope = options.slope !== undefined && Number.isFinite(options.slope) && options.slope > 0 ? options.slope : SLOPE;
    this.doubt = state?.doubt ?? START_DOUBT;
    this.strength = state?.strength ?? this.difficulty + this.margin();
    this.fights = state?.fights ?? 0;
    this.recent = new Ewma(RECENT, state?.recentWinRate ?? this.targetWinRate);
  }

  /** Before any fight, take the player to be right for this difficulty (e.g. from the coach's measurements). */
  startAt(difficulty: number): void {
    if (this.fights) return;
    this.difficulty = clamp(difficulty, 0, 1);
    this.strength = this.difficulty + this.margin();
  }

  /** `difficulty` is that of the bot actually fought, when it was not the suggested one. Returns the next difficulty. */
  record(outcome: EngagementOutcome, difficulty = this.difficulty): number {
    const y = SCORE[outcome], sd = Math.min(MAX_DOUBT, Math.hypot(this.doubt, DRIFT));
    let total = 0, first = 0, second = 0;
    for (let i = 0; i < POINTS; i++) {
      const z = (i / (POINTS - 1)) * 6 - 3, x = this.strength + z * sd, p = clamp(sigmoid(this.slope * (x - difficulty)), 1e-6, 1 - 1e-6);
      const w = Math.exp(-0.5 * z * z + y * Math.log(p) + (1 - y) * Math.log(1 - p));
      total += w;
      first += w * x;
      second += w * x * x;
    }
    const mean = first / total;
    this.doubt = Math.sqrt(Math.max(1e-6, second / total - mean * mean));
    this.strength = clamp(mean, RANGE[0], RANGE[1]);
    this.fights++;
    this.recent.value += Math.max(RECENT, 1 / (this.fights + 1)) * (y - this.recent.value);
    const goal = clamp(this.strength - this.margin(), 0, 1);
    return (this.difficulty += clamp(goal - this.difficulty, -this.maxStep, this.maxStep));
  }

  /** The player's chance against a bot of this difficulty (a draw counts half). */
  winChance(difficulty = this.difficulty, strength = this.strength): number {
    return sigmoid(this.slope * flatten(this.doubt, this.slope) * (strength - difficulty));
  }

  /** Player request: "harder" lowers the target win rate, "easier" raises it. */
  shiftTarget(direction: 'harder' | 'easier'): number {
    this.targetWinRate = clamp(this.targetWinRate + (direction === 'harder' ? -0.1 : 0.1), 0.3, 0.85);
    return this.targetWinRate;
  }

  profile(offset = 0): BotSkillProfile {
    return profileForDifficulty(this.difficulty + offset);
  }

  /** The strength as the rating shown to players: 800 is an even fight with the easiest bot, 1600 with the hardest. */
  get rating(): number {
    return ratingOf(this.strength);
  }

  get recentWinRate(): number {
    return this.recent.value;
  }

  snapshot(): MatchmakerState {
    return { strength: this.strength, doubt: this.doubt, difficulty: this.difficulty, targetWinRate: this.targetWinRate, recentWinRate: this.recent.value, fights: this.fights };
  }

  static restore(state: MatchmakerState, options: MatchmakerOptions = {}): Matchmaker {
    return new Matchmaker(options, state);
  }

  /**
   * Reads a saved state, or null when it is unusable. Also takes what the
   * Director saved before the two estimates became one: a level it had settled
   * on is where the player won at the target rate.
   */
  static read(v: unknown): MatchmakerState | null {
    if (!v || typeof v !== 'object') return null;
    const s = v as Record<string, unknown>;
    const within = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
    if (!within(s.difficulty, 0, 1) || !within(s.targetWinRate, 0.05, 0.95)) return null;
    const { difficulty, targetWinRate } = s;
    if (within(s.strength, ...RANGE) && within(s.doubt, 0, MAX_DOUBT) && within(s.recentWinRate, 0, 1) && within(s.fights, 0, 1e9))
      return { strength: s.strength, doubt: s.doubt, difficulty, targetWinRate, recentWinRate: s.recentWinRate, fights: Math.floor(s.fights) };
    if (!within(s.smoothedWinRate, 0, 1) || !within(s.engagements, 0, 1e9)) return null;
    const fights = Math.floor(s.engagements), m = new Matchmaker({ targetWinRate, initialDifficulty: difficulty });
    m.doubt = Math.max(0.1, START_DOUBT * Math.exp(-fights / 10));
    m.strength = clamp(difficulty + m.margin(), ...RANGE);
    return { ...m.snapshot(), recentWinRate: s.smoothedWinRate, fights };
  }

  /** How much stronger than the bot the player must be to win at the target rate. */
  private margin(): number {
    return Math.log(this.targetWinRate / (1 - this.targetWinRate)) / (this.slope * flatten(this.doubt, this.slope));
  }
}

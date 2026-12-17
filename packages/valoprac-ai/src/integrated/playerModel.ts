import type { EngagementOutcome } from '../bot/director.ts';
import { clamp } from '../shared/math.ts';
import type { Diagnosis, SkillId } from '../coach/types.ts';

/** Bot difficulty d ∈ [0,1] expressed on the Elo scale used for the player. */
export const botRating = (difficulty: number) => 800 + 800 * clamp(difficulty, 0, 1);
export const difficultyForRating = (rating: number) => clamp((rating - 800) / 800, 0, 1);
export const expectedScore = (player: number, opponent: number) => 1 / (1 + 10 ** ((opponent - player) / 400));

export interface PlayerModelState {
  duelRating: number;
  duels: number;
  skillScores: Partial<Record<SkillId, number>>;
}

/**
 * Joins the coach's view (skill scores from recorded sessions) with the bots'
 * view (an Elo rating from duels against bots of known difficulty), so both
 * live on scales the planner and the Director can share.
 */
export class PlayerModel {
  duelRating: number;
  duels: number;
  skillScores: Partial<Record<SkillId, number>>;

  constructor(state?: Partial<PlayerModelState>) {
    this.duelRating = state?.duelRating ?? 1050;
    this.duels = state?.duels ?? 0;
    this.skillScores = { ...state?.skillScores };
  }

  /** K shrinks from 40 to 16 as the rating settles. */
  get kFactor(): number {
    return Math.max(16, 40 - this.duels);
  }

  recordDuel(outcome: EngagementOutcome, difficulty: number): number {
    const score = outcome === 'win' ? 1 : outcome === 'loss' ? 0 : 0.5;
    this.duelRating += this.kFactor * (score - expectedScore(this.duelRating, botRating(difficulty)));
    this.duels++;
    return this.duelRating;
  }

  absorbDiagnosis(diagnosis: Diagnosis): void {
    for (const e of diagnosis.estimates) if (e.confidence !== 'insufficient') this.skillScores[e.skill] = e.score;
  }

  /**
   * Starting bot difficulty. Before any duel the rating is only a prior, so
   * the coach's mechanical scores (when known) anchor the first guess.
   */
  suggestedDifficulty(): number {
    const scores = Object.values(this.skillScores);
    const fromDuels = difficultyForRating(this.duelRating);
    if (!scores.length) return fromDuels;
    // A score of 100 means "at the goal reference", which corresponds to the pro tier (0.75).
    const fromSkills = clamp(scores.reduce((a, b) => a + b, 0) / scores.length / 100, 0, 1) * 0.75;
    const w = Math.min(1, this.duels / 20);
    return clamp(w * fromDuels + (1 - w) * fromSkills, 0, 1);
  }

  snapshot(): PlayerModelState {
    return { duelRating: this.duelRating, duels: this.duels, skillScores: { ...this.skillScores } };
  }
}

/**
 * Subset of VALOPRAC's SessionSummary (src/engine/types.ts) the coach reads.
 * Rates are percentages (0–100) exactly as VALOPRAC stores them; durations are seconds.
 * Every field is optional so Review Lab exports and older records still load.
 */
export interface SummaryLike {
  shots?: number;
  heads?: number;
  bodies?: number;
  limbs?: number;
  misses?: number;
  eliminations?: number;
  headshotAccuracy?: number;
  hitAccuracy?: number;
  firstShotAccuracy?: number;
  firstShotHeadshot?: number;
  averageEliminationTime?: number;
  earlyShots?: number;
  brakingSamples?: number;
  averageThresholdDelta?: number;
  brakingConsistency?: number;
  spray?: { count?: number; meanRadius?: number; consistency?: number | null };
  reactionTimes?: number[];
  trackingAccuracy?: number;
  trackingRms?: number;
}

export interface CoachSession {
  id: string;
  /** Epoch milliseconds. */
  createdAt: number;
  mode: string;
  weapon: string;
  durationSec: number;
  summary: SummaryLike;
  /** Count of first shots, when the raw shot log was available. */
  firstShots?: number;
  /** Review Lab problem tags attached to this session. */
  tags?: string[];
  /** Drill id when the host launched this session from a plan block. */
  drillId?: string;
  /** Mouse sensitivity the session was played at, for "which one suits me". */
  sensitivity?: number;
  /** Causes of misses found in this session's shot log (analyzeShots), strongest first. */
  shotPatterns?: { id: import('./shots.ts').ShotPatternId; cost: number }[];
}

export type SkillId = 'headshot' | 'firstShot' | 'braking' | 'spray' | 'tracking' | 'reaction';
export type Confidence = 'high' | 'medium' | 'low' | 'insufficient';
export type Trend = 'improving' | 'flat' | 'declining' | 'unknown';

export interface SkillEstimate {
  skill: SkillId;
  /** In the metric's display unit (% for rates, m for spray, s for reaction). */
  estimate: number;
  low: number;
  high: number;
  /** Effective sample size behind the estimate (shots, samples or sessions). */
  samples: number;
  sessions: number;
  confidence: Confidence;
  trend: Trend;
  /** Change per 10 sessions in display units (sign follows the raw metric). */
  slopePer10: number;
  /** 0 = at goal, 1 = at or beyond the floor. */
  gap: number;
  /** 0..100 skill score derived from the gap. */
  score: number;
}

export interface Evidence {
  metric: string;
  value: string;
  detail: string;
}

export interface Finding {
  skill: SkillId;
  priority: number;
  estimate: SkillEstimate;
  matchedTags: string[];
  evidence: Evidence[];
  /** Korean one-line explanation. */
  headline: string;
}

export interface Diagnosis {
  generatedAt: number;
  sessionsAnalyzed: number;
  estimates: SkillEstimate[];
  /** Ranked weaknesses with sufficient data. */
  findings: Finding[];
  /** Skills that need more data before any judgement. */
  needsData: SkillId[];
  strengths: SkillId[];
}

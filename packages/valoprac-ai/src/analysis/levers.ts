import { profileForDifficulty, type BotSkillProfile } from '../bot/profiles.ts';
import type { SkillId } from '../coach/types.ts';
import { josa } from '../shared/korean.ts';
import { clamp } from '../shared/math.ts';
import { runDuel } from '../sim/duel.ts';

/**
 * Which one change would win the player the most fights?
 *
 * The player's mechanics are a peeker profile (the same parameters the bots
 * use), fitted from logged fights or put together from partial measurements.
 * Each lever moves one part of it a set way toward a reference tier, and the
 * player's fights are replayed with and without the change on the same seeds,
 * so the difference in win rate is the lever's own effect and not luck. The
 * answer is a simulation estimate with an interval, never a promise.
 */
export type LeverId = 'placement' | 'reaction' | 'flick' | 'stopping' | 'peek';

export interface PlayerMechanics {
  profile: BotSkillProfile;
  /** m past the corner edge the player swings before shooting. */
  peekWidth: number;
}

/** One fight: 1 = the player (peeker) wins, 0 = loses, 0.5 = draw. */
export type DuelEvaluator = (peeker: BotSkillProfile, fight: { difficulty: number; seed: number; peekWidth: number }) => number;

export interface LeverResult {
  lever: LeverId;
  label: string;
  /** The player's value and the value tried, in plain units (Korean text). */
  current: string;
  target: string;
  /** Win rates (0..1) over the same fights. */
  baseline: number;
  improved: number;
  /** improved − baseline, with a 95% interval from the paired fights. */
  gain: number;
  low: number;
  high: number;
  /** True when the interval is above zero. */
  clear: boolean;
  /** True when the interval is below zero: the change would lose fights. */
  worse: boolean;
  /** True when the player's own value for this lever was measured; false when it is the tier's assumption. */
  measured: boolean;
  /** Coach skill whose drills train this lever. */
  skill: SkillId;
  advice: string;
}

export interface LeverAnalysis {
  difficulties: number[];
  rounds: number;
  baseline: number;
  /** Levers that could be tried, largest gain first. */
  levers: LeverResult[];
  /** Levers where the player already matches the reference. */
  alreadyThere: LeverId[];
  /** Largest clear gain among measured levers (or among all, when none is marked measured). */
  top: LeverResult | null;
  /** Korean one-line answer. */
  headline: string;
}

export interface LeverOptions {
  /** Bot difficulties the player fights (cycled over the rounds). */
  difficulties: number[];
  /** Fights per variant (default 300). */
  rounds?: number;
  seed?: number;
  /** Tier the levers move toward (default 0.75, the pro tier). */
  referenceDifficulty?: number;
  /** Share of the gap to the reference each lever closes (default 0.5). */
  step?: number;
  /** Tight peek the peek lever moves toward, m past the edge (default 0.6). */
  tightPeek?: number;
  evaluate?: DuelEvaluator;
  /**
   * Levers whose current value was measured from the player. The others are
   * assumptions from the tier the profile started from: they are still tried,
   * but the headline only recommends a measured one. Default: all.
   */
  measured?: readonly LeverId[];
}

interface LeverInfo { label: string; skill: SkillId; advice: string }

export const LEVERS: Record<LeverId, LeverInfo> = {
  placement: {
    label: '조준점 미리 두기', skill: 'firstShot',
    advice: '모서리를 돌기 전에 조준점을 적 머리가 나올 높이·위치에 미리 두면 보는 순간 쏠 수 있어요.',
  },
  reaction: {
    label: '반응 속도', skill: 'reaction',
    advice: '등장 표적·좌우 전환 훈련을 짧게 자주 하면 보고 움직이기까지의 시간이 줄어요.',
  },
  flick: {
    label: '조준 이동 정확도', skill: 'headshot',
    advice: '머리 높이 고정 정밀 사격으로 한 번에 머리에 붙이는 연습을 하면 보정에 쓰는 시간이 줄어요.',
  },
  stopping: {
    label: '멈추고 쏘기', skill: 'braking',
    advice: '쏘기 직전에 반대 방향 키로 멈추고(카운터 스트레이프) 쏘면 첫 발이 모여요.',
  },
  peek: {
    label: '짧게 피킹', skill: 'braking',
    advice: '모서리에서 크게 뛰어나가기보다 몸이 막 보일 만큼만 나가면 적이 볼 수 있는 시간이 줄어요.',
  },
};

export const LEVER_ORDER: LeverId[] = ['placement', 'reaction', 'flick', 'stopping', 'peek'];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const deg = (rad: number) => `${((rad * 180) / Math.PI).toFixed(1)}°`;
const ms = (s: number) => `${Math.round(s * 1000)} ms`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const reactionMedian = (r: BotSkillProfile['reaction']) => r.mu + r.tau * Math.LN2;

/** The duel simulator's corner peek against a defender at each difficulty. */
export const simulatorEvaluator: DuelEvaluator = (peeker, fight) => {
  const w = runDuel({ seed: fight.seed, defender: profileForDifficulty(fight.difficulty), peeker, peekWidth: fight.peekWidth }).winner;
  return w === 'peeker' ? 1 : w === 'draw' ? 0.5 : 0;
};

interface Variant { lever: LeverId; mechanics: PlayerMechanics; current: string; target: string }

/**
 * The player's mechanics with one lever moved `step` of the way toward the
 * reference, or null when the player is already at or past it.
 */
export function applyLever(lever: LeverId, m: PlayerMechanics, ref: BotSkillProfile, step: number, tightPeek: number): Variant | null {
  const p = structuredClone(m.profile);
  const out = (current: string, target: string): Variant => ({ lever, mechanics: { profile: p, peekWidth: lever === 'peek' ? round(lerp(m.peekWidth, tightPeek, step), 3) : m.peekWidth }, current, target });
  switch (lever) {
    case 'placement': {
      if (p.crosshairPlacementError <= ref.crosshairPlacementError) return null;
      p.crosshairPlacementError = lerp(p.crosshairPlacementError, ref.crosshairPlacementError, step);
      return out(`머리에서 ${deg(m.profile.crosshairPlacementError)}`, deg(p.crosshairPlacementError));
    }
    case 'reaction': {
      const before = reactionMedian(p.reaction);
      if (before <= reactionMedian(ref.reaction)) return null;
      p.reaction = { mu: lerp(p.reaction.mu, ref.reaction.mu, step), sigma: lerp(p.reaction.sigma, ref.reaction.sigma, step), tau: lerp(p.reaction.tau, ref.reaction.tau, step) };
      return out(`중앙값 ${ms(before)}`, ms(reactionMedian(p.reaction)));
    }
    case 'flick': {
      if (p.aim.landingNoise <= ref.aim.landingNoise && p.aim.fittsB <= ref.aim.fittsB) return null;
      const before = p.aim.landingNoise;
      p.aim = {
        ...p.aim,
        fittsA: lerp(p.aim.fittsA, Math.min(p.aim.fittsA, ref.aim.fittsA), step),
        fittsB: lerp(p.aim.fittsB, Math.min(p.aim.fittsB, ref.aim.fittsB), step),
        landingNoise: lerp(p.aim.landingNoise, Math.min(p.aim.landingNoise, ref.aim.landingNoise), step),
        landingFloor: lerp(p.aim.landingFloor, Math.min(p.aim.landingFloor, ref.aim.landingFloor), step),
      };
      return out(`착지 오차 ${pct(before)}`, pct(p.aim.landingNoise));
    }
    case 'stopping': {
      if (p.fire.stopBeforeShoot >= ref.fire.stopBeforeShoot && p.coupling.coordination >= ref.coupling.coordination) return null;
      const before = p.fire.stopBeforeShoot;
      p.fire = {
        ...p.fire,
        stopBeforeShoot: lerp(before, Math.max(before, ref.fire.stopBeforeShoot), step),
        minHitChance: lerp(p.fire.minHitChance, Math.max(p.fire.minHitChance, ref.fire.minHitChance), step),
      };
      p.coupling = { ...p.coupling, coordination: lerp(p.coupling.coordination, Math.max(p.coupling.coordination, ref.coupling.coordination), step) };
      return out(`멈추고 쏜 비율 ${pct(before)}`, pct(p.fire.stopBeforeShoot));
    }
    case 'peek': {
      if (m.peekWidth <= tightPeek) return null;
      return out(`모서리에서 ${m.peekWidth.toFixed(2)} m`, `${lerp(m.peekWidth, tightPeek, step).toFixed(2)} m`);
    }
  }
}

/** Mean and 95% interval of paired differences. */
function paired(base: number[], other: number[]): { mean: number; low: number; high: number } {
  const n = base.length;
  const d = base.map((b, i) => other[i]! - b);
  const mean = d.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const half = 1.96 * sd / Math.sqrt(n);
  return { mean, low: mean - half, high: mean + half };
}

export function analyzeLevers(m: PlayerMechanics, options: LeverOptions): LeverAnalysis {
  const difficulties = options.difficulties.filter((d) => Number.isFinite(d)).map((d) => clamp(d, 0, 1));
  if (!difficulties.length) throw new Error('analyzeLevers needs at least one difficulty');
  const rounds = Math.max(20, Math.round(options.rounds ?? 300));
  const seed = options.seed ?? 1;
  const step = clamp(options.step ?? 0.5, 0.05, 1);
  const tightPeek = options.tightPeek ?? 0.6;
  const evaluate = options.evaluate ?? simulatorEvaluator;
  const ref = profileForDifficulty(options.referenceDifficulty ?? 0.75);

  // The same fights for every variant: only the lever differs.
  const play = (mech: PlayerMechanics) => Array.from({ length: rounds }, (_, i) =>
    evaluate(mech.profile, { difficulty: difficulties[i % difficulties.length]!, seed: seed + i, peekWidth: mech.peekWidth }));
  const base = play(m);
  const baseline = base.reduce((a, b) => a + b, 0) / rounds;

  const levers: LeverResult[] = [];
  const alreadyThere: LeverId[] = [];
  for (const id of LEVER_ORDER) {
    const v = applyLever(id, m, ref, step, tightPeek);
    if (!v) { alreadyThere.push(id); continue; }
    const got = play(v.mechanics);
    const diff = paired(base, got);
    const info = LEVERS[id];
    levers.push({
      lever: id, label: info.label, current: v.current, target: v.target,
      baseline, improved: got.reduce((a, b) => a + b, 0) / rounds,
      gain: diff.mean, low: diff.low, high: diff.high, clear: diff.low > 0, worse: diff.high < 0,
      measured: options.measured ? options.measured.includes(id) : true, skill: info.skill, advice: info.advice,
    });
  }
  levers.sort((a, b) => b.gain - a.gain);
  const top = levers.find((l) => l.clear && l.measured) ?? null;
  const headline = top
    ? `가장 큰 효과는 ${josa(top.label, '이에요/예요')}. ${top.current} → ${top.target}이면 승률이 ${pct(top.baseline)}에서 ${pct(top.improved)}까지 오를 것으로 추정돼요.`
    : '측정된 부분 중 한 가지만 바꿔서 승률이 뚜렷하게 오르는 건 없어요. 기록이 더 쌓이면 다시 볼게요.';
  return { difficulties, rounds, baseline, levers, alreadyThere, top, headline };
}

/** Plain-text report: the headline, then one line per lever. */
export function renderLevers(a: LeverAnalysis): string {
  const signed = (v: number) => { const r = Math.round(v * 100); return `${r >= 0 ? '+' : '−'}${Math.abs(r)}%p`; };
  const lines = [a.headline, ''];
  for (const l of a.levers)
    lines.push(`- ${l.label}: ${l.current} → ${l.target}, 승률 ${signed(l.gain)} (95% 구간 ${signed(l.low)}~${signed(l.high)})`
      + `${l.clear ? '' : l.worse ? ', 오히려 불리' : ', 뚜렷하지 않음'}${l.measured ? '' : ', 지금 값은 측정이 아닌 같은 실력대 가정'}`);
  if (a.alreadyThere.length) lines.push(`- 이미 기준 이상: ${a.alreadyThere.map((id) => LEVERS[id].label).join(', ')}`);
  lines.push('', `시뮬레이션 추정치예요. 같은 교전 ${a.rounds}회를 바꾼 부분만 다르게 다시 돌려 비교했어요.`);
  return lines.join('\n');
}

export interface PartialMeasurements {
  /** Median seconds from seeing the enemy to starting to aim. */
  reactionMedian?: number | null;
  /** Crosshair distance from the enemy's head when they appear (rad, RMS). */
  placementError?: number | null;
  /** Share of first shots fired while (nearly) still, 0..1. */
  stillRate?: number | null;
  peekWidth?: number | null;
}

/**
 * Mechanics from what has been measured, the rest taken from the bot tier at
 * `baseDifficulty`. Unmeasured parts are the tier's, so levers on them say
 * what that tier would gain, not what this player would.
 */
export function mechanicsFromMeasurements(measured: PartialMeasurements, baseDifficulty: number): PlayerMechanics {
  const profile = structuredClone(profileForDifficulty(baseDifficulty));
  const r = measured.reactionMedian;
  if (r != null && Number.isFinite(r) && r > 0.05 && r < 1.5) {
    // Keep the tier's shape, move it so the median matches.
    const shift = r - reactionMedian(profile.reaction);
    profile.reaction = { ...profile.reaction, mu: Math.max(0.05, profile.reaction.mu + shift) };
  }
  const pe = measured.placementError;
  if (pe != null && Number.isFinite(pe) && pe >= 0 && pe < 1) profile.crosshairPlacementError = pe;
  const still = measured.stillRate;
  if (still != null && Number.isFinite(still)) profile.fire.stopBeforeShoot = clamp(still, 0, 1);
  const pw = measured.peekWidth;
  return { profile, peekWidth: pw != null && Number.isFinite(pw) ? clamp(pw, 0.2, 3) : 0.9 };
}

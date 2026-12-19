import { median } from '../shared/stats.ts';
import type { Evidence, SkillId } from './types.ts';

/**
 * Shot-by-shot analysis: why shots missed, read from VALOPRAC's per-shot log
 * (SessionData.shots, ShotEvent in src/engine/types.ts). The session summary
 * says how often the player hit; this says what the misses had in common.
 *
 * Each pattern compares two groups of the player's own shots in the same
 * session(s) and is only reported when the gap clears sampling noise
 * (two-proportion z ≥ Z_MIN and at least MIN_DIFF points), so a small sample
 * never produces a confident-sounding cause. `cost` is the share of good shots
 * the pattern explains: if the weaker group had shot like the stronger one,
 * the session's rate would have been `cost` points higher.
 */
export interface ShotVec { x: number; y: number; z: number }

/** The ShotEvent fields this module reads; all but the first four are optional. */
export interface ShotLike {
  timestamp: number;
  firstShot: boolean;
  /** 'head' | 'torso' | 'arm' | 'leg' | 'wall' | 'miss'. */
  hit: string;
  targetId: number | null;
  angularError?: number | null;
  position?: ShotVec;
  direction?: ShotVec;
  targetPosition?: ShotVec | null;
  velocity?: ShotVec;
  /**
   * VALOPRAC 13.20+: the eye and the head the angular error was measured to.
   * Present on misses too, so a crosshair that missed the whole target still
   * shows which way it was off. Older logs only have targetPosition on hits.
   */
  aimReference?: { head: ShotVec; eye: ShotVec };
  accuracyState?: string;
  weapon?: string;
}

export type ShotPatternId = 'moving' | 'burstDecay' | 'aimLow' | 'aimHigh' | 'sideBias' | 'far' | 'lateDrop';

export interface ShotPattern {
  id: ShotPatternId;
  skill: SkillId;
  /** Points of the session's good-shot rate this pattern explains (0..100). */
  cost: number;
  /** Shots in the weaker group / all shots read. */
  share: number;
  /** Korean one-line explanation. */
  headline: string;
  /** Korean one-line fix. */
  advice: string;
  evidence: Evidence[];
  /** Drill from DRILLS that trains the fix, when one fits. */
  drillId: string | null;
}

export interface ShotAnalysis {
  shotsRead: number;
  /** What counts as a good shot: a head hit, or any hit on a target in spray practice. */
  goal: 'head' | 'hit';
  rate: number;
  patterns: ShotPattern[];
  /** Median signed aim offsets on shots at a target, in degrees (null without geometry). */
  offsets: { vertical: number | null; horizontal: number | null; samples: number };
}

const Z_MIN = 2;
/** The burst split tries four cut points and keeps the best, so it needs a stricter bar. */
const Z_BEST_OF = 2.5;
const MIN_DIFF = 8;
const MIN_GROUP = 12;
const MIN_SHOTS = 30;
/** Eye height of a standing player and head height of a standing target in VALOPRAC (m). */
const EYE = 1.64, HEAD = 1.68;
const DEG = 180 / Math.PI;
const MOVING_STATES = new Set(['running', 'walking', 'airborne', 'landing', 'crouchMoving']);
const ON_TARGET = new Set(['head', 'torso', 'arm', 'leg']);

const pct = (v: number) => `${Math.round(v)}%`;
const deg = (v: number) => `${Math.abs(v).toFixed(1)}°`;

interface Split { a: ShotLike[]; b: ShotLike[] }

/** Two-proportion z for rate(a) > rate(b). */
function zScore(ga: number, na: number, gb: number, nb: number): number {
  const p = (ga + gb) / (na + nb);
  const se = Math.sqrt(p * (1 - p) * (1 / na + 1 / nb));
  return se > 0 ? (ga / na - gb / nb) / se : 0;
}

export function analyzeShots(shots: readonly ShotLike[], mode = 'precision'): ShotAnalysis {
  const goal: ShotAnalysis['goal'] = mode === 'spray' ? 'hit' : 'head';
  const good = (s: ShotLike) => (goal === 'head' ? s.hit === 'head' : ON_TARGET.has(s.hit));
  const list = shots.filter((s) => Number.isFinite(s.timestamp)).sort((x, y) => x.timestamp - y.timestamp);
  const n = list.length;
  const goodCount = list.filter(good).length;
  const rate = n ? (100 * goodCount) / n : NaN;
  const offsets = aimOffsets(list);
  const out: ShotAnalysis = { shotsRead: n, goal, rate, patterns: [], offsets };
  if (n < MIN_SHOTS) return out;
  const label = goal === 'head' ? '머리 명중' : '명중';

  /** Reports `weak` as worse than `strong` when the gap clears the noise. */
  const compare = (split: Split, zMin: number, make: (rw: number, rs: number) => Omit<ShotPattern, 'cost' | 'share' | 'evidence'> & { evidence?: Evidence[] }) => {
    const { a: strong, b: weak } = split;
    if (strong.length < MIN_GROUP || weak.length < MIN_GROUP) return;
    const gs = strong.filter(good).length, gw = weak.filter(good).length;
    const rs = (100 * gs) / strong.length, rw = (100 * gw) / weak.length;
    if (rs - rw < MIN_DIFF || zScore(gs, strong.length, gw, weak.length) < zMin) return;
    const p = make(rw, rs);
    out.patterns.push({
      ...p,
      cost: ((rs - rw) * weak.length) / n,
      share: weak.length / n,
      evidence: [
        { metric: `${label} 비교`, value: `${pct(rw)} vs ${pct(rs)}`, detail: `해당 탄 ${weak.length}발, 나머지 비교 탄 ${strong.length}발` },
        ...(p.evidence ?? []),
      ],
    });
  };

  // 1. Shots fired while moving.
  const movingKnown = list.filter((s) => s.accuracyState !== undefined || s.velocity !== undefined);
  const isMoving = (s: ShotLike) => (s.accuracyState !== undefined ? MOVING_STATES.has(s.accuracyState) : Math.hypot(s.velocity!.x, s.velocity!.z) > 1.4);
  compare({ a: movingKnown.filter((s) => !isMoving(s)), b: movingKnown.filter(isMoving) }, Z_MIN, (rw, rs) => ({
    id: 'moving', skill: 'braking', drillId: 'br-core',
    headline: `움직이는 중에 쏜 탄이 ${pct((100 * movingKnown.filter(isMoving).length) / n)}이고, 이때 ${label}이 ${pct(rw)}로 멈춰서 쏜 탄(${pct(rs)})보다 낮아요.`,
    advice: '쏘기 직전에 반대 방향 키를 짧게 눌러 완전히 멈춘 뒤 쏘세요.',
  }));

  // 3. Accuracy falling off deeper into a burst. The position in the burst is
  // counted from the last first shot (VALOPRAC marks a shot first when the
  // recoil pattern has reset); magazineShot counts since the reload instead.
  const inBurst: { s: ShotLike; pos: number }[] = [];
  let pos = 0;
  for (const s of list) { pos = s.firstShot ? 0 : pos + 1; inBurst.push({ s, pos }); }
  let bestSplit: { k: number; z: number } | null = null;
  for (const k of [2, 3, 4, 5]) {
    const a = inBurst.filter((b) => b.pos < k), b = inBurst.filter((b) => b.pos >= k);
    if (a.length < MIN_GROUP || b.length < MIN_GROUP) continue;
    const z = zScore(a.filter((x) => good(x.s)).length, a.length, b.filter((x) => good(x.s)).length, b.length);
    if (!bestSplit || z > bestSplit.z) bestSplit = { k, z };
  }
  if (bestSplit) {
    const k = bestSplit.k;
    compare({ a: inBurst.filter((b) => b.pos < k).map((b) => b.s), b: inBurst.filter((b) => b.pos >= k).map((b) => b.s) }, Z_BEST_OF, (rw, rs) => ({
      id: 'burstDecay', skill: 'spray', drillId: 'sp-core',
      headline: `연사 ${k + 1}발째부터 ${label}이 ${pct(rw)}로 떨어져요 (그 전 ${pct(rs)}).`,
      advice: `${k}발까지만 끊어 쏘고 다시 조준하거나, ${k + 1}발째부터 아래로 당기는 힘을 늘리세요.`,
    }));
  }

  // 4. Crosshair height and side: where the aim sat relative to the head.
  if (offsets.samples >= MIN_GROUP && offsets.vertical !== null && goal === 'head') {
    const v = offsets.vertical, misses = list.filter((s) => !good(s) && aimOffset(s) !== null).length;
    if (Math.abs(v) >= 0.4 && signTest(list, 'vertical') && misses >= MIN_GROUP) {
      const low = v < 0;
      out.patterns.push({
        id: low ? 'aimLow' : 'aimHigh', skill: 'headshot', drillId: 'hs-core',
        cost: Math.min(100 - rate, (100 * misses) / n) * Math.min(1, Math.abs(v) / 2) * 0.5,
        share: offsets.samples / n,
        headline: `조준점이 머리보다 평균 ${deg(v)} ${low ? '낮아요' : '높아요'}. 빗나간 탄이 주로 머리 ${low ? '아래(몸통)' : '위'}로 가요.`,
        advice: low ? '표적을 기다릴 때 조준점을 머리 높이로 올려 두고, 옆으로만 움직이세요.' : '조준점을 조금 내려 머리 한가운데에 두세요.',
        evidence: [{ metric: '세로 조준 오차 중앙값', value: `${low ? '아래' : '위'} ${deg(v)}`, detail: `표적을 향한 탄 ${offsets.samples}발 기준` }],
      });
    }
  }
  if (offsets.samples >= MIN_GROUP && offsets.horizontal !== null) {
    const h = offsets.horizontal, misses = list.filter((s) => !good(s) && aimOffset(s) !== null).length;
    if (Math.abs(h) >= 0.4 && signTest(list, 'horizontal') && misses >= MIN_GROUP) {
      const right = h > 0;
      out.patterns.push({
        id: 'sideBias', skill: 'firstShot', drillId: 'fs-core',
        cost: Math.min(100 - rate, (100 * misses) / n) * Math.min(1, Math.abs(h) / 2) * 0.5,
        share: offsets.samples / n,
        headline: `탄이 머리보다 평균 ${deg(h)} ${right ? '오른쪽' : '왼쪽'}으로 치우쳐요.`,
        advice: right ? '표적으로 옮길 때 조금 일찍 멈추세요. 끌고 가다 지나치는 경우가 많아요.' : '표적까지 끝까지 옮긴 뒤 쏘세요. 덜 옮긴 채 쏘는 경우가 많아요.',
        evidence: [{ metric: '가로 조준 오차 중앙값', value: `${right ? '오른쪽' : '왼쪽'} ${deg(h)}`, detail: `표적을 향한 탄 ${offsets.samples}발 기준` }],
      });
    }
  }

  // 5. Far targets. A head is a smaller angle far away, so hit rates always fall
  // with distance; the pattern compares the angular aim error instead, which a
  // steady hand keeps the same at any range.
  const ranged = list
    .filter((s) => (s.aimReference || (s.position && s.targetPosition)) && typeof s.angularError === 'number' && Number.isFinite(s.angularError))
    .map((s) => {
      const a = s.aimReference ? s.aimReference.eye : s.position!, b = s.aimReference ? s.aimReference.head : s.targetPosition!;
      return { s, d: Math.hypot(b.x - a.x, b.z - a.z), e: s.angularError! };
    });
  if (ranged.length >= 2 * MIN_GROUP) {
    const cut = Math.max(20, median(ranged.map((r) => r.d)));
    const near = ranged.filter((r) => r.d < cut), far = ranged.filter((r) => r.d >= cut);
    if (near.length >= MIN_GROUP && far.length >= MIN_GROUP) {
      const tight = median(near.map((r) => r.e));
      const tn = near.filter((r) => r.e <= tight).length, tf = far.filter((r) => r.e <= tight).length;
      const rn = (100 * tn) / near.length, rf = (100 * tf) / far.length;
      if (rn - rf >= MIN_DIFF && zScore(tn, near.length, tf, far.length) >= Z_MIN) {
        const en = median(near.map((r) => r.e)), ef = median(far.map((r) => r.e));
        out.patterns.push({
          id: 'far', skill: 'headshot', drillId: 'hs-adv',
          cost: (((rn - rf) * far.length) / n) * (Math.max(rate, 1) / 100) * 2,
          share: far.length / n,
          headline: `${Math.round(cut)} m보다 먼 표적에서 조준 오차가 ${deg(ef)}로, 가까운 표적(${deg(en)})보다 커요.`,
          advice: '먼 표적은 한 발씩 끊어 쏘고, 쏘기 전 조준점이 멈췄는지 확인하세요.',
          evidence: [{ metric: '조준 오차 중앙값', value: `먼 표적 ${deg(ef)} vs 가까운 표적 ${deg(en)}`, detail: `먼 표적 ${far.length}발, 가까운 표적 ${near.length}발` }],
        });
      }
    }
  }

  // 6. A drop late in the session (tiredness or lost focus).
  const half = Math.floor(n / 2);
  compare({ a: list.slice(0, half), b: list.slice(half) }, Z_MIN, (rw, rs) => ({
    id: 'lateDrop', skill: 'headshot', drillId: null,
    headline: `세션 후반에 ${label}이 ${pct(rw)}로, 전반(${pct(rs)})보다 떨어졌어요.`,
    advice: '집중이 떨어지기 전에 끊으세요. 짧은 세션 여러 번이 긴 세션 한 번보다 나아요.',
  }));

  out.patterns.sort((x, y) => y.cost - x.cost);
  return out;
}

/**
 * Signed aim offset of one shot relative to the target's head, in degrees.
 * Horizontal is exact (the head sits above the target's root); vertical uses
 * the recorded total angular error and picks the sign from the expected head
 * height, and is left out when the two can't be told apart.
 */
export function aimOffset(s: ShotLike): { vertical: number | null; horizontal: number } | null {
  if (!s.direction) return null;
  const dh = Math.hypot(s.direction.x, s.direction.z);
  if (dh < 1e-6) return null;
  const fx = s.direction.x / dh, fz = s.direction.z / dh;
  const shotElev = Math.atan2(s.direction.y, dh) * DEG;
  // Exact geometry when the log names the eye and the head.
  if (s.aimReference) {
    const { head, eye } = s.aimReference;
    const dx = head.x - eye.x, dz = head.z - eye.z, dist = Math.hypot(dx, dz);
    if (dist < 1) return null;
    const tx = dx / dist, tz = dz / dist;
    const horizontal = Math.atan2(fx * -tz + fz * tx, fx * tx + fz * tz) * DEG;
    return { horizontal, vertical: shotElev - Math.atan2(head.y - eye.y, dist) * DEG };
  }
  if (!s.position || !s.targetPosition || s.targetId === null) return null;
  const dx = s.targetPosition.x - s.position.x, dz = s.targetPosition.z - s.position.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1) return null;
  const tx = dx / dist, tz = dz / dist;
  // three.js: looking along -z, +x is to the right, so right = (-tz, 0, tx).
  const horizontal = Math.atan2(fx * -tz + fz * tx, fx * tx + fz * tz) * DEG;
  let vertical: number | null = null;
  const err = s.angularError;
  if (typeof err === 'number' && Number.isFinite(err) && err >= 0 && err < 30) {
    const v = Math.sqrt(Math.max(0, err * err - horizontal * horizontal));
    const headElev = Math.atan2(s.targetPosition.y + HEAD - (s.position.y + EYE), dist) * DEG;
    // The head estimate is only good to about ±0.3 m (crouch, bob).
    const slack = Math.atan2(0.3, dist) * DEG;
    if (v < 0.15) vertical = 0;
    else if (Math.abs(shotElev - headElev) > slack) vertical = shotElev < headElev ? -v : v;
  }
  return { vertical, horizontal };
}

/**
 * Shots where the aim shows placement, not recoil: first shots (VALOPRAC marks
 * a shot first once the recoil pattern has reset). Falls back to every shot
 * when too few are marked.
 */
function settled(list: readonly ShotLike[]): readonly ShotLike[] {
  const out = list.filter((s) => s.firstShot);
  return out.length >= MIN_GROUP ? out : list;
}

function aimOffsets(all: readonly ShotLike[]): ShotAnalysis['offsets'] {
  const vs: number[] = [], hs: number[] = [];
  for (const s of settled(all)) {
    const o = aimOffset(s);
    if (!o) continue;
    hs.push(o.horizontal);
    if (o.vertical !== null) vs.push(o.vertical);
  }
  return { vertical: vs.length >= MIN_GROUP ? median(vs) : null, horizontal: hs.length >= MIN_GROUP ? median(hs) : null, samples: hs.length };
}

/** Sign test: are clearly more offsets on one side than chance would give (z ≥ Z_MIN)? */
function signTest(all: readonly ShotLike[], axis: 'vertical' | 'horizontal'): boolean {
  let pos = 0, neg = 0;
  for (const s of settled(all)) {
    const v = aimOffset(s)?.[axis];
    if (v === null || v === undefined || Math.abs(v) < 0.15) continue;
    if (v > 0) pos++; else neg++;
  }
  const m = pos + neg;
  return m >= MIN_GROUP && Math.abs(pos - neg) / Math.sqrt(m) >= Z_MIN;
}

/** Korean lines for the top patterns, for chat or a results card. */
export function renderShotAnalysis(a: ShotAnalysis, max = 2): string[] {
  if (a.shotsRead < MIN_SHOTS) return [`탄 기록이 ${a.shotsRead}발이라 원인 분석은 ${MIN_SHOTS}발부터 해요.`];
  if (!a.patterns.length) return ['빗나간 탄에서 뚜렷하게 반복되는 원인은 보이지 않아요.'];
  return a.patterns.slice(0, max).map((p) => `${p.headline} ${p.advice}`);
}

/** What a stored session keeps of its shot analysis: pattern ids and their cost, nothing else. */
export interface StoredShotPattern { id: ShotPatternId; cost: number }

export const SHOT_PATTERN_IDS: readonly ShotPatternId[] = ['moving', 'burstDecay', 'aimLow', 'aimHigh', 'sideBias', 'far', 'lateDrop'];

export const SHOT_PATTERN_SKILL: Record<ShotPatternId, SkillId> = {
  moving: 'braking', burstDecay: 'spray', aimLow: 'headshot', aimHigh: 'headshot', sideBias: 'firstShot', far: 'headshot', lateDrop: 'headshot',
};

const PATTERN_LABEL: Record<ShotPatternId, string> = {
  moving: '움직이며 사격', burstDecay: '연사 후반 흔들림', aimLow: '조준점 낮음', aimHigh: '조준점 높음',
  sideBias: '좌우 치우침', far: '먼 표적 오차', lateDrop: '후반 집중 저하',
};
export const describeShotPattern = (id: ShotPatternId) => PATTERN_LABEL[id];

export function storeShotPatterns(a: ShotAnalysis): StoredShotPattern[] {
  return a.patterns.slice(0, 4).map((p) => ({ id: p.id, cost: Math.round(p.cost * 10) / 10 }));
}

export interface RecurringShotPattern { id: ShotPatternId; skill: SkillId; label: string; sessions: number; of: number; meanCost: number }

/**
 * Patterns that keep coming back across recent sessions with a shot log: a
 * cause seen in one session can be chance, the same one in 3 of the last 6 is
 * a habit worth naming.
 */
export function recurringShotPatterns(sessions: readonly { createdAt: number; shotPatterns?: readonly StoredShotPattern[] }[], window = 6, minSessions = 3): RecurringShotPattern[] {
  const recent = sessions.filter((s) => s.shotPatterns).sort((a, b) => b.createdAt - a.createdAt).slice(0, window);
  const out: RecurringShotPattern[] = [];
  for (const id of SHOT_PATTERN_IDS) {
    const hits = recent.flatMap((s) => s.shotPatterns!.filter((p) => p.id === id));
    if (hits.length < minSessions) continue;
    out.push({ id, skill: SHOT_PATTERN_SKILL[id], label: PATTERN_LABEL[id], sessions: hits.length, of: recent.length, meanCost: hits.reduce((t, p) => t + p.cost, 0) / hits.length });
  }
  return out.sort((a, b) => b.sessions - a.sessions || b.meanCost - a.meanCost);
}

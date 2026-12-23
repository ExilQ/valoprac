import { PEEK_KINDS, type PeekKind } from '../bot/peek.ts';
import { HEAD_RADIUS } from '../bot/motor.ts';

/**
 * What a player's held angles look like over many rounds, and what to change.
 * Distances are metres at the enemy's range, so advice reads the same at 8 m
 * and at 18 m.
 */
export interface HoldSample {
  outcome: 'win' | 'loss' | 'draw';
  kind: PeekKind;
  /**
   * Crosshair at the moment the head came into view. `gap`: m past the edge
   * into the open (negative: on the cover); `height`: m above a standing head.
   */
  held: { gap: number; height: number } | null;
  /** Where the head then was: s after it appeared, m past the edge. */
  head: readonly (readonly [number, number])[];
  /** First shot at or after the head appeared. */
  shot: { after: number; head: boolean; speed: number } | null;
  /** Shots fired before anything was in view. */
  early: number;
  /** rad/s the crosshair was being swept at as the head appeared. */
  sweep: number;
}

export type HoldAdviceId = 'low' | 'high' | 'hugging' | 'wide' | 'early' | 'moving' | 'sweeping' | 'peek';
/**
 * `value` is the number behind the advice, for hosts that word it themselves:
 * m for low/high/hugging/wide (how far to move the crosshair), a share for
 * early/moving/sweeping, and the win rate against `kind` for peek.
 */
export interface HoldAdvice { id: HoldAdviceId; text: string; value: number; kind?: PeekKind }

export interface HoldReview {
  rounds: number;
  winRate: number | null;
  /** s from the head appearing to the first shot (median). */
  toShot: number | null;
  firstShotHead: number | null;
  /** Medians of the crosshair at the appearance; rounds held at another edge are left out. */
  gap: number | null;
  height: number | null;
  /** m past the edge where the head usually is by the time this player shoots. */
  bestGap: number | null;
  /** Share of rounds in which the crosshair was at some other edge. */
  elsewhere: number | null;
  byKind: { kind: PeekKind; fought: number; won: number }[];
  /** Most useful first. */
  advice: HoldAdvice[];
}

export const PEEK_KO: Record<PeekKind, string> = { wide: '넓게 나오기', tight: '좁게 나오기', jiggle: '어깨만 보였다 나오기', quiet: '조용히 걸어 나오기', crouch: '앉으면서 나오기' };
const MIN_ROUNDS = 8;
const MIN_KIND = 6;
const OTHER_EDGE = 1.5;    // m from the edge beyond which the player was not holding it
const DEFAULT_SHOT = 0.35; // s, until the player's own time is known
const ACCURATE = 0.65;     // m/s

const mid = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const share = (n: number, of: number) => (of ? n / of : null);
const cm = (m: number) => `${Math.round(Math.abs(m) * 100)} cm`;

export function reviewHold(samples: readonly HoldSample[]): HoldReview {
  const fought = samples.filter((s) => s.outcome !== 'draw'), won = fought.filter((s) => s.outcome === 'win').length;
  const shots = samples.flatMap((s) => (s.shot ? [s.shot] : []));
  const toShot = mid(shots.map((s) => s.after));
  const held = samples.flatMap((s) => (s.held ? [s.held] : [])), here = held.filter((h) => Math.abs(h.gap) <= OTHER_EDGE);
  const gap = mid(here.map((h) => h.gap)), height = mid(here.map((h) => h.height));
  const bestGap = mid(samples.flatMap((s) => { const g = gapAt(s.head, toShot ?? DEFAULT_SHOT); return g === null ? [] : [g]; }));
  const byKind = PEEK_KINDS.map((kind) => {
    const of = fought.filter((s) => s.kind === kind);
    return { kind, fought: of.length, won: of.filter((s) => s.outcome === 'win').length };
  });
  const review: HoldReview = {
    rounds: samples.length, winRate: share(won, fought.length), toShot, firstShotHead: share(shots.filter((s) => s.head).length, shots.length),
    gap, height, bestGap, elsewhere: share(held.length - here.length, held.length), byKind, advice: [],
  };
  if (samples.length < MIN_ROUNDS) return review;

  const found: (HoldAdvice & { weight: number })[] = [];
  const add = (weight: number, id: HoldAdviceId, value: number, text: string, kind?: PeekKind) => found.push({ weight, id, value, text, ...(kind ? { kind } : {}) });
  if (height !== null && here.length >= MIN_ROUNDS && Math.abs(height) > HEAD_RADIUS * 0.7)
    add(Math.abs(height) / HEAD_RADIUS, height < 0 ? 'low' : 'high', Math.abs(height), `기다릴 때 조준이 머리보다 ${cm(height)} ${height < 0 ? '낮아요. 조금 올려서' : '높아요. 조금 내려서'} 머리 높이에 두세요.`);
  if (gap !== null && bestGap !== null && here.length >= MIN_ROUNDS) {
    const off = gap - bestGap;
    if (off < -0.3) add(1 + Math.abs(off) * 2, 'hugging', -off, `모서리에 너무 붙여 잡고 있어요. 쏠 때쯤 봇 머리는 모서리에서 ${cm(bestGap)}쯤 나와 있으니, 조준을 ${cm(off)} 더 바깥에 두세요.`);
    else if (off > 0.4) add(1 + off, 'wide', off, `모서리에서 너무 멀리 잡고 있어요. 조준을 ${cm(off)} 모서리 쪽으로 당기세요.`);
  }
  const early = share(samples.filter((s) => s.early > 0).length, samples.length)!;
  if (early > 0.25) add(1 + early * 2, 'early', early, `보이기 전에 쏜 판이 ${Math.round(early * 100)}%예요. 발소리에 바로 쏘지 말고 머리가 보일 때 누르세요.`);
  const moving = share(shots.filter((s) => s.speed > ACCURATE).length, shots.length);
  if (moving !== null && shots.length >= MIN_ROUNDS && moving > 0.25) add(1 + moving * 2, 'moving', moving, `첫 발의 ${Math.round(moving * 100)}%를 움직이면서 쐈어요. 기다리는 쪽은 서 있는 게 유리해요.`);
  const sweeping = share(samples.filter((s) => s.sweep > 0.35).length, samples.length)!;
  if (sweeping > 0.4) add(0.8 + sweeping, 'sweeping', sweeping, '기다리는 동안 조준을 계속 움직이고 있어요. 한 곳을 정해 멈춰 두면 더 빨리 쏠 수 있어요.');
  // One kind clearly behind the rest, with enough rounds on both sides to say so.
  const worst = byKind.filter((k) => k.fought >= MIN_KIND).map((k) => {
    const n = fought.length - k.fought, w = won - k.won, p = won / fought.length;
    const z = n >= MIN_KIND ? (w / n - k.won / k.fought) / Math.sqrt(Math.max(1e-6, p * (1 - p)) * (1 / n + 1 / k.fought)) : 0;
    return { ...k, z };
  }).sort((a, b) => b.z - a.z)[0];
  if (worst && worst.z > 2.2) add(1.5, 'peek', worst.won / worst.fought, `“${PEEK_KO[worst.kind]}”에 약해요(${worst.fought}판 중 ${worst.won}판 승리). ${KIND_TIP[worst.kind]}`, worst.kind);
  review.advice = found.sort((a, b) => b.weight - a.weight).slice(0, 3).map(({ weight: _, ...advice }) => advice);
  return review;
}

const KIND_TIP: Record<PeekKind, string> = {
  wide: '조준을 모서리에서 더 떨어뜨려 두고 따라가지 말고 기다렸다 쏘세요.',
  tight: '조준을 모서리 가까이 두세요.',
  jiggle: '어깨만 보일 때는 쏘지 말고 조준을 그대로 두세요.',
  quiet: '발소리가 없어도 나올 수 있으니 조용해도 조준을 풀지 마세요.',
  crouch: '머리가 내려가니 첫 발이 빗나가면 조준을 바로 가슴 높이로 내리세요.',
};

/** Head's distance past the edge `t` s after it appeared (last known one if the track is shorter). */
function gapAt(track: HoldSample['head'], t: number): number | null {
  let last: number | null = null;
  for (const [at, g] of track) { if (at > t) break; last = g; }
  return last;
}

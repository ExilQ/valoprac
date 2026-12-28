import { josa } from '../shared/korean.ts';
import { median } from '../shared/stats.ts';
import { drillsFor } from './drills.ts';
import { SKILLS } from './skills.ts';
import type { SkillId } from './types.ts';

/**
 * Why the player loses fights against bots. The host reports a few facts per
 * engagement (all optional); each loss is checked against simple, observable
 * causes, and the review names the causes that recur. It explains patterns
 * over many fights, never a single one, and only from what was measured.
 */
export interface DuelDetail {
  /** Seconds from first mutual sight to the player's first shot (null: never fired). */
  playerFirstShotAt?: number | null;
  /** Seconds from first mutual sight to the bot's first shot (null: never fired). */
  botFirstShotAt?: number | null;
  /** Where the player's first shot landed. */
  firstShot?: 'head' | 'body' | 'limb' | 'miss';
  playerShots?: number;
  playerHits?: number;
  playerHeadHits?: number;
  /** Player's horizontal speed (m/s) at each of their shots. */
  shotSpeeds?: readonly number[];
  /** Speed below which shots are accurate (the host's movement setting). */
  accurateSpeed?: number;
  /**
   * How many of `playerShots` were fired faster than accurate speed, when the host counts
   * moving shots instead of keeping each speed (contract FightV1). Read only with `playerShots`.
   */
  movingShots?: number;
}

/** Which bot the player fought: the site's own defender, or this package's bot brain. */
export type OpponentEngine = 'site-defender' | 'ai-brain';
export const OPPONENT_ENGINES: readonly OpponentEngine[] = ['site-defender', 'ai-brain'];

export type DuelOutcome = 'win' | 'loss' | 'draw';

export interface DuelRecord extends DuelDetail {
  outcome: DuelOutcome;
  /** Epoch ms. */
  at: number;
  /** Bot difficulty fought (0..1). */
  difficulty: number;
  /** Which bot it was; absent in records made before contract 1. */
  opponent?: OpponentEngine;
}

export type LossCause = 'late' | 'moving' | 'firstMiss' | 'noHeads';

interface CauseInfo { label: string; advice: string; skill: SkillId }

export const LOSS_CAUSES: Record<LossCause, CauseInfo> = {
  late: { label: '봇보다 늦은 첫 발', advice: '각을 보기 전에 조준점을 머리 높이·모서리에 미리 두면 첫 발까지 이동 거리가 줄어요.', skill: 'reaction' },
  moving: { label: '움직이면서 사격', advice: '쏘기 직전에 반대 방향 키로 멈추고(카운터 스트레이프) 쏘면 탄이 모여요.', skill: 'braking' },
  firstMiss: { label: '첫 발 빗나감', advice: '첫 발은 서두르기보다 정지 후 머리에 맞추는 쪽이 교전을 더 많이 이겨요.', skill: 'firstShot' },
  noHeads: { label: '여러 발 쏘고 머리 0발', advice: '연사로 버티기보다 머리 높이를 유지한 탭 사격을 연습해 보세요.', skill: 'headshot' },
};

const LATE_MARGIN = 0.05; // s
const MIN_LOSSES = 3;
const MIN_SHARE = 0.4;
const MIN_LIFT = 0.1;
const CAUSE_Z = 1.645;

/** Keeps only well-formed numbers from host-reported fight details. */
export function cleanDuelDetail(d: DuelDetail): DuelDetail {
  const out: DuelDetail = {};
  const time = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 60);
  if (time(d.playerFirstShotAt)) out.playerFirstShotAt = d.playerFirstShotAt!;
  if (time(d.botFirstShotAt)) out.botFirstShotAt = d.botFirstShotAt!;
  if (d.firstShot && ['head', 'body', 'limb', 'miss'].includes(d.firstShot)) out.firstShot = d.firstShot;
  for (const k of ['playerShots', 'playerHits', 'playerHeadHits'] as const) if (Number.isInteger(d[k]) && d[k]! >= 0) out[k] = d[k]!;
  if (Array.isArray(d.shotSpeeds)) out.shotSpeeds = d.shotSpeeds.filter((v) => Number.isFinite(v) && v >= 0).slice(0, 60);
  if (typeof d.accurateSpeed === 'number' && Number.isFinite(d.accurateSpeed) && d.accurateSpeed > 0) out.accurateSpeed = d.accurateSpeed;
  if (out.playerShots !== undefined && Number.isInteger(d.movingShots) && d.movingShots! >= 0 && d.movingShots! <= out.playerShots) out.movingShots = d.movingShots!;
  return out;
}

/** Causes this loss shows, from the facts the host gave. */
export function lossCauses(d: DuelRecord): LossCause[] {
  return d.outcome === 'loss' ? flagsOf(d) : [];
}

/** The same facts on any fight, wins included (to tell a cause from a habit). */
function flagsOf(d: DuelRecord): LossCause[] {
  const out: LossCause[] = [];
  const bot = d.botFirstShotAt, player = d.playerFirstShotAt;
  if (typeof bot === 'number' && (player === null || (typeof player === 'number' && player - bot >= LATE_MARGIN))) out.push('late');
  if (d.shotSpeeds?.length && typeof d.accurateSpeed === 'number') {
    const fast = d.shotSpeeds.filter((v) => v > d.accurateSpeed!).length;
    if (fast / d.shotSpeeds.length >= 0.5) out.push('moving');
  } else if (typeof d.movingShots === 'number' && d.playerShots) {
    if (d.movingShots / d.playerShots >= 0.5) out.push('moving');
  }
  if (d.firstShot === 'miss') out.push('firstMiss');
  if ((d.playerShots ?? 0) >= 4 && d.playerHeadHits === 0) out.push('noHeads');
  return out;
}

export interface DuelReview {
  /** Engagements considered (most recent first window). */
  duels: number;
  wins: number;
  losses: number;
  /** Losses with at least one measured fact. */
  explained: number;
  causes: { cause: LossCause; count: number; share: number; label: string; advice: string; skill: SkillId; drillId: string | null }[];
  /**
   * Common in losses but about as common in wins, so not what decides fights:
   * a habit worth knowing, not a loss cause. Only judged with enough detailed wins.
   */
  habits: { cause: LossCause; label: string; lossShare: number; winShare: number }[];
  /** Median (player − bot) first-shot time over fights where both fired, seconds. */
  firstShotGap: number | null;
}

const hasDetail = (d: DuelRecord) =>
  d.playerFirstShotAt !== undefined || d.botFirstShotAt !== undefined || d.firstShot !== undefined || d.playerShots !== undefined || d.shotSpeeds !== undefined;

/** Null until there are enough detailed losses to speak of a pattern. */
export function reviewDuels(records: readonly DuelRecord[], window = 30): DuelReview | null {
  const recent = [...records].sort((a, b) => a.at - b.at).slice(-window);
  const losses = recent.filter((d) => d.outcome === 'loss');
  const detailed = losses.filter(hasDetail);
  if (detailed.length < MIN_LOSSES) return null;
  const tally = (list: readonly DuelRecord[]) => {
    const m = new Map<LossCause, number>();
    for (const d of list) for (const c of flagsOf(d)) m.set(c, (m.get(c) ?? 0) + 1);
    return m;
  };
  const counts = tally(detailed);
  const wonWithDetail = recent.filter((d) => d.outcome === 'win' && hasDetail(d));
  const inWins = wonWithDetail.length >= MIN_LOSSES ? tally(wonWithDetail) : null;
  const habits: DuelReview['habits'] = [];
  const causes = [...counts]
    .map(([cause, count]) => ({ cause, count, share: count / detailed.length, ...LOSS_CAUSES[cause], drillId: drillsFor(LOSS_CAUSES[cause].skill, 'core')[0]?.id ?? null }))
    .filter((c) => c.share >= MIN_SHARE)
    .filter((c) => {
      if (!inWins) return true;
      // A cause must be clearly more common in losses than in wins (one-sided z ≥ 1.645, and ≥ 10%p).
      const winShare = (inWins.get(c.cause) ?? 0) / wonWithDetail.length;
      const nl = detailed.length, nw = wonWithDetail.length;
      const pooled = (c.count + (inWins.get(c.cause) ?? 0)) / (nl + nw);
      const se = Math.sqrt(pooled * (1 - pooled) * (1 / nl + 1 / nw));
      const lift = c.share - winShare;
      if (lift >= MIN_LIFT && lift >= CAUSE_Z * se) return true;
      habits.push({ cause: c.cause, label: c.label, lossShare: c.share, winShare });
      return false;
    })
    .sort((a, b) => b.share - a.share || a.cause.localeCompare(b.cause));
  const gaps = recent
    .filter((d) => typeof d.playerFirstShotAt === 'number' && typeof d.botFirstShotAt === 'number')
    .map((d) => (d.playerFirstShotAt as number) - (d.botFirstShotAt as number));
  return {
    duels: recent.length, wins: recent.filter((d) => d.outcome === 'win').length, losses: losses.length, explained: detailed.length,
    causes, habits, firstShotGap: gaps.length >= MIN_LOSSES ? median(gaps) : null,
  };
}

export function renderDuelReview(r: DuelReview | null): string {
  if (!r) return '교전 기록이 아직 부족해요. 봇과 몇 번 더 싸우면(진 교전 3회 이상) 왜 지는지 패턴을 짚어 드릴게요.';
  const draws = r.duels - r.wins - r.losses;
  const lines = [`최근 교전 ${r.duels}회: ${r.wins}승 ${r.losses}패${draws ? ` ${draws}무` : ''}.`];
  if (r.firstShotGap !== null) {
    const ms = Math.round(Math.abs(r.firstShotGap) * 1000);
    // Over all fights, wins included: it can differ from what the losses show below.
    lines.push(ms < 20 ? '전체 교전으로 보면 첫 발 타이밍은 봇과 거의 같아요.' : r.firstShotGap > 0 ? `전체 교전으로 보면 첫 발이 봇보다 보통 ${ms} ms 늦어요.` : `전체 교전으로 보면 첫 발은 봇보다 보통 ${ms} ms 빨라요.`);
  }
  if (!r.causes.length) lines.push('진 교전에서 반복되는 원인은 보이지 않아요. 지금은 운과 실력 차가 섞인 정도예요.');
  else {
    lines.push('', '진 교전에서 반복되는 원인');
    r.causes.forEach((c, i) => {
      lines.push(`${i + 1}. ${c.label} — 진 교전 ${r.explained}회 중 ${c.count}회 (${Math.round(c.share * 100)}%)`);
      lines.push(`   ${c.advice} 관련 기술: ${SKILLS[c.skill].label}`);
    });
  }
  for (const h of r.habits)
    lines.push('', `참고: ${josa(h.label, '은/는')} 진 교전의 ${Math.round(h.lossShare * 100)}%에서 나왔지만 이긴 교전에서도 ${Math.round(h.winShare * 100)}% 나와서, 승패를 가른 원인으로 보긴 어려워요.`);
  return lines.join('\n');
}

import { nearestTier, type BotStyleId, type BotTier } from '../bot/profiles.ts';
import { drillsFor, type Drill, type DrillGoal } from '../coach/drills.ts';
import { formatMetric } from '../coach/diagnose.ts';
import { nextRungTarget } from '../coach/milestones.ts';
import { SKILLS } from '../coach/skills.ts';
import type { Diagnosis, SkillId } from '../coach/types.ts';
import { josa } from '../shared/korean.ts';
import { clamp } from '../shared/math.ts';

export interface BotSetup {
  difficulty: number;
  tier: BotTier;
  style: BotStyleId;
}

export interface PlanBlock {
  kind: 'warmup' | 'focus' | 'transfer' | 'measure';
  drill: Drill;
  minutes: number;
  bot: BotSetup;
  /** Korean: why this block is in the plan. */
  reason: string;
  /** Personal value for the drill's "reach" goal: the player's next rung (see nextRungTarget). */
  target?: number;
}

export interface TrainingPlan {
  createdAt: number;
  focus: SkillId | null;
  blocks: PlanBlock[];
  totalMinutes: number;
}

const pick = (skill: SkillId, level: Drill['level']) => drillsFor(skill, level)[0]!;

/** Sets a reach goal's personal target from the estimate the plan starts from (the same baseline progress uses). */
function withTarget(block: PlanBlock, diagnosis: Diagnosis): PlanBlock {
  const reach = block.drill.goals.find((g) => g.kind === 'reach');
  if (!reach) return block;
  const e = diagnosis.estimates.find((x) => x.skill === reach.skill && x.confidence !== 'insufficient');
  return e ? { ...block, target: nextRungTarget(reach.skill, reach.value, e.estimate) } : block;
}

/** A warm-up only has to be done, not scored: its drill's targets apply in the focus block. */
export function blockGoals(kind: PlanBlock['kind'], drill: Drill): readonly DrillGoal[] {
  return kind === 'warmup' ? [{ kind: 'volume', skill: drill.skill, min: 1 }] : drill.goals;
}

export function blockSuccess(block: Pick<PlanBlock, 'kind' | 'drill' | 'target'>): string {
  if (block.kind === 'warmup') return '가볍게 한 세션 기록 (점수 목표 없음)';
  const reach = block.drill.goals.find((g) => g.kind === 'reach');
  if (reach && block.target !== undefined && block.target !== reach.value) {
    const def = SKILLS[reach.skill];
    return `${def.label} ${formatMetric(block.target, def.unit)} ${def.higherIsBetter ? '이상' : '이하'} (이번 목표 · 최종 목표 ${formatMetric(reach.value, def.unit)})`;
  }
  return block.drill.success;
}

function setup(drill: Drill, difficulty: number): BotSetup {
  const d = clamp(difficulty + drill.bot.difficultyOffset, 0, 1);
  return { difficulty: d, tier: nearestTier(d), style: drill.bot.style };
}

const total = (blocks: readonly PlanBlock[]) => blocks.reduce((a, b) => a + b.minutes, 0);
/** A block shorter than this is not worth setting up. */
const MIN_BLOCK = 3;
/** What to give up first when time is short. */
const KEEP: readonly PlanBlock['kind'][] = ['focus', 'transfer', 'warmup', 'measure'];

/** The blocks that fit the time, in their order, with lengths that add up to it. */
function fitMinutes(blocks: readonly PlanBlock[], wanted: number): PlanBlock[] {
  const minutes = Math.round(clamp(wanted, MIN_BLOCK, 120)), room = Math.max(1, Math.floor(minutes / MIN_BLOCK));
  const kept = blocks.map((b, i) => ({ b, i })).sort((x, y) => KEEP.indexOf(x.b.kind) - KEEP.indexOf(y.b.kind) || x.i - y.i).slice(0, room).sort((x, y) => x.i - y.i).map((x) => x.b);
  const spare = minutes - MIN_BLOCK * kept.length, weight = total(kept);
  let left = minutes;
  return kept.map((b, i) => {
    const share = i === kept.length - 1 ? left : MIN_BLOCK + Math.floor((spare * b.minutes) / weight);
    left -= share;
    return { ...b, minutes: share };
  });
}

/**
 * One session: warm up on a strength, work the top weakness at reduced bot
 * load, then transfer it into bot fights at the matchmaker's current level.
 * Unmeasured skills get a short measurement block instead of guesses.
 */
export function buildPlan(diagnosis: Diagnosis, difficulty: number, options: { focus?: SkillId | null; now?: number; /** Time the player has. */ minutes?: number } = {}): TrainingPlan {
  let blocks: PlanBlock[] = [];
  const sufficient = diagnosis.estimates.filter((e) => e.confidence !== 'insufficient');
  const requested = options.focus ?? null;

  const strongest = [...sufficient].sort((a, b) => a.gap - b.gap)[0];
  if (strongest) {
    const drill = pick(strongest.skill, 'core');
    blocks.push({ kind: 'warmup', drill, minutes: 3, bot: setup(drill, difficulty - 0.1), reason: `가장 안정적인 ${josa(SKILLS[strongest.skill].label, '으로/로')} 손을 풉니다.` });
  }

  let focus: SkillId | null = requested ?? diagnosis.findings[0]?.skill ?? null;
  let focusMeasured = focus !== null && sufficient.some((e) => e.skill === focus);
  if (focus === null && diagnosis.needsData.length) {
    focus = diagnosis.needsData[0]!;
    focusMeasured = false;
  }
  if (focus === null && sufficient.length) focus = [...sufficient].sort((a, b) => b.gap - a.gap)[0]!.skill;

  if (focus !== null) {
    const label = SKILLS[focus].label;
    if (!focusMeasured) {
      const drill = pick(focus, 'measure');
      blocks.push({ kind: 'measure', drill, minutes: drill.minutes, bot: setup(drill, difficulty), reason: `${josa(label, '은/는')} 아직 기록이 부족해 먼저 측정합니다.` });
    }
    const core = pick(focus, 'core');
    const finding = diagnosis.findings.find((f) => f.skill === focus);
    blocks.push({
      kind: 'focus', drill: core, minutes: core.minutes, bot: setup(core, difficulty),
      reason: finding ? `우선순위 1: ${finding.headline}` : requested ? `요청한 ${label} 집중 연습입니다.` : `${josa(label, '을/를')} 더 끌어올립니다.`,
    });
    const advanced = pick(focus, 'advanced');
    const transfer: PlanBlock = { kind: 'transfer', drill: advanced, minutes: advanced.minutes, bot: setup(advanced, difficulty), reason: `${josa(label, '을/를')} 실전형 상황(봇 교전·변형 표적)으로 옮깁니다.` };
    blocks.push(withTarget(transfer, diagnosis));
  }

  const extra = diagnosis.needsData.find((s) => s !== focus);
  if (extra) {
    const drill = pick(extra, 'measure');
    blocks.push({ kind: 'measure', drill, minutes: drill.minutes, bot: setup(drill, difficulty), reason: `${SKILLS[extra].label} 기록을 모아 다음 진단에 반영합니다.` });
  }

  if (options.minutes !== undefined) {
    // Time to spare goes to the second weakness first, then to longer blocks.
    const second = diagnosis.findings.find((f) => f.skill !== focus);
    if (second && options.minutes >= 1.5 * total(blocks)) {
      const drill = pick(second.skill, 'core');
      blocks.push({ kind: 'focus', drill, minutes: drill.minutes, bot: setup(drill, difficulty), reason: `우선순위 2: ${second.headline}` });
    }
    blocks = fitMinutes(blocks, options.minutes);
  }

  return { createdAt: options.now ?? Date.now(), focus, blocks, totalMinutes: total(blocks) };
}

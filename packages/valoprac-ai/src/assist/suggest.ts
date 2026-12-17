import { drillById, drillsFor } from '../coach/drills.ts';
import { SKILLS } from '../coach/skills.ts';
import type { FatigueSignal } from '../coach/fatigue.ts';
import type { CoachSession, Diagnosis } from '../coach/types.ts';
import type { PlanProgress } from '../integrated/progress.ts';
import type { Command, UiAction } from './catalog.ts';
import type { UsageLog } from './search.ts';

/** One "what next" shortcut for the home screen or results screen. */
export interface Suggestion {
  id: string;
  title: string;
  /** Korean: why this is suggested now. */
  reason: string;
  action: UiAction;
  score: number;
}

export interface SuggestInput {
  now: number;
  sessions: readonly CoachSession[];
  diagnosis: Diagnosis;
  progress: PlanProgress | null;
  usage?: UsageLog;
  /** The current sitting is going downhill (detectFatigue): suggest stopping, not more drills. */
  fatigue?: FatigueSignal | null;
  /** Resolves usage ids to commands (for "자주 쓰는" shortcuts). */
  command?: (id: string) => Command | undefined;
}

const DAY = 86_400_000;
const drillAction = (id: string): UiAction | null => {
  const d = drillById(id);
  return d ? { type: 'startDrill', drillId: d.id, mode: d.mode, settings: { ...d.settings } } : null;
};

/**
 * Ranked next steps from the player's state. Deterministic rules, each with a
 * fixed weight, so the order is explainable: continuing a plan beats starting
 * one, a comeback warm-up beats routine, and onboarding comes first for new players.
 */
export function suggestNext(input: SuggestInput, limit = 4): Suggestion[] {
  const { now, sessions, diagnosis, progress } = input;
  const out: Suggestion[] = [];
  const add = (s: Suggestion | null) => { if (s && !out.some((o) => o.id === s.id)) out.push(s); };

  if (!sessions.length) {
    add({ id: 'drill:hs-measure', title: '헤드샷 기준 측정 (2분)', reason: '첫 기록으로 지금 실력을 재요. 이후 추천은 이 기록을 바탕으로 해요.', action: drillAction('hs-measure')!, score: 0.95 });
    add({ id: 'help:sensitivity', title: '다른 게임 감도 옮겨 오기', reason: '쓰던 게임 감도를 변환하면 처음부터 손에 익어요.', action: { type: 'openHelp', articleId: 'sensitivity' }, score: 0.8 });
    add({ id: 'help:getting-started', title: '훈련 모드 둘러보기', reason: '어떤 모드가 있는지 1분 안에 볼 수 있어요.', action: { type: 'openHelp', articleId: 'getting-started' }, score: 0.6 });
    return out.slice(0, limit);
  }

  const last = sessions.reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
  const daysAway = (now - last.createdAt) / DAY;

  if (progress) {
    const next = progress.blocks.find((b) => b.status !== 'met');
    if (next) {
      const why = next.status === 'missed' ? (input.fatigue ? '기록은 충분하지만 목표에 못 미쳤어요. 쉬고 와서 다시 해 봐요.' : '기록은 충분하지만 목표에 못 미쳤어요. 한 번 더 해 봐요.')
        : next.status === 'in_progress' ? '하던 블록을 이어서 끝내요.' : `계획의 다음 차례예요 (${progress.completed}/${progress.blocks.length} 달성).`;
      const action = drillAction(next.drillId);
      if (action) add({ id: `drill:${next.drillId}`, title: `이어서: ${next.title}`, reason: why, action, score: 0.95 });
    } else add({ id: 'ai:plan', title: '새 훈련 계획 받기', reason: `계획한 ${progress.blocks.length}개 블록을 모두 달성했어요.`, action: { type: 'askAI', intent: 'plan' }, score: 0.9 });
  } else add({ id: 'ai:plan', title: '오늘의 훈련 계획', reason: `기록 ${sessions.length}개로 약점에 맞춘 계획을 세워요.`, action: { type: 'askAI', intent: 'plan' }, score: 0.75 });

  if (daysAway >= 3) {
    const strongest = diagnosis.estimates.filter((e) => e.confidence !== 'insufficient').sort((a, b) => a.gap - b.gap)[0];
    const drill = strongest ? drillsFor(strongest.skill, 'core')[0] : drillById('hs-core');
    const away = `${Math.floor(daysAway)}일 만이에요.`;
    const planned = drill && out.find((o) => o.id === `drill:${drill.id}`);
    // The plan already starts with that drill: say why it matters today instead of listing it twice.
    if (planned) planned.reason = `${away} ${planned.reason}`;
    else if (drill) add({ id: `warmup:${drill.id}`, title: `손 풀기: ${drill.title}`, reason: `${away} 익숙한 드릴로 감을 먼저 찾아요.`, action: drillAction(drill.id)!, score: 0.88 });
  }

  if (now - last.createdAt <= 15 * 60_000) {
    add({ id: 'page:review', title: '방금 세션 Review Lab으로 보내기', reason: '문제 태그를 붙이면 다음 진단에서 그 부분을 더 무겁게 봐요.', action: { type: 'openPage', page: 'reviewLab', url: 'https://valoprac.trade/review/' }, score: 0.7 });
    if (diagnosis.findings.length) add({ id: 'ai:performance', title: '방금 기록 반영한 진단 보기', reason: `지금 1순위: ${SKILLS[diagnosis.findings[0]!.skill].label}`, action: { type: 'askAI', intent: 'performance' }, score: 0.65 });
  }

  const missing = diagnosis.needsData[0];
  if (missing) {
    const drill = drillsFor(missing, 'measure')[0];
    if (drill) add({ id: `drill:${drill.id}`, title: drill.title, reason: `${SKILLS[missing].label} 기록이 부족해 아직 판단하지 못했어요.`, action: drillAction(drill.id)!, score: 0.6 });
  }

  if (input.usage && input.command)
    for (const { id, score } of input.usage.top(now, 3)) {
      const cmd = input.command(id);
      if (cmd && cmd.kind !== 'help') add({ id, title: cmd.title, reason: '자주 쓰는 기능이에요.', action: cmd.action, score: Math.min(0.55, 0.4 + 0.05 * score) });
    }

  if (input.fatigue) {
    // The results screen already offers a break; the shortcuts must not push the opposite.
    const f = input.fatigue;
    for (const o of out) if (o.action.type === 'startDrill' || o.action.type === 'startMode') o.score *= 0.6;
    add({ id: 'rest:history', title: '오늘은 여기까지: 기록 돌아보기', reason: `${f.minutes}분 동안 ${f.sessions}세션을 했는데 마지막 기록이 평소보다 내려갔어요. 더 하기보다 쉬었다가 이어서 하는 게 나아요.`, action: { type: 'openPage', page: 'history' }, score: 0.97 });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

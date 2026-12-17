import type { Readability } from '../bot/habits.ts';
import type { DirectorState } from '../bot/director.ts';
import { nearestTier, type BotTier } from '../bot/profiles.ts';
import { describeConfidence, formatMetric } from '../coach/diagnose.ts';
import { drillUsesBots } from '../coach/drills.ts';
import type { SearchHit } from '../coach/retrieval.ts';
import { SKILLS } from '../coach/skills.ts';
import type { Diagnosis } from '../coach/types.ts';
import { blockSuccess, type TrainingPlan } from './planner.ts';
import type { BlockStatus, PlanProgress } from './progress.ts';

/** Deterministic Korean renderings. They are the answer when no LLM is configured. */

export const TIER_KO: Record<BotTier, string> = { novice: '입문', intermediate: '중급', advanced: '상급', pro: '프로급', elite: '엘리트' };

export function renderDiagnosis(d: Diagnosis): string {
  if (!d.sessionsAnalyzed) return '아직 분석할 훈련 기록이 없어요. 아무 모드나 한 세션을 마치면 바로 진단해 드릴게요.';
  const lines = [`최근 기록 ${d.sessionsAnalyzed}개를 분석했어요.`];
  if (d.findings.length) {
    lines.push('', '우선 개선할 점');
    d.findings.slice(0, 3).forEach((f, i) => {
      lines.push(`${i + 1}. ${f.headline}`);
      for (const e of f.evidence) lines.push(`   · ${e.metric}: ${e.value} — ${e.detail}`);
    });
  } else lines.push('', '목표에서 크게 벗어난 기술은 없어요.');
  if (d.strengths.length) lines.push('', `강점: ${d.strengths.map((s) => SKILLS[s].label).join(', ')}`);
  if (d.needsData.length) lines.push('', `판단 보류(기록 부족): ${d.needsData.map((s) => SKILLS[s].label).join(', ')}`);
  lines.push('', '※ 목표치는 VALOPRAC 훈련장 내부 참고치이며, 실제 게임의 공식 기준이 아닙니다.');
  return lines.join('\n');
}

export function renderPlan(plan: TrainingPlan): string {
  if (!plan.blocks.length) return '계획을 세울 기록이 아직 없어요. 헤드샷 정밀도 모드로 한 세션을 먼저 해 보세요.';
  const lines = [`오늘의 훈련 (${plan.totalMinutes}분)`];
  plan.blocks.forEach((b, i) => {
    lines.push(`${i + 1}. [${b.minutes}분] ${b.drill.title} — ${b.reason}`);
    lines.push(`   방법: ${b.drill.instructions}`);
    const bot = drillUsesBots(b.drill) ? ` · 봇: ${TIER_KO[b.bot.tier]} (${Math.round(b.bot.difficulty * 100)}/100)` : '';
    lines.push(`   성공 기준: ${blockSuccess(b)}${bot}`);
  });
  return lines.join('\n');
}

const STATUS_KO: Record<BlockStatus, string> = { met: '달성', missed: '미달', in_progress: '진행 중', not_started: '시작 전' };

export function renderProgress(p: PlanProgress | null): string {
  if (!p) return '진행 중인 훈련 계획이 없어요. “오늘 뭐 연습할까”라고 물어보면 계획을 세우고 진행 상황을 따라갈게요.';
  const lines = [`훈련 진행 상황: ${p.blocks.length}개 중 ${p.completed}개 달성 (계획 시작 후 세션 ${p.sessions}개, 봇 교전 ${p.engagements}회)`];
  p.blocks.forEach((b, i) => {
    lines.push(`${i + 1}. [${STATUS_KO[b.status]}] ${b.title}`);
    for (const g of b.goals) lines.push(`   · ${g.text}`);
  });
  const next = p.blocks.find((b) => b.status !== 'met');
  if (!next) lines.push('', '계획한 목표를 모두 달성했어요. “오늘 뭐 연습할까”로 새 계획을 받아 보세요.');
  else if (next.status === 'missed') lines.push('', `다음: ${next.title} — 기록은 충분하지만 목표에 못 미쳤어요. 같은 드릴을 한 번 더 해 보세요.`);
  else lines.push('', `다음: ${next.title}`);
  lines.push('※ 훈련장에서 기록한 세션만 반영돼요. 한 세션의 결과는 흔들릴 수 있으니 추세는 진단에서 함께 보세요.');
  return lines.join('\n');
}

export function renderHelp(hits: readonly SearchHit[]): string {
  const top = hits[0];
  if (!top) return renderUnknown();
  const lines = [`[${top.article.title}]`, top.article.body];
  if (top.article.link) lines.push(`자세히: ${top.article.link}`);
  if (hits.length > 1 && hits[1]!.score > top.score * 0.6) lines.push('', `관련 주제: ${hits.slice(1).map((h) => h.article.title).join(' · ')}`);
  return lines.join('\n');
}

export function renderBotStatus(state: DirectorState, duelRating: number, readability?: Readability | null, timing?: readonly [number, number] | null): string {
  const tier = TIER_KO[nearestTier(state.difficulty)];
  const lines = [
    `현재 봇 난이도: ${Math.round(state.difficulty * 100)}/100 (${tier})`,
    `목표 승률: ${Math.round(state.targetWinRate * 100)}% · 최근 승률(가중): ${Math.round(state.smoothedWinRate * 100)}% · 교전 ${state.engagements}회`,
    `추정 교전 레이팅: ${Math.round(duelRating)}`,
  ];
  const note = renderReadability(readability);
  if (note) lines.push(note);
  const when = renderTiming(timing);
  if (when) lines.push(when);
  return lines.join('\n');
}

/**
 * Only said when the player has used more than one entry, so a single-corner
 * drill (where every sighting is the same spot by design) never triggers it.
 */
export function renderReadability(r: Readability | null | undefined): string | null {
  if (!r || r.entries < 2) return null;
  const pct = Math.round(r.share * 100);
  if (r.share >= READABLE_SHARE)
    return `봇이 자주 나오는 위치를 익혔어요: 최근 교전의 약 ${pct}%가 같은 지점이라 그쪽을 미리 겨누고 있어요. 나오는 각이나 타이밍을 섞으면 봇의 사전 조준이 빗나가요.`;
  // "Evenly mixed" only when the top spot is close to an even split; a lean in between is named as one.
  if (r.share <= 1 / r.entries + EVEN_SLACK)
    return `나오는 위치를 ${r.entries}곳으로 고르게 섞고 있어서 봇이 미리 조준하기 어려워요.`;
  return `나오는 위치가 한 곳으로 조금 치우쳐 있어요(약 ${pct}%). 아직 봇이 미리 겨눌 정도는 아니지만, 더 치우치면 그쪽을 노려요.`;
}

/** How far above an even split the top entry may be and still read as "evenly mixed". */
const EVEN_SLACK = 0.12;

export const READABLE_SHARE = 0.6;

/** Said when re-peeks come back after a steady wait (the bots then expect them). */
export function renderTiming(w: readonly [number, number] | null | undefined): string | null {
  if (!w) return null;
  return `다시 나오는 타이밍도 일정해요(보통 숨은 뒤 ${w[0].toFixed(1)}–${w[1].toFixed(1)}초). 봇이 그 무렵 더 경계하니 기다리는 시간을 섞어 보세요.`;
}

export function renderDifficultyChange(direction: 'harder' | 'easier', state: DirectorState): string {
  return `${direction === 'harder' ? '더 어렵게' : '더 쉽게'} 조정할게요. 목표 승률을 ${Math.round(state.targetWinRate * 100)}%로 바꿨고, 다음 교전부터 난이도가 서서히 따라갑니다(급격한 변화는 막아 둡니다).`;
}

export function renderUnknown(): string {
  return '그 질문은 제가 확실히 아는 범위 밖이에요. “내 약점 분석해줘”, “오늘 뭐 연습할까”, “봇 더 어렵게”, 또는 감도·발소리·제동·Review Lab 같은 VALOPRAC 사용법을 물어봐 주세요.';
}

export function renderGreeting(): string {
  return '안녕하세요! VALOPRAC AI 코치예요. 훈련 기록 분석, 오늘의 훈련 계획, 봇 난이도 조정, 사용법 질문을 도와드릴게요.';
}

export const formatSkillValue = (skill: keyof typeof SKILLS, value: number) => formatMetric(value, SKILLS[skill].unit);
export { describeConfidence };

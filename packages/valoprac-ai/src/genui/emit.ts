import type { LeverAnalysis } from '../analysis/levers.ts';
import { defaultCommands } from '../assist/catalog.ts';
import { formatMetric } from '../coach/diagnose.ts';
import type { DuelReview } from '../coach/duels.ts';
import type { SessionExplanation } from '../coach/explain.ts';
import { renderAchievement } from '../coach/milestones.ts';
import type { SkillOutlook } from '../coach/outlook.ts';
import { DRILLS, drillsFor } from '../coach/drills.ts';
import type { ShotAnalysis } from '../coach/shots.ts';
import { josa } from '../shared/korean.ts';
import type { Achievement } from '../coach/milestones.ts';
import { SKILLS } from '../coach/skills.ts';
import type { Diagnosis, Finding } from '../coach/types.ts';
import type { WeeklySummary } from '../coach/weekly.ts';
import type { ChatReply } from '../integrated/orchestrator.ts';
import { blockSuccess, type TrainingPlan } from '../integrated/planner.ts';
import type { PlanProgress } from '../integrated/progress.ts';
import type { GroundedFacts } from '../llm/facts.ts';
import type { Tone } from './catalog.ts';
import type { ElementNode } from './lang.ts';

/**
 * Deterministic coach answers as OpenUI Lang trees: the same analysis the
 * template text is written from, laid out as cards, bars and buttons. Needs
 * no model; an LLM designer, when configured, starts from these.
 */

type Props = Record<string, unknown>;
const el = (typeName: string, props: Props): ElementNode => {
  const clean: Props = {};
  for (const [k, v] of Object.entries(props)) if (v !== undefined) clean[k] = v;
  return { type: 'element', typeName, props: clean, partial: false };
};
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const pct = (share: number) => `${Math.round(share * 100)}%`;

export const REFERENCE_NOTE = '목표치는 VALOPRAC 훈련장 내부 참고치이며, 실제 게임의 공식 기준이 아닙니다.';

let commandIds: Set<string> | null = null;
const knownCommand = (id: string) => (commandIds ??= new Set(defaultCommands().map((c) => c.id))).has(id);

const text = (body: string, tone?: Tone) => el('Text', { body: cut(body, 600), tone });
const stat = (label: string, value: string, note?: string, tone?: Tone) => el('Stat', { label: cut(label, 40), value: cut(value, 24), note: note && cut(note, 80), tone });
const stats = (items: ElementNode[]) => el('Stats', { items: items.slice(0, 4) });
const buttons = (items: ElementNode[]) => el('Buttons', { items: items.slice(0, 4) });
const command = (label: string, id: string) => (knownCommand(id) ? el('CommandButton', { label, commandId: id }) : null);
const ask = (label: string, question: string) => el('AskButton', { label, question });
const report = (title: string, children: (ElementNode | null)[], tone?: Tone) =>
  el('Report', { title: cut(title, 80), children: children.filter((c): c is ElementNode => c !== null).slice(0, 12), tone });

/** Paragraphs of a template answer as Text blocks (the fallback layout). */
function paragraphs(body: string, max = 6): ElementNode[] {
  return body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).slice(0, max).map((p) => text(p));
}

export function diagnosisUI(d: Diagnosis): ElementNode {
  if (!d.sessionsAnalyzed) return report('약점 진단', [text('아직 분석할 훈련 기록이 없어요. 아무 모드나 한 세션을 마치면 바로 진단해 드릴게요.'), buttons([command('자유 훈련 시작', 'mode:free')!])]);
  const bars = d.estimates
    .filter((e) => e.confidence !== 'insufficient')
    .map((e) => el('SkillBar', { skill: e.skill, score: Math.round(e.score), value: formatMetric(e.estimate, SKILLS[e.skill].unit), confidence: e.confidence, trend: e.trend }));
  const findings = d.findings.slice(0, 3).map((f) =>
    el('Finding', {
      title: SKILLS[f.skill].label,
      headline: cut(f.headline, 600),
      evidence: f.evidence.slice(0, 4).map((e) => el('Evidence', { metric: cut(e.metric, 60), value: cut(e.value, 200), detail: e.detail ? cut(e.detail, 300) : undefined })),
    }));
  const side: string[] = [];
  if (d.strengths.length) side.push(`강점: ${d.strengths.map((s) => SKILLS[s].label).join(', ')}`);
  if (d.needsData.length) side.push(`판단 보류(기록 부족): ${d.needsData.map((s) => SKILLS[s].label).join(', ')}`);
  return report('약점 진단', [
    stats([stat('분석한 기록', `${d.sessionsAnalyzed}개`), stat('개선할 점', `${d.findings.length}개`, undefined, d.findings.length ? 'warn' : 'good')]),
    bars.length ? el('Section', { title: '기술별 수준', children: bars.slice(0, 6) }) : null,
    ...(findings.length ? findings : [text('목표에서 크게 벗어난 기술은 없어요.', 'good')]),
    side.length ? text(side.join('\n')) : null,
    buttons([command('훈련 계획 받기', 'ai:plan'), ask('왜 이렇게 판단했어?', '이 진단의 근거를 쉽게 설명해줘')].filter((b): b is ElementNode => b !== null)),
    el('Note', { text: REFERENCE_NOTE }),
  ]);
}

export function planUI(plan: TrainingPlan): ElementNode {
  if (!plan.blocks.length) return report('오늘의 훈련', [text('계획을 세울 기록이 아직 없어요. 헤드샷 정밀도 모드로 한 세션을 먼저 해 보세요.'), buttons([command('헤드샷 정밀도 시작', 'mode:precision')!])]);
  return report(`오늘의 훈련 · ${plan.totalMinutes}분`, [
    ...plan.blocks.slice(0, 6).map((b) => el('Drill', { drillId: b.drill.id, minutes: b.minutes, reason: cut(b.reason, 600), success: cut(blockSuccess(b), 200) })),
    buttons([command('진행 상황 보기', 'ai:progress')!]),
    el('Note', { text: REFERENCE_NOTE }),
  ]);
}

export function progressUI(p: PlanProgress | null): ElementNode {
  if (!p) return report('훈련 진행 상황', [text('진행 중인 훈련 계획이 없어요.'), buttons([command('훈련 계획 받기', 'ai:plan')!])]);
  const next = p.blocks.find((b) => b.status !== 'met');
  return report('훈련 진행 상황', [
    stats([stat('달성', `${p.completed}/${p.blocks.length}`, undefined, p.completed === p.blocks.length ? 'good' : 'neutral'), stat('세션', `${p.sessions}개`), stat('봇 교전', `${p.engagements}회`)]),
    ...p.blocks.slice(0, 6).map((b) => el('Step', { title: cut(b.title, 80), status: b.status, goals: b.goals.slice(0, 3).map((g) => cut(g.text, 200)) })),
    next ? buttons([command(`다음: ${cut(next.title, 30)}`, `drill:${next.drillId}`) ?? command('훈련 계획 받기', 'ai:plan')!])
      : buttons([command('새 계획 받기', 'ai:plan')!]),
  ], next ? undefined : 'good');
}

export function weeklyUI(w: WeeklySummary): ElementNode {
  const sessions = stat('세션', `${w.sessions}개`, `지난주 ${w.previous.sessions}개`, w.sessions >= w.previous.sessions ? 'good' : 'neutral');
  return report('이번 주 요약', [
    stats([sessions, stat('훈련 시간', `${w.minutes}분`, `지난주 ${w.previous.minutes}분`), stat('연속', `${w.streak}일`), stat('훈련한 날', `${w.activeDays}일`)]),
    ...w.changes.slice(0, 5).map((c) => el('Compare', { label: cut(c.label, 60), before: cut(c.before, 40), now: cut(c.now, 40), direction: c.direction })),
    ...w.achievements.slice(0, 2).map((a) => text(renderAchievement(a), 'good')),
    w.duels ? stats([stat('봇 교전', `${w.duels.wins}승 ${w.duels.losses}패`, w.duels.draws ? `무승부 ${w.duels.draws}` : undefined)]) : null,
    w.changes.length === 0 && w.sessions > 0 ? text('이번 주는 지난 기록과 뚜렷한 차이가 없어요.') : null,
  ]);
}

export function duelsUI(r: DuelReview | null): ElementNode {
  if (!r) return report('봇 교전 돌아보기', [text('패턴을 말하기엔 자세히 기록된 교전이 아직 적어요. 전술 맵에서 봇과 몇 번 더 붙어 보세요.'), buttons([command('전술 맵 열기', 'mode:tactical')!])]);
  const top = r.causes[0];
  return report('봇에게 진 이유', [
    stats([stat('교전', `${r.duels}회`), stat('승', `${r.wins}회`, undefined, 'good'), stat('패', `${r.losses}회`, undefined, 'warn')]),
    r.causes.length ? el('Bars', {
      title: `진 교전 ${r.explained}회의 원인`,
      items: r.causes.slice(0, 5).map((c) => el('Bar', { label: cut(c.label, 60), value: c.count, max: r.explained, display: `${c.count}회 (${pct(c.share)})`, tone: c === top ? 'warn' : 'neutral' })),
    }) : null,
    top ? text(top.advice) : null,
    top?.drillId ? el('Drill', { drillId: top.drillId, minutes: 5, reason: cut(`${top.label}: 진 교전에서 가장 자주 나온 원인이에요.`, 600) }) : null,
  ]);
}

export function sessionUI(e: SessionExplanation): ElementNode {
  const tone = (s: string): Tone => (s === 'best' || s === 'better' ? 'good' : s === 'worse' || s === 'worst' ? 'warn' : 'neutral');
  return report(cut(e.headline, 80), [
    ...(e.achievements ?? []).slice(0, 2).map((a) => text(renderAchievement(a), 'good')),
    stats(e.metrics.slice(0, 4).map((m) => stat(m.label, m.value, m.usual ? `평소 ${m.usual}` : undefined, tone(m.standing)))),
    ...e.metrics.slice(0, 3).map((m) => text(`${m.label}: ${m.meaning}${m.caution ? ` ${m.caution}` : ''}`)),
    buttons([command('약점 분석', 'ai:performance')!]),
  ]);
}

export function botUI(bot: NonNullable<GroundedFacts['bot']>, body?: string): ElementNode {
  return report('봇 상태', [
    stats([stat('난이도', bot.tier, `${Math.round(bot.difficulty * 100)}/100`), stat('목표 승률', pct(bot.targetWinRate)), stat('최근 승률', pct(bot.smoothedWinRate)), stat('교전', `${bot.engagements}회`)]),
    body ? text(body) : null,
    buttons([command('더 어렵게', 'ai:harder')!, command('더 쉽게', 'ai:easier')!]),
  ]);
}

/** One outlook as a bar: how far from the floor to the goal the player is, and when they may reach it. */
function outlookBar(o: SkillOutlook): ElementNode {
  const def = SKILLS[o.skill];
  const span = Math.abs(def.goal - def.floor) || 1;
  const reached = Math.max(0, Math.min(1, def.higherIsBetter ? (o.estimate - def.floor) / span : (def.floor - o.estimate) / span));
  const now = `${formatMetric(o.estimate, def.unit)} / 목표 ${formatMetric(def.goal, def.unit)}`;
  const eta = o.state === 'atGoal' ? `${now} · 도달` : o.toGoal ? `${now} · 약 ${o.toGoal.expected}세션` : o.state === 'plateau' ? `${now} · 정체` : now;
  return el('Bar', { label: def.label, value: Math.round(reached * 100), max: 100, display: cut(eta, 40), tone: o.state === 'atGoal' || o.state === 'improving' ? 'good' : o.state === 'plateau' || o.state === 'declining' ? 'warn' : 'neutral' });
}

/** Growth forecast: one bar per skill toward its goal, plateau advice as drills. */
export function outlookUI(outlooks: readonly SkillOutlook[]): ElementNode {
  const shown = outlooks.filter((o) => o.state !== 'unknown').slice(0, 6);
  if (!shown.length) return report('성장 흐름', [text('흐름을 말하기엔 기록이 아직 적어요.')]);
  return report('성장 흐름', [
    el('Bars', { title: '목표까지 온 정도', items: shown.map(outlookBar) }),
    ...shown.filter((o) => o.state === 'plateau' && o.switchTo).slice(0, 2).map((o) => el('Drill', { drillId: o.switchTo!.id, minutes: 5, reason: cut(o.headline, 600) })),
    ...shown.filter((o) => o.state !== 'plateau').slice(0, 2).map((o) => text(o.headline)),
    el('Note', { text: REFERENCE_NOTE }),
  ]);
}

export interface ResultsCardInput {
  explanation: SessionExplanation;
  /** Milestones this session reached (defaults to the explanation's own). */
  achievements?: readonly Achievement[];
  /** Growth outlook; plateaus, declines and improving skills are shown, two at most. */
  outlook?: readonly SkillOutlook[];
  /** The player's top weakness across sessions; becomes a drill card. */
  focus?: Finding | null;
  /** One tip, such as a break. */
  tip?: string | null;
  /** Shot-by-shot analysis of this session; its strongest cause of misses gets one line. */
  shots?: ShotAnalysis | null;
}

/** A shot pattern worth a line on the results card: it cost at least this many points. */
export const RESULTS_SHOT_COST = 3;

export const RESULTS_OUTLOOK_STATES: readonly SkillOutlook['state'][] = ['plateau', 'declining', 'improving'];
export const SMALL_SAMPLE_NOTE = '기록이 적은 지표는 한 세션 값이 크게 흔들릴 수 있어요.';

/** Short status for a results-card bar, first so the host can draw it as a chip: "정체 · 25.0% / 55.0%". */
function resultsBar(o: SkillOutlook): ElementNode {
  const def = SKILLS[o.skill];
  const span = Math.abs(def.goal - def.floor) || 1;
  const reached = Math.max(0, Math.min(1, def.higherIsBetter ? (o.estimate - def.floor) / span : (def.floor - o.estimate) / span));
  const status = o.state === 'plateau' ? '정체' : o.state === 'declining' ? '하락 중' : o.toGoal ? `목표까지 약 ${o.toGoal.expected}세션` : '오르는 중';
  return el('Bar', {
    label: def.label, value: Math.round(reached * 100), max: 100,
    display: cut(`${status} · ${formatMetric(o.estimate, def.unit)} / ${formatMetric(def.goal, def.unit)}`, 40),
    tone: o.state === 'improving' ? 'good' : 'warn',
  });
}

/**
 * The card on the results screen after one session, built to be read at a
 * glance: the verdict as the title, one row per metric against the player's
 * usual (the host draws the difference), one bar per skill toward its goal
 * with its status first, and a single next drill. No sentence repeats a
 * number another block already shows. Every button is a drill (the results
 * screen has no chat to ask).
 */
export function resultsCardUI(input: ResultsCardInput): ElementNode {
  const e = input.explanation;
  const direction = (s: string) => (s === 'best' || s === 'better' ? 'better' : s === 'worse' || s === 'worst' ? 'worse' : 'same');
  const metrics = e.metrics.slice(0, 4);
  const ups = metrics.filter((m) => direction(m.standing) === 'better').length;
  const downs = metrics.filter((m) => direction(m.standing) === 'worse').length;
  const achievements = input.achievements ?? e.achievements ?? [];
  const outlook = (input.outlook ?? []).filter((o) => RESULTS_OUTLOOK_STATES.includes(o.state)).slice(0, 2);
  const plateau = outlook.find((o) => o.state === 'plateau' && o.switchTo);
  const cause = input.shots?.patterns.find((p) => p.cost >= RESULTS_SHOT_COST) ?? null;
  const causeDrill = cause?.drillId ? DRILLS.find((d) => d.id === cause.drillId) : undefined;
  let next: ElementNode | null = null;
  if (plateau) next = el('Drill', { drillId: plateau.switchTo!.id, minutes: 5, reason: cut(`${josa(SKILLS[plateau.skill].label, '이/가')} ${plateau.sessions}세션째 제자리예요. 연습을 바꿔 보세요.`, 600) });
  else if (cause && causeDrill) next = el('Drill', { drillId: causeDrill.id, minutes: causeDrill.minutes, reason: cut(cause.advice, 600) });
  else if (input.focus) {
    const drill = drillsFor(input.focus.skill, 'core')[0];
    if (drill) next = el('Drill', { drillId: drill.id, minutes: drill.minutes, reason: cut(`가장 큰 약점: ${SKILLS[input.focus.skill].label}`, 600) });
  }
  return report(cut(e.headline, 80), [
    achievements.length ? text(`★ ${renderAchievement(achievements[0]!)}`, 'good') : null,
    el('Section', {
      title: '이번 세션',
      children: metrics.map((m) => el('Compare', { label: cut(m.label, 60), before: cut(m.usual ?? '첫 기록', 40), now: cut(m.value, 40), direction: m.usual ? direction(m.standing) : 'same' })),
    }),
    cause ? text(`빗나간 이유: ${cause.headline}`, 'warn') : null,
    outlook.length ? el('Bars', { title: '성장 흐름', items: outlook.map(resultsBar) }) : null,
    next,
    cause && !causeDrill ? text(cause.advice) : null,
    input.tip ? text(input.tip, 'warn') : null,
    e.metrics.some((m) => m.caution) ? el('Note', { text: SMALL_SAMPLE_NOTE }) : null,
  ], downs > ups ? 'warn' : ups > 0 ? 'good' : undefined);
}

/** Win-rate levers: today's rate against each single change, largest first. */
export function leversUI(a: LeverAnalysis): ElementNode {
  const levers = a.levers.slice(0, 5);
  return report('하나만 고친다면', [
    text(a.headline),
    levers.length ? el('Bars', {
      title: `지금 승률 ${pct(a.baseline)}에서 하나씩 바꾸면`,
      items: levers.map((l) => el('Bar', { label: cut(`${l.label} (${l.current} → ${l.target})`, 60), value: Math.round(l.improved * 100), max: 100, display: pct(l.improved), tone: l.clear ? 'good' : l.worse ? 'warn' : 'neutral' })),
    }) : null,
    a.top ? text(a.top.advice) : null,
    el('Note', { text: '같은 교전을 시뮬레이터로 다시 돌린 추정치예요. 실제 승률은 다를 수 있어요.' }),
  ]);
}

/**
 * The coach's chat reply as a layout. Intents without structured data fall
 * back to the reply text in paragraphs, so every reply has a UI.
 */
export function replyUI(reply: ChatReply, extra: { bot?: GroundedFacts['bot'] } = {}): ElementNode {
  switch (reply.intent) {
    case 'performance': if (reply.diagnosis) return diagnosisUI(reply.diagnosis); break;
    case 'plan': if (reply.plan) return planUI(reply.plan); break;
    case 'progress': return progressUI(reply.progress ?? null);
    case 'weekly': if (reply.weekly) return weeklyUI(reply.weekly); break;
    case 'duels': return duelsUI(reply.duels ?? null);
    case 'session': if (reply.session) return sessionUI(reply.session); break;
    case 'bot_status': case 'bot_harder': case 'bot_easier':
      if (extra.bot) return botUI(extra.bot, reply.intent === 'bot_status' ? undefined : reply.text);
      break;
    case 'help':
      if (reply.help?.length)
        return report('도움말', [...reply.help.slice(0, 3).map((h) => el('HelpLink', { articleId: h.article.id }))]);
      break;
    case 'command':
      return report(reply.command ? cut(reply.command.command.title, 80) : '실행', [text(reply.text)]);
    default: {
      const choices = (reply.choices ?? []).map((c) => command(cut(c.title, 40), c.id)).filter((b): b is ElementNode => b !== null);
      const body = reply.choices?.length ? reply.text.split('\n\n혹시')[0]! : reply.text;
      return report('VALOPRAC 코치', [...paragraphs(body), choices.length ? buttons(choices) : buttons([ask('내 약점 분석', '내 약점 분석해줘'), ask('오늘 뭐 연습할까', '오늘 뭐 연습할까?')])]);
    }
  }
  return report('VALOPRAC 코치', paragraphs(reply.text));
}

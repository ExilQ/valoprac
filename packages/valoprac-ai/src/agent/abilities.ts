import { EXAMPLES } from '../assist/examples.ts';
import type { SettingSpec } from '../assist/catalog.ts';
import { interpret, type Interpretation } from '../assist/interpret.ts';
import { namedSetting } from '../assist/named.ts';
import { HELP_ARTICLES } from '../coach/knowledge.ts';
import { digits, NUMBER, numbers, STATED } from '../assist/words.ts';
import { composePractice, readyToStart } from '../assist/practice.ts';
import { renderDuelReview } from '../coach/duels.ts';
import { renderSessionExplanation } from '../coach/explain.ts';
import { renderAchievement } from '../coach/milestones.ts';
import { SKILLS } from '../coach/skills.ts';
import type { SkillId } from '../coach/types.ts';
import { renderWeekly } from '../coach/weekly.ts';
import { botUI, commandUI, diagnosisUI, duelsUI, helpUI, planUI, progressUI, recordsUI, sessionUI, weeklyUI } from '../genui/emit.ts';
import { blockSuccess } from '../integrated/planner.ts';
import { renderBotStatus, renderDiagnosis, renderDifficultyChange, renderGreeting, renderHelp, renderPlan, renderProgress } from '../integrated/render.ts';
import type { SearchHit } from '../assist/understand.ts';
import { josa } from '../shared/korean.ts';
import { answerRecords, readRecords, refineRecords, type RecordQuery } from './records.ts';
import type { Ability, Context, StartAction } from './types.ts';

const ability = <A>(a: Ability<A>): Ability<A> => a;

/** Changing settings, opening screens, starting practice. */
const command = ability<Interpretation>({
  id: 'command',
  offer: ['설정 바꾸기, 화면 열기, 연습 시작 (여러 개를 한 번에 말해도 돼요)', '감도 0.4로 바꾸고 팬텀으로 헤드샷 2분 시작해줘'],
  read({ text, imperative }, { ai, now, current }) {
    const stated = !imperative && STATED.test(text);
    if (!imperative && !stated) { const p = composePractice(text); if (!p || !readyToStart(text, p)) return null; }
    const i = interpret(text, ai.commands, { now, ...(current ? { current } : {}) });
    if (!i || i.action.type === 'askAI' || (stated && (i.action.type !== 'setSetting' || i.confidence < 0.8))) return null;
    // Named word for word and asked for with a verb, a change or a screen is wanted more than an article about it.
    const { action } = i, exact = imperative && !i.needsConfirm && i.confidence >= 0.95 && (action.type === 'setSetting' || (action.type === 'openPage' && /열|이동|가자|들어가/.test(text)));
    return { fit: exact ? 1.4 : i.confidence, args: i };
  },
  run(i) {
    if (i.action.type === 'openHelp') {
      const { articleId } = i.action, article = HELP_ARTICLES.find((a) => a.id === articleId);
      if (article) return { text: renderHelp([{ article, score: 1 }]), actions: [i.action], data: { command: i }, card: () => helpUI([{ article, score: 1 }]) };
    }
    const { action } = i, text = [i.text, ...i.notes].join(' '), what = action.type === 'startDrill' || action.type === 'startMode' ? { title: i.command.title, action } : action;
    const out = { text, data: { command: i }, card: () => commandUI(i.command.title, text, i.needsConfirm) };
    if (i.needsConfirm) return { ...out, ask: [what, ...i.alternatives.map((c) => (c.action.type === 'startDrill' || c.action.type === 'startMode' ? { title: c.title, action: c.action } : c.action))] };
    return 'title' in what ? { ...out, start: what } : { ...out, actions: [what] };
  },
});

/** Everything around the name in "지금 감도 얼마야", "봇 실력 어디서 바꿔". */
const ASKING = /지금|현재|설정|얼마|몇|뭐|무엇|뭔|무슨|어디|어느|켜져|꺼져|있|야|이야|예요|이에요|인가요|인가|인지|이지|이죠|지|죠|나|내|제|좀|값|은|는|이|가|을|를|에|서|로|돼|되|어|해|바꿔|바꾸|요|알려|말해|줘|주세요|로|[?.!~\s\d]/g;
const settingValue = ability<{ spec: SettingSpec; where: boolean }>({
  id: 'setting_value',
  read({ text }, { ai, current }) {
    const where = /어디/.test(text);
    if (!where && !/얼마|몇|뭐|무엇|뭔|무슨|켜져|꺼져/.test(text)) return null;
    const said = namedSetting(text, ai.commands.specs());
    if (!said || said.rest.replace(ASKING, '') || (!where && current?.[said.spec.key] === undefined)) return null;
    return { fit: 1.4, args: { spec: said.spec, where } };
  },
  run({ spec, where }, { current }) {
    const value = current?.[spec.key];
    const shown = spec.kind === 'enum' ? spec.options.find((o) => o.value === value)?.label ?? '직접 고른 값' : `${value}${spec.kind === 'number' ? spec.unit ?? '' : ''}`;
    const now = value === undefined ? '' : spec.kind === 'boolean' ? `${josa(spec.label, '은/는')} 지금 ${value ? '켜져' : '꺼져'} 있어요.` : `${josa(spec.label, '은/는')} 지금 ${josa(shown, '이에요/예요')}.`;
    return where ? { text: [`설정에서 ${josa(spec.label, '을/를')} 열게요.`, now].filter(Boolean).join(' '), actions: [{ type: 'openSetting', key: spec.key }] } : { text: now };
  },
});

const records = ability<RecordQuery>({
  id: 'records',
  offer: ['내 기록에서 무엇이든 찾기: 기간·무기·모드·감도별 값, 최고 기록, 비교', '지난주보다 팬텀 헤드샷 늘었어?'],
  read(clause, { calendar }) {
    const r = readRecords(clause.text, calendar);
    return r && { fit: r.fit, args: r.query };
  },
  refine: (last, clause, { calendar }) => refineRecords(last, clause.text, calendar),
  run(query, { ai, calendar }) {
    const a = answerRecords(query, ai.records, calendar);
    return {
      text: a.text, data: { records: a }, card: () => recordsUI(a),
      facts: { findings: a.rows.slice(0, 5).map((r) => ({ label: r.label.slice(0, 60), headline: `${r.label}: ${r.display}`, evidence: [{ metric: a.title.slice(0, 60), value: r.display, detail: `${r.sessions}세션` }] })) },
    };
  },
  why: (query, { ai, calendar }) => answerRecords(query, ai.records, calendar).basis,
});

const performance = ability<null>({
  id: 'performance', examples: EXAMPLES.performance,
  offer: ['약점 진단과 그 근거', '내 약점 분석해줘'],
  run(_, { ai }) {
    const d = ai.diagnosis();
    return {
      text: renderDiagnosis(d), data: { diagnosis: d }, card: () => diagnosisUI(d),
      facts: { findings: d.findings.slice(0, 5).map((f) => ({ label: SKILLS[f.skill].label, headline: f.headline, evidence: f.evidence.slice(0, 4) })) },
    };
  },
  why(_, { ai }) {
    const top = ai.diagnosis().findings[0];
    if (!top) return null;
    const e = top.estimate;
    return [
      `${josa(SKILLS[top.skill].label, '을/를')} 첫 번째로 꼽은 이유예요.`,
      ...top.evidence.map((x) => `· ${x.metric}: ${x.value} — ${x.detail}`),
      `기록 ${e.sessions}세션으로 추정했고, 목표와의 격차가 큰 기술일수록, 근거가 확실할수록 앞에 놓아요.`,
    ].join('\n');
  },
});

/** "30분 정도 할 건데": the time they have. */
const minutesIn = (text: string) => { const t = numbers(digits(text)).filter((n) => n.unit === '분'); return t.length ? t.reduce((a, n) => a + n.value, 0) : undefined; };

const plan = ability<{ focus: SkillId | null; minutes?: number }>({
  id: 'plan', examples: EXAMPLES.plan,
  offer: ['내 약점에 맞춘 오늘의 훈련 계획', '30분 있는데 뭐 연습할까'],
  args: ({ text, meaning }) => ({ focus: meaning.skill, minutes: minutesIn(text) }),
  refine(last, { text }) {
    const minutes = minutesIn(text);
    return minutes !== undefined && !digits(text).replace(NUMBER, '').replace(/정도|동안|으로|로|만|짜리|밖에|없어|있어|이면|면|돼|줄여|늘려|바꿔|다시|짜|해|줘|주세요|요|은|는|그럼|[.!?~\s]/g, '') ? { ...last, minutes } : null;
  },
  run({ focus, minutes }, { ai }) {
    const p = ai.startPlan(focus, minutes);
    return {
      text: p.blocks.length ? `${renderPlan(p)}\n\n“시작”이라고 하면 1번부터 열어 드릴게요.` : renderPlan(p), data: { plan: p }, card: () => planUI(p),
      offers: p.blocks.map((b) => ({ title: b.drill.title, action: { type: 'startDrill', drillId: b.drill.id, mode: b.drill.mode, settings: { ...b.drill.settings } } satisfies StartAction })),
      facts: { plan: p.blocks.map((b) => ({ title: b.drill.title, minutes: b.minutes, reason: b.reason, instructions: b.drill.instructions, success: blockSuccess(b) })) },
    };
  },
  why(_, { ai }) {
    const top = ai.diagnosis().findings[0], p = ai.plan();
    if (!p.blocks.length) return null;
    return [top ? `기록에서 가장 먼저 손볼 곳이 ${SKILLS[top.skill].label}라서예요. ${top.headline}` : '크게 벗어난 기술이 없어서 고르게 섞었어요.', ...p.blocks.map((b, i) => `${i + 1}. ${b.drill.title}: ${b.reason}`)].join('\n');
  },
});

const progress = ability<null>({
  id: 'progress', examples: EXAMPLES.progress,
  offer: ['계획이 얼마나 진행됐는지', '진행 상황 알려줘'],
  run(_, { ai }) {
    const p = ai.progress(), next = p?.blocks.find((b) => b.status !== 'met'), action = next && ai.commands.get(`drill:${next.drillId}`)?.action;
    return {
      text: renderProgress(p), ...(p ? { data: { progress: p } } : {}), card: () => progressUI(p),
      ...(next && action?.type === 'startDrill' ? { offers: [{ title: next.title, action }] } : {}),
      facts: p ? { progress: p.blocks.slice(0, 6).map((b) => ({ title: b.title, status: b.status, goals: b.goals.slice(0, 3).map((g) => g.text) })) } : {},
    };
  },
});

const session = ability<null>({
  id: 'session', examples: EXAMPLES.session,
  offer: ['방금 한 판을 평소와 비교해 설명', '방금 판 어땠어?'],
  run(_, { ai }) {
    const e = ai.explainSession();
    if (!e) return { text: '아직 기록된 세션이 없어요. 아무 모드나 한 세션을 마치면 결과를 풀어서 설명해 드릴게요.' };
    const reached = (e.achievements ?? []).map((a) => ({ label: '단계 달성', headline: renderAchievement(a), evidence: [] }));
    return {
      text: renderSessionExplanation(e), data: { session: e }, card: () => sessionUI(e),
      facts: { findings: [...reached, ...e.metrics.map((m) => ({
        label: m.label, headline: m.usual ? `${m.value} (평소 ${m.usual})` : m.value,
        evidence: [{ metric: m.label, value: m.value, detail: `${m.meaning} ${m.reference}${m.caution ? ` ${m.caution}` : ''}`.slice(0, 300) }],
      }))].slice(0, 5) },
    };
  },
});

const weekly = ability<null>({
  id: 'weekly', examples: EXAMPLES.weekly,
  offer: ['한 주 요약', '이번 주 어땠어?'],
  run(_, { ai }) {
    const w = ai.weekly();
    return {
      text: renderWeekly(w), data: { weekly: w }, card: () => weeklyUI(w),
      facts: { findings: w.changes.slice(0, 5).map((c) => ({
        label: c.label, headline: `${c.before} → ${c.now} (${c.direction === 'better' ? '좋아짐' : '주춤'})`,
        evidence: [{ metric: '이번 주', value: `${w.sessions}세션, ${w.minutes}분`, detail: '본인의 이전 4주 중앙값과 비교' }],
      })) },
    };
  },
});

const duels = ability<null>({
  id: 'duels', examples: EXAMPLES.duels,
  offer: ['봇에게 진 이유 찾기', '왜 자꾸 져?'],
  run(_, { ai }) {
    const r = ai.duelReview();
    return {
      text: renderDuelReview(r), ...(r ? { data: { duels: r } } : {}), card: () => duelsUI(r),
      facts: r ? { findings: r.causes.slice(0, 5).map((c) => ({ label: c.label, headline: `진 교전 ${r.explained}회 중 ${c.count}회`, evidence: [{ metric: '관련 기술', value: SKILLS[c.skill].label, detail: c.advice }] })) } : {},
    };
  },
});

const botShift = (id: 'bot_harder' | 'bot_easier') => ability<null>({
  id, examples: EXAMPLES[id],
  ...(id === 'bot_harder' ? { offer: ['봇 난이도 조절과 확인', '봇 더 어렵게 해줘'] as const } : {}),
  run(_, { ai }) {
    const before = ai.match.targetWinRate, way = id === 'bot_harder' ? 'harder' : 'easier';
    ai.match.shiftTarget(way);
    const text = renderDifficultyChange(way, ai.match), bot = ai.botFacts();
    return { text, facts: { bot }, card: () => botUI(bot, text), undo: () => { ai.match.targetWinRate = before; return `봇 목표 승률을 ${Math.round(before * 100)}%로 되돌렸어요.`; } };
  },
});

const botStatus = ability<null>({
  id: 'bot_status', examples: EXAMPLES.bot_status,
  run(_, { ai }) {
    const bot = ai.botFacts();
    return { text: renderBotStatus(ai.match, ai.habits.readability(), ai.habits.delayWindow()), facts: { bot }, card: () => botUI(bot) };
  },
});

/** Read from the help articles' own questions (see Understanding). */
const help = ability<SearchHit[]>({
  id: 'help',
  offer: ['사용법과 문제 해결', '마우스가 안 잠겨요'],
  args: ({ meaning }) => meaning.hits,
  run: (hits) => ({
    text: renderHelp(hits), data: { help: hits }, card: () => helpUI(hits),
    facts: { help: hits.slice(0, 3).map((h) => ({ title: h.article.title, body: h.article.body, ...(h.article.link ? { link: h.article.link } : {}) })) },
  }),
});

const greeting = ability<null>({ id: 'greeting', examples: EXAMPLES.greeting, run: () => ({ text: renderGreeting() }) });
const thanks = ability<null>({ id: 'thanks', examples: EXAMPLES.thanks, run: () => ({ text: '도움이 됐다니 다행이에요. 더 필요한 게 있으면 말해 주세요.' }) });

const abilitiesList = ability<null>({
  id: 'abilities', examples: EXAMPLES.abilities,
  run: (_, { ai }: Context) => ({
    text: ['이런 걸 할 수 있어요.', ...ai.agent.abilities.filter((a) => a.offer).map((a) => `· ${a.offer![0]}\n   예: “${a.offer![1]}”`), '', '이어서 말해도 알아들어요: “되돌려줘”, “조금 더”, “이번 주는?”, “그걸로 시작”, “다음”.'].join('\n'),
  }),
});

export const BUILT_IN: readonly Ability[] = [command, settingValue, records, performance, plan, progress, session, weekly, duels, botShift('bot_harder'), botShift('bot_easier'), botStatus, help, abilitiesList, greeting, thanks];

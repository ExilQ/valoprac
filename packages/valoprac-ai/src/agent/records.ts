import { Calendar, digits, rangesIn, weaponLabel, weaponsIn, type Range } from '../assist/words.ts';
import { formatMetric } from '../coach/diagnose.ts';
import { SKILLS } from '../coach/skills.ts';
import type { CoachSession, SkillId } from '../coach/types.ts';
import { josa } from '../shared/korean.ts';

/**
 * Any question about the player's own records is one query: a metric, over
 * some sessions (days, gun, mode), as a value, the best one, or side by side.
 * One engine answers them all, so "지난주 팬텀 헤드샷" needs no code of its own.
 */
export interface RecordQuery {
  metric: MetricId;
  ranges: Range[];
  weapons: string[];
  mode?: string;
  group?: Group;
  pick?: 'best' | 'worst';
}
type Group = 'weapon' | 'mode' | 'sensitivity' | 'day' | 'week' | 'session';
type Quantity = 'minutes' | 'sessions' | 'shots' | 'kills' | 'days';
export type MetricId = SkillId | 'hit' | Quantity;

interface Measure { value: number; /** Evidence behind it: shots, samples. */ n: number; se: number }
interface Metric { label: string; higherIsBetter: boolean; quantity: boolean; measure(s: readonly CoachSession[], c: Calendar): Measure | null; show(v: number): string; evidence?: string }

const total = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);

/** A ratio over sessions; its error counts how much whole sessions differ, not only shots. */
function pooled(points: readonly { x: number; n: number }[], scale: number, binomial: boolean): Measure | null {
  const n = total(points.map((p) => p.n)), k = points.length;
  if (!n) return null;
  const p = total(points.map((q) => q.x)) / n;
  const between = k > 1 ? (k / (k - 1)) * total(points.map((q) => (q.x - p * q.n) ** 2)) / n ** 2 : Infinity;
  return { value: p * scale, n, se: Math.sqrt(Math.max(between, binomial ? (p * (1 - p)) / n : 0)) * scale };
}

const skill = (id: SkillId): Metric => ({
  label: { headshot: '헤드샷 비율', firstShot: '첫 발 헤드샷 비율', braking: '이른 사격 비율', spray: '탄착 평균 반경', tracking: '머리 추적 비율', reaction: '방향 전환 반응 시간' }[id],
  higherIsBetter: SKILLS[id].higherIsBetter, quantity: false, show: (v) => formatMetric(v, SKILLS[id].unit),
  evidence: { headshot: '발', firstShot: '번', braking: '번', spray: '', tracking: '', reaction: '' }[id],
  measure: (sessions) => {
    const seen = sessions.map((s) => SKILLS[id].observe(s)).filter((o) => o !== null);
    const rate = seen.some((o) => o.kind === 'rate');
    return pooled(seen.map((o) => (o.kind === 'rate' ? { x: o.successes, n: o.trials } : { x: o.value * o.weight, n: o.weight })), rate ? 100 : 1, rate);
  },
});
const quantity = (label: string, unit: string, sum: (s: readonly CoachSession[], c: Calendar) => number): Metric => ({
  label, higherIsBetter: true, quantity: true, show: (v) => `${Math.round(v).toLocaleString('en-US')}${unit}`,
  measure: (s, c) => ({ value: sum(s, c), n: s.length, se: 0 }),
});
export const METRICS: Record<MetricId, Metric> = {
  headshot: skill('headshot'), firstShot: skill('firstShot'), braking: skill('braking'), spray: skill('spray'), tracking: skill('tracking'), reaction: skill('reaction'),
  hit: {
    label: '명중률', higherIsBetter: true, quantity: false, show: (v) => `${v.toFixed(1)}%`, evidence: '발',
    measure: (s) => pooled(s.filter((x) => (x.summary.shots ?? 0) > 0 && x.summary.hitAccuracy !== undefined).map((x) => ({ x: (x.summary.hitAccuracy! / 100) * x.summary.shots!, n: x.summary.shots! })), 100, true),
  },
  minutes: quantity('연습 시간', '분', (s) => total(s.map((x) => x.durationSec)) / 60),
  sessions: quantity('연습 횟수', '세션', (s) => s.length),
  shots: quantity('쏜 탄 수', '발', (s) => total(s.map((x) => x.summary.shots ?? 0))),
  kills: quantity('처치 수', '명', (s) => total(s.map((x) => x.summary.eliminations ?? 0))),
  days: quantity('연습한 날', '일', (s, c) => new Set(s.map((x) => c.day(x.createdAt))).size),
};

const QUANTITIES: readonly [RegExp, Quantity][] = [
  [/며칠|몇\s*일/, 'days'], [/몇\s*(판|세션|번|회|게임)|횟수/, 'sessions'], [/몇\s*발|발\s*수|총알|몇\s*탄/, 'shots'], [/몇\s*(명|킬|마리)|킬\s*수|처치/, 'kills'],
  [/몇\s*(분|시간)|얼마나\s*(오래|연습|했|플레이|훈련)|(연습|훈련|플레이)\s*시간|연습량|제일\s*(많이|오래)|가장\s*(많이|오래)/, 'minutes'],
];
const SKILL_WORDS: readonly [RegExp, SkillId | 'hit'][] = [
  [/첫\s*발|첫\s*탄/, 'firstShot'], [/헤드\s*샷?(률|율)?|머리/, 'headshot'], [/명중(률|율)?|정확도|적중(률|율)?/, 'hit'], [/제동|이른\s*사격|카운터|스트레이핑/, 'braking'],
  [/스프레이|반동|탄착/, 'spray'], [/추적|트래킹/, 'tracking'], [/반응\s*(속도|시간)?/, 'reaction'],
];
/** With a quantity, the skill names the mode it was practised in: "스프레이 몇 분 했어". */
const MODE_OF: Partial<Record<SkillId | 'hit', string>> = { headshot: 'precision', firstShot: 'precision', braking: 'braking', spray: 'spray', tracking: 'tracking', reaction: 'tracking' };
export const MODE_KO: Record<string, string> = { precision: '헤드샷 정밀도', braking: '제동', spray: '스프레이', tracking: '추적', free: '자유 훈련장' };
const GROUPS: readonly [RegExp, Group][] = [
  [/(무기|총)\s*별|(어떤|무슨|어느)\s*(무기|총)|총\s*중/, 'weapon'], [/모드\s*별|(어떤|무슨|어느)\s*모드/, 'mode'], [/감도\s*별|(어떤|무슨|어느|몇)\s*감도|감도\s*(몇|얼마)(에서|일\s*때|가)/, 'sensitivity'],
  [/날짜\s*별|일\s*별|(언제|무슨\s*날|며칠|날)\s*(제일|가장|이야|이지|이었|야|에)|나온\s*날|한\s*날/, 'day'], [/주\s*별|주\s*마다/, 'week'], [/세션\s*별|판\s*별/, 'session'],
];
const BEST = /최고|베스트|제일|가장|신기록/, WORST = /최저|최악|(제일|가장)\s*(못|낮|안)|워스트/;
const CHANGE = /보다|늘었|올랐|올라갔|좋아졌|나아졌|떨어졌|내려갔|줄었|변화|차이/;
const GOOD = /잘\s*(맞|나|쏘|돼|되)|성적|나아|나은|나았|좋아|좋은|점수|기록/;
const ASKED = /몇|얼마|평균|비율|확률|(률|율)(?=\s|$|이|은|는|\?)|퍼센트|%|수치|숫자|기록|값/;
/** Asking for advice, a plan or the bots, even with a number in it. */
const NOT_RECORDS = /계획|루틴|추천|커리큘럼|목표|진도|진행|봇|난이도|어떻게(?!\s*(돼|되|나와|나왔))|방법|왜|뭐\s*(하|연습)|연습할|시작|설정|바꿔|바꾸|하자|할래|해석|설명|피드백/;

interface Slots { metric?: MetricId; ranges: Range[]; weapons: string[]; mode?: string; group?: Group; pick?: 'best' | 'worst'; change: boolean; rest: string }

function slots(said: string, calendar: Calendar): Slots {
  // "A 말고 B" wants B.
  const { ranges, rest } = rangesIn(said.replace(/^.*말고\s*/, ''), calendar);
  const text = digits(rest), out: Slots = { ranges, weapons: weaponsIn(text), change: CHANGE.test(text), rest: '' };
  const group = GROUPS.find(([r]) => r.test(text))?.[1];
  const count = QUANTITIES.find(([r]) => r.test(group === 'day' ? text.replace(/며칠/, '') : text))?.[1], named = SKILL_WORDS.find(([r]) => r.test(text))?.[1];
  if (count) { out.metric = count; const m = named && MODE_OF[named]; if (m) out.mode = m; } else if (named) out.metric = named;
  if (group) out.group = group;
  if (WORST.test(text)) out.pick = 'worst'; else if (BEST.test(text)) out.pick = 'best';
  let left = text;
  for (const list of [QUANTITIES, SKILL_WORDS, GROUPS]) for (const [r] of list) left = left.replace(r, ' ');
  for (const w of out.weapons) left = left.replace(new RegExp(weaponLabel(w)), ' ');
  out.rest = left.replace(BEST, ' ').replace(WORST, ' ').replace(/평균|비율|기록|알려\s*줘?|보여\s*줘?|비교|보면|봐\s*줘?|그럼|그러면|그리고|말고|만|은|는|도|이랑|랑|로|으로|요|때|엔|에|의|줘|만큼|어때|어땠어|이야|야|하면|했어|[?.!,\s]/g, '');
  return out;
}

/** The period before, or (for a past one) the current one: what "늘었어?" compares with. */
function counterpart(r: Range, c: Calendar): Range | null {
  if (r.last || !Number.isFinite(r.from)) return null;
  const current = r.to > c.now;
  if (r.unit === 'day') return current ? c.back(1, '어제') : c.back(0, '오늘');
  if (r.unit === 'week') return current ? c.week(1, '지난주') : c.week(0, '이번 주');
  if (r.unit === 'month') return current ? c.month(1, '지난달') : c.month(0, '이번 달');
  return { label: '그 전 같은 기간', from: 2 * r.from - r.to, to: r.from, unit: 'other' };
}

function build(s: Slots, calendar: Calendar, metric: MetricId): RecordQuery {
  const q: RecordQuery = { metric, ranges: s.ranges, weapons: s.weapons };
  if (s.change && s.ranges.length === 1) { const other = counterpart(s.ranges[0]!, calendar); if (other) q.ranges = [s.ranges[0]!, other]; }
  if (q.ranges.length > 1) q.ranges = [...q.ranges].sort((a, b) => a.from - b.from);
  if (s.mode) q.mode = s.mode;
  if (s.group) q.group = s.group;
  if (s.pick && !(s.group && s.group !== 'day' && s.group !== 'week')) q.pick = s.pick;
  // "연습 제일 많이 한 날": a sum has no best session, only a best day.
  if (q.pick && METRICS[metric].quantity && !q.group) q.group = 'day';
  return q;
}

/** Reads a question about records, with how sure it is (0..1); null when it is not one. */
export function readRecords(text: string, calendar: Calendar): { query: RecordQuery; fit: number } | null {
  if (NOT_RECORDS.test(text)) return null;
  const s = slots(text, calendar), narrowed = s.ranges.length > 0 || s.weapons.length > 0 || s.group !== undefined || s.pick !== undefined;
  const counting = s.metric !== undefined && METRICS[s.metric].quantity;
  if (counting) return { query: build(s, calendar, s.metric!), fit: 0.95 };
  if (s.metric) return narrowed || ASKED.test(text) ? { query: build(s, calendar, s.metric), fit: narrowed ? 0.95 : 0.85 } : null;
  if (s.weapons.length > 1 || (s.group && GOOD.test(text)) || (s.weapons.length && GOOD.test(text)) || (s.group && /별/.test(text))) return { query: build(s, calendar, 'headshot'), fit: 0.95 };
  if (s.change && s.ranges.length && ASKED.test(text)) return { query: build(s, calendar, 'headshot'), fit: 0.85 };
  const plain = s.ranges.length === 1 && !s.ranges[0]!.last && s.ranges[0]!.unit !== 'week';
  return plain && /기록|성적|통계/.test(text) ? { query: build(s, calendar, 'headshot'), fit: 0.75 } : null;
}

/** "이번 주는?", "팬텀만", "몇 판?": the last question with one thing changed. Null when more than that was said. */
export function refineRecords(last: RecordQuery, text: string, calendar: Calendar): RecordQuery | null {
  const s = slots(text, calendar);
  if (s.rest.length > 1 || !(s.metric || s.ranges.length || s.weapons.length || s.group || s.pick)) return null;
  const q = build({ ...s, ranges: s.ranges.length ? s.ranges : last.ranges, weapons: s.weapons.length ? s.weapons : last.weapons }, calendar, s.metric ?? last.metric);
  const mode = s.mode ?? last.mode, asksValue = s.ranges.length || s.weapons.length;
  if (mode) q.mode = mode;
  if (!s.group && last.group && !s.weapons.length) q.group = last.group;
  if (!q.pick && last.pick && asksValue) q.pick = last.pick;
  return q;
}

export interface RecordRow { label: string; value: number; display: string; sessions: number; n: number; se: number }
export interface RecordAnswer { query: RecordQuery; title: string; rows: RecordRow[]; text: string; /** How it was worked out, for "왜?". */ basis: string }

const inRange = (s: CoachSession, r: Range) => s.createdAt >= r.from && s.createdAt < r.to;
function within(sessions: readonly CoachSession[], r: Range | undefined): CoachSession[] {
  if (!r) return [...sessions];
  return r.last ? sessions.slice(-r.last) : sessions.filter((s) => inRange(s, r));
}
const when = (r: Range, c: Calendar) => {
  if (r.last || !Number.isFinite(r.from) || /\d|\(/.test(r.label)) return r.label;
  const first = c.say(r.from), last = c.say(Math.min(r.to - 1, c.now));
  return `${r.label}(${first === last ? first : `${first}~${last}`})`;
};
/** Fewer shots than this say little on their own. */
const THIN = 30;

/** Answers a query from the sessions kept. */
export function answerRecords(query: RecordQuery, all: readonly CoachSession[], c: Calendar): RecordAnswer {
  const metric = METRICS[query.metric], about = [query.mode ? `${MODE_KO[query.mode] ?? query.mode} 모드` : '', query.weapons.length === 1 ? weaponLabel(query.weapons[0]!) : ''].filter(Boolean).join(' ');
  const named = [about, metric.label].filter(Boolean).join(' ');
  const kept = all.filter((s) => (!query.mode || s.mode === query.mode) && (!query.weapons.length || query.weapons.includes(s.weapon)));
  const row = (label: string, list: readonly CoachSession[]): RecordRow | null => {
    const m = list.length ? metric.measure(list, c) : null;
    return m && { label, value: m.value, display: metric.show(m.value), sessions: list.length, n: m.n, se: m.se };
  };
  const done = (rows: RecordRow[], text: string): RecordAnswer => ({ query, title: `${query.ranges.length === 1 ? `${query.ranges[0]!.label} ` : ''}${named}`, rows, text, basis: basis(rows) });
  const basis = (rows: readonly RecordRow[]) => {
    const list = query.ranges.length ? query.ranges.flatMap((r) => within(kept, r)) : kept;
    const recent = list.slice(-5).reverse().map((s) => ({ s, m: metric.measure([s], c) })).filter((x) => x.m);
    if (!rows.length || !recent.length) return '아직 셀 기록이 없어서 그렇게 말했어요.';
    const how = metric.quantity ? '해당하는 세션을 모두 더했어요.' : '세션마다의 비율을 평균 내지 않고, 모든 발(또는 표본)을 합쳐서 계산했어요. 많이 쏜 세션일수록 크게 반영돼요.';
    return [`${josa(metric.label, '은/는')} 저장된 세션 ${list.length}개로 계산했어요. ${how}`, '가장 최근 기록', ...recent.map(({ s, m }) => ` · ${c.say(s.createdAt)} ${MODE_KO[s.mode] ?? s.mode}, ${weaponLabel(s.weapon)}: ${metric.show(m!.value)}`)].join('\n');
  };

  if (!all.length) return done([], '아직 저장된 훈련 기록이 없어요. 한 세션을 마치면 바로 답할 수 있어요.');
  if (!kept.length) {
    const played = query.weapons.length ? [...new Set(all.map((s) => weaponLabel(s.weapon)))] : [...new Set(all.map((s) => MODE_KO[s.mode] ?? s.mode))];
    return done([], `${query.weapons.length ? `${josa(query.weapons.map(weaponLabel).join(', '), '으로/로')} 한` : `${MODE_KO[query.mode!] ?? query.mode} 모드`} 기록은 없어요. 지금 기록이 있는 건 ${josa(played.join(', '), '이에요/예요')}.`);
  }

  // Side by side: named times, named guns, or every value of a group.
  const pool = query.ranges.length > 1 ? kept : within(kept, query.ranges[0]);
  const scope = query.ranges.length === 1 ? `${when(query.ranges[0]!, c)} ` : '';
  if (!pool.length) return done([], `${josa(when(query.ranges[0]!, c), '은/는')} ${about ? `${about} ` : ''}기록이 없어요. 저장된 기록은 ${c.say(kept[0]!.createdAt)}부터 ${c.say(kept.at(-1)!.createdAt)}까지 있어요.`);

  const compare = (rows: (RecordRow | null)[], labels: string[], sorted: boolean): RecordAnswer => {
    const have = rows.filter((r): r is RecordRow => r !== null), missing = labels.filter((_, i) => rows[i] === null);
    if (!have.length) return done([], `${scope}${josa(metric.label, '을/를')} 잴 수 있는 기록이 없어요.`);
    const better = (a: RecordRow, b: RecordRow) => (metric.higherIsBetter ? b.value - a.value : a.value - b.value);
    const shown = sorted ? [...have].sort(better) : have;
    const lines = [`${scope}${named} 비교`, ...shown.map((r) => `· ${r.label}: ${r.display} (${r.sessions}세션${metric.evidence && !metric.quantity ? `, ${r.n.toLocaleString('en-US')}${metric.evidence}` : ''})`)];
    if (missing.length) lines.push(`${josa(missing.join(', '), '은/는')} 기록이 없어요.`);
    if (have.length > 1) lines.push('', sorted ? leader([...have].sort(better)) : trend(have[0]!, have.at(-1)!));
    if (query.group === 'sensitivity') lines.push('감도를 바꾼 시기도 다르니, 그사이 실력이 늘어난 몫이 섞여 있을 수 있어요.');
    return done(shown, lines.join('\n'));
  };
  const clear = (a: RecordRow, b: RecordRow) => metric.quantity || (Math.min(a.sessions, b.sessions) > 1 && Math.abs(a.value - b.value) > 2 * Math.hypot(a.se, b.se));
  const leader = (rows: RecordRow[]) => {
    const [a, b] = rows as [RecordRow, RecordRow];
    if (metric.quantity) return `가장 많은 건 ${josa(a.label, '이에요/예요')}.`;
    if (a.display === b.display) return `${josa(a.label, '과/와')} ${josa(b.label, '이/가')} 같아요.`;
    return clear(a, b) ? `${josa(a.label, '이/가')} 확실히 더 좋아요.` : `지금은 ${josa(a.label, '이/가')} 앞서지만, 세션마다 흔들리는 폭을 생각하면 아직 우연일 수 있는 차이예요.`;
  };
  const trend = (before: RecordRow, after: RecordRow) => {
    const up = after.value > before.value, good = up === metric.higherIsBetter;
    if (after.display === before.display) return `${josa(before.label, '과/와')} 같아요.`;
    const moved = `${metric.show(Math.abs(after.value - before.value)).replace('%', '%p')} ${up ? '올랐어요' : '내려갔어요'}`;
    if (metric.quantity) return `${before.label}보다 ${metric.show(Math.abs(after.value - before.value))} ${up ? '늘었어요' : '줄었어요'}.`;
    return clear(before, after) ? `${moved}. ${good ? '실제로 좋아졌다고 봐도 돼요.' : '흔들림보다 큰 하락이에요.'}` : `${moved}. 다만 세션마다 흔들리는 폭 안이라 아직 단정하기는 일러요.`;
  };

  if (query.ranges.length > 1) return compare(query.ranges.map((r) => row(r.label, within(kept, r))), query.ranges.map((r) => r.label), false);
  if (query.weapons.length > 1) return compare(query.weapons.map((w) => row(weaponLabel(w), pool.filter((s) => s.weapon === w))), query.weapons.map(weaponLabel), true);

  if (query.group && !query.pick) {
    if (query.group === 'sensitivity' && !pool.some((s) => s.sensitivity)) return done([], '감도가 함께 저장된 세션이 아직 없어요. 앞으로 한 세션부터 감도별로 비교할 수 있어요.');
    const groups = groupBy(pool, query.group, c), time = query.group === 'day' || query.group === 'week' || query.group === 'session';
    const some = [...groups].slice(time ? -7 : 0), first = some[0];
    if (some.length === 1) return done([row(first![0], first![1])!].filter(Boolean), `${scope}${josa(first![0], '으로/로')} 한 기록뿐이라 비교할 게 없어요. ${josa(named, '은/는')} ${row(first![0], first![1])?.display ?? '아직 잴 수 없어요'}.`);
    return compare(some.map(([label, list]) => row(label, list)), some.map(([label]) => label), !time);
  }

  if (query.pick) {
    const byDay = query.group === 'day' || query.group === 'week';
    const units = byDay ? [...groupBy(pool, query.group!, c)].map(([label, list]) => row(label, list)) : pool.map((s) => row(`${c.say(s.createdAt)} ${MODE_KO[s.mode] ?? s.mode}, ${weaponLabel(s.weapon)}`, [s]));
    const enough = units.filter((r): r is RecordRow => r !== null && (metric.quantity || !metric.evidence || r.n >= THIN));
    if (!enough.length) return done([], `${scope}${josa(metric.label, '을/를')} 가릴 만큼 쏜 기록이 아직 없어요(한 번에 ${THIN}발 이상).`);
    const high = (query.pick === 'best') === metric.higherIsBetter, top = enough.reduce((a, b) => (a.display === b.display ? (b.n > a.n ? b : a) : (b.value > a.value) === high ? b : a)); // of equals, the one with more behind it
    const amount = metric.evidence && !metric.quantity ? `, ${top.n.toLocaleString('en-US')}${metric.evidence}` : '';
    return done([top], `${scope}${named} ${query.pick === 'best' ? '최고' : '최저'} 기록은 ${josa(top.display, '이에요/예요')} (${top.label}${amount}).`);
  }

  const only = row(named, pool);
  if (!only) return done([], `${scope}${josa(metric.label, '을/를')} 잴 수 있는 기록이 없어요.`);
  const seen = metric.quantity ? '' : ` (${only.sessions}세션${metric.evidence ? `, ${only.n.toLocaleString('en-US')}${metric.evidence}` : ''})`;
  const thin = !metric.quantity && metric.evidence && only.n < THIN ? ' 쏜 발수가 적어 참고만 하세요.' : '';
  return done([only], `${scope}${josa(named, '은/는')} ${josa(only.display, '이에요/예요')}${seen}.${thin}`);
}

function groupBy(sessions: readonly CoachSession[], by: Group, c: Calendar): Map<string, CoachSession[]> {
  const out = new Map<string, CoachSession[]>();
  for (const s of sessions) {
    if (by === 'sensitivity' && !s.sensitivity) continue;
    const monday = c.day(s.createdAt) - ((c.day(s.createdAt) + 3) % 7);
    const key = by === 'weapon' ? weaponLabel(s.weapon) : by === 'mode' ? MODE_KO[s.mode] ?? s.mode : by === 'sensitivity' ? `감도 ${s.sensitivity}`
      : by === 'day' ? c.say(s.createdAt) : by === 'week' ? `${c.say(c.start(monday))} 주` : `${c.say(s.createdAt)} #${out.size + 1}`;
    out.set(key, [...(out.get(key) ?? []), s]);
  }
  return out;
}

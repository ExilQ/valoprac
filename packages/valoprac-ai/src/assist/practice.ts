import type { DrillSettings, ValopracBehavior } from '../coach/drills.ts';
import { josa } from '../shared/korean.ts';
import { digits, DONT, numbers, QUESTION, weaponLabel, weaponsIn } from './words.ts';

/** A practice put together from what the player described. */
export interface Practice {
  /** The mode's command id, e.g. "mode:precision"; null when no kind of practice was named. */
  mode: string | null;
  /** Only what the description set; the mode's own settings are added on top of its command. */
  settings: DrillSettings;
  /** Korean, one per thing set: "셰리프", "2분", "표적 3개". */
  parts: string[];
  /** Values that had to be moved into range. */
  notes: string[];
}

/** The lowest and highest value the host's practices accept. */
export type PracticeLimits = Readonly<Record<'duration' | 'targetCount' | 'targetDistance' | 'targetSpeed', readonly [number, number]>>;
export const PRACTICE_LIMITS: PracticeLimits = { duration: [15, 600], targetCount: [1, 12], targetDistance: [5, 50], targetSpeed: [0.2, 3] };

/** First match wins, so the particular comes before the general. */
const KINDS: readonly [RegExp, string][] = [
  [/대기\s*샷|홀딩|홀드|각\s*(을|를)?\s*(잡|지키)|(나오|기다리).{0,8}(기다리|쏘)/, 'mode:hold'],
  [/버니\s*합|버니/, 'mode:bunny'], [/월샷|벽\s*샷|월뱅|벽\s*(을|를)?\s*(관통|뚫)/, 'mode:wallbang'],
  [/전술\s*맵|피킹\s*(연구소|연습|훈련)|봇\s*(교전|이랑|과|하고|전|\d)/, 'mode:tactical'],
  [/스프레이|반동|연사|탄착/, 'mode:spray'], [/추적|트래킹|따라가/, 'mode:tracking'],
  [/제동|브레이킹|카운터|스트레이핑|무빙\s*사격|멈춰\s*쏘/, 'mode:braking'],
  [/헤드\s*샷|헤드|정밀|에임|플릭|머리\s*맞/, 'mode:precision'], [/자유\s*훈련/, 'mode:free'],
];
const BEHAVIORS: readonly [RegExp, ValopracBehavior, string][] = [
  [/멈췄다|멈추다|가다\s*서|섰다/, 'stopGo', '멈췄다 움직이는 표적'], [/앉았다|앉는|앉아/, 'crouch', '앉았다 일어나는 표적'],
  [/나타나는|튀어나오는|등장하는|갑자기\s*나/, 'appearing', '나타나는 표적'], [/고정|가만히|안\s*움직이|정지|서\s*있는/, 'stationary', '고정 표적'],
  [/불규칙|랜덤|무작위|제멋대로|이리저리/, 'random', '불규칙하게 움직이는 표적'], [/움직이는|좌우로|이동하는/, 'strafe', '좌우로 움직이는 표적'],
];
const FAR = /멀리|(^|\s)먼\s|멀게|장거리|원거리/, NEAR = /가까운|가까이|근거리|근접/, MID = /중거리/;
const FAST = /빠르게|빠른|빨리/, SLOW = /느린|느리게|천천히/, VERY = /아주|엄청|매우|훨씬/;
const MORE = /더\s*(멀|가까|빠르|빨리|느리|길게|오래|짧게|많이|적게)/;

const clampNote = (label: string, lo: number, hi: number, used: number, unit: string) => `${josa(label, '은/는')} ${lo}${unit}–${hi}${unit} 범위라 ${josa(`${used}${unit}`, '으로/로')} 맞췄어요.`;
const spoken = (seconds: number) => [seconds >= 60 ? `${Math.floor(seconds / 60)}분` : '', seconds % 60 ? `${seconds % 60}초` : ''].filter(Boolean).join(' ');

/**
 * Reads a described practice: "팬텀 들고 멀리서 움직이는 표적 3개로 헤드샷 2분".
 * `last` is the practice before, which "3분으로" or "더 빠르게" change.
 * Null when the text says nothing about a practice.
 */
export function composePractice(said: string, last?: DrillSettings, limits: PracticeLimits = PRACTICE_LIMITS): Practice | null {
  const text = digits(said), mode = KINDS.find(([r]) => r.test(text))?.[1] ?? null;
  const p: Practice = { mode, settings: {}, parts: [], notes: [] };
  const put = (key: 'duration' | 'targetCount' | 'targetDistance' | 'targetSpeed', label: string, raw: number, unit: string, say: (v: number) => string, quiet = false) => {
    const [lo, hi] = limits[key];
    const v = Math.min(hi, Math.max(lo, key === 'targetSpeed' ? Math.round(raw * 10) / 10 : Math.round(raw)));
    if (!quiet && (raw < lo || raw > hi)) p.notes.push(clampNote(label, lo, hi, v, unit));
    p.settings[key] = v;
    p.parts.push(say(v));
  };
  const minutes = (v: number) => put('duration', '시간', v, '초', spoken);
  const count = (v: number) => put('targetCount', '표적 수', v, '개', (n) => (mode === 'mode:tactical' ? `봇 ${n}명` : `표적 ${n}개`));
  const distance = (v: number) => put('targetDistance', '거리', v, 'm', (n) => `거리 ${n}m`);
  /** "빨리" names no number, so the fastest there is will do without a remark. */
  const speed = (v: number, quiet = false) => put('targetSpeed', '속도', v, '배', (n) => `속도 ${n}배`, quiet);

  const weapon = weaponsIn(text)[0];
  if (weapon) { p.settings.weapon = weapon; p.parts.push(weaponLabel(weapon)); }
  const slots = numbers(text), of = (...units: string[]) => slots.filter((s) => units.includes(s.unit));
  const time = of('분').reduce((a, s) => a + s.value * 60, 0) + of('초').reduce((a, s) => a + s.value, 0);
  if (time || of('분', '초').length) minutes(time);
  const targets = of('개', '명', '마리')[0], metres = of('m', '미터')[0];
  if (targets) count(targets.value);
  if (metres) distance(metres.value);
  for (const s of slots) if (!s.unit) p.notes.push(`단위가 없는 숫자 ${s.value}는 무시했어요.`);

  const behavior = BEHAVIORS.find(([r]) => r.test(text));
  if (behavior && mode !== 'mode:hold') { p.settings.behavior = behavior[1]; p.parts.push(behavior[2]); }

  const change = MORE.exec(text)?.[1];
  if (change && last) {
    if (change === '멀' || change === '가까') distance((last.targetDistance ?? 20) + (change === '멀' ? 8 : -8));
    else if (change === '느리' || change.startsWith('빠') || change === '빨리') speed((last.targetSpeed ?? 1) + (change === '느리' ? -0.3 : 0.3));
    else if (change === '많이' || change === '적게') count((last.targetCount ?? 5) + (change === '많이' ? 2 : -2));
    else minutes((last.duration ?? 60) * (change === '짧게' ? 0.5 : 1.5));
  } else {
    const range = FAR.test(text) ? 'far' : NEAR.test(text) ? 'near' : MID.test(text) ? 'mid' : null;
    if (range && mode === 'mode:hold') {
      p.settings.practiceMap = range === 'far' ? 'hold-long' : range === 'near' ? 'hold-close' : 'hold-mid';
      p.parts.push(range === 'far' ? '장거리' : range === 'near' ? '근거리' : '중거리');
    } else if (range && !metres) distance(range === 'far' ? 30 : range === 'near' ? 10 : 18);
    if (FAST.test(text)) speed(VERY.test(text) ? 1.8 : 1.4, true);
    else if (SLOW.test(text)) speed(VERY.test(text) ? 0.4 : 0.6, true);
  }
  // "움직이는 표적 맞히는 연습" names no mode, but hitting targets is the precision mode.
  if (!p.mode && /표적|타깃|타겟|과녁/.test(text) && (behavior || Object.keys(p.settings).length > 1)) p.mode = 'mode:precision';
  // So does "셰리프로 연습 1분". The first bullet is trained on targets that appear.
  if (!p.mode && Object.keys(p.settings).length > 1 && /연습|훈련/.test(text)) p.mode = 'mode:precision';
  if (p.mode === 'mode:precision' && !behavior && /첫\s*발/.test(text)) { p.settings.behavior = 'appearing'; p.parts.push('나타나는 표적'); }
  return p.mode || p.parts.length ? p : null;
}

/** Words that ask about practice rather than start it. */
export const PLANNING = /계획|루틴|추천|커리큘럼|순서\s*(정|알|추)|뭐|짜\s*줘|평균|비율|몇|기록|비교|어때|어땠|분석|늘|올리|줄이|잘하|개선/;

/** "대기샷" and nothing else. */
const onlyNames = (text: string, mode: string) => KINDS.some(([r, m]) => m === mode && r.test(text) && !text.replace(r, '').trim());

/** Enough was said to start without a verb: "셰리프로 헤드샷 연습 1분". */
export const readyToStart = (text: string, p: Practice) => p.mode !== null && (p.parts.length > 0 || (OWN_KIND.has(p.mode) && (/하고\s*싶|(연습|훈련)\s*$/.test(text) || onlyNames(text, p.mode)))) && !QUESTION.test(text) && !DONT.test(text) && !PLANNING.test(text);
/** Practices no training plan covers, so wishing for one can only mean starting it. */
export const OWN_KIND = new Set(['mode:hold', 'mode:bunny', 'mode:wallbang', 'mode:tactical']);

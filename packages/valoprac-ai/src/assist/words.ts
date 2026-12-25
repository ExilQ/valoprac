import type { DrillSettings } from '../coach/drills.ts';

/**
 * The words players use, in one place: verbs, numbers as spoken, weapons and
 * days. Everything that reads a request (settings, practice, records) uses
 * these, so a word learnt here is understood everywhere.
 */

/** Before "고", or at the end of a clause that was cut there: "줄이고" → "줄이". */
const STEM = '(?=고|자|\\s*$)';
export const OFF = /(꺼|끄|끔|비활성|해제|(?<=제한\s?[을를]?\s?)풀|\boff\b)/i;
export const ON = /((?<!시)켜|켬|활성화|\bon\b)/i;
export const UP = new RegExp(`(올려|올릴|높여|키워|늘려|넓혀|크게|밝게|빠르게|\\bup\\b|(?:올리|높이|키우|늘리|넓히)${STEM})`, 'i');
export const DOWN = new RegExp(`(내려|내릴|낮춰|낮출|줄여|줄일|좁혀|작게|어둡게|느리게|\\bdown\\b|(?:내리|낮추|줄이|좁히)${STEM})`, 'i');
export const MAX = /(최대|최고|끝까지|맥스|\bmax\b)/i;
export const MIN = /(최소|최저|\bmin\b)/i;
export const DOUBLE = /(두\s*배|2\s*배)/;
export const HALF = /(반으로|절반|반\s*만)/;
export const LITTLE = /(조금|살짝|약간|쪼금)/;
export const LOT = /(많이|훨씬|확\s)/;
export const SET = /(바꿔|바꾸|바꿀|설정해|맞춰|맞추|맞출|변경|(으로|로)\s*(좀\s*)?(해|하|할|부탁|제한)|[가-힣\d%]\s*(으로|로)\s*$)/;
export const GO = new RegExp(`(시작|하자|할래|할게|해\\s*보자|해\\s*줘|시켜\\s*줘|실행|열어|열기|열${STEM}|보여|가자|이동|들어가|\\bstart\\b|\\bplay\\b|\\bopen\\b|\\bshow\\b|\\bgo\\b)`, 'i');
export const QUESTION = /(\?|어떻게|왜|뭐야|뭔가요|무엇|인가요|나요|까요|되나|있어\?|할\s*수\s*있|는\s*법|방법)/;
/** "감도 올리고 싶어" wishes; "연습하고 싶어 시작해줘" asks. */
const WISH = /싶(어|다|은|습|네)/;

/** "켜지 마": the verb is there, the wish is the opposite. */
export const DONT = /지\s*(마|말)/;

/** "감도는 0.41", "볼륨 60": a name and a value, no verb. A request if the name is a setting's. */
export const STATED = /^\D*[가-힣a-z]\D*\s-?\d+(\.\d+)?\s*%?[\s.!~]*$/i;

/** True for requests to do something (not questions about how to). */
export function isImperative(text: string): boolean {
  if (QUESTION.test(text) || DONT.test(text) || (WISH.test(text) && !GO.test(text))) return false;
  return [GO, SET, ON, OFF, UP, DOWN, MAX, MIN, DOUBLE, HALF].some((r) => r.test(text));
}

const NATIVE: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열두: 12, 스무: 20 };
const DIGIT: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const NATIVE_COUNT = new RegExp(`(^|\\s)(${Object.keys(NATIVE).sort((a, b) => b.length - a.length).join('|')})\\s*(개|명|마리|판|번|세션|게임|주|달|시간)`, 'g');
const SINO_COUNT = /(^|\s)([일이삼사오육칠팔구십]+)\s*(분|초|미터)(?![가-힣]*(께|이서))/g;

function sino(word: string): number {
  const [tens, ones] = word.includes('십') ? word.split('십') : ['', word];
  return (word.includes('십') ? (tens ? DIGIT[tens] ?? NaN : 1) * 10 : 0) + (ones ? DIGIT[ones] ?? NaN : 0);
}

/** Counts said in words as digits: "세 판" → "3판", "삼십 초" → "30초", "1분 반" → "1분 30초". */
export function digits(text: string): string {
  return text
    .replace(NATIVE_COUNT, (_m, gap: string, n: string, unit: string) => `${gap}${NATIVE[n]}${unit}`)
    .replace(SINO_COUNT, (m, gap: string, n: string, unit: string) => (Number.isFinite(sino(n)) ? `${gap}${sino(n)}${unit}` : m))
    .replace(/(\d+)\s*분\s*반(?=\s|$|만|동)/g, '$1분 30초')
    .replace(/(\d+)\s*시간/g, (_m, n: string) => `${Number(n) * 60}분`);
}

export interface NumberSlot { value: number; unit: string }
export const NUMBER = /(-?\d+(?:\.\d+)?)\s*(분|초|개|명|마리|미터|m\b|%|dpi)?/gi;

export function numbers(text: string): NumberSlot[] {
  return [...text.matchAll(NUMBER)].map((m) => ({ value: Number(m[1]), unit: (m[2] ?? '').toLowerCase() }));
}

export type WeaponId = NonNullable<DrillSettings['weapon']>;
/** Every gun on the site: id, the site's name, other spellings. */
const WEAPONS: readonly [WeaponId, string, ...string[]][] = [
  ['rifleA', '밴달', '벤달', '반달', 'vandal'], ['rifleB', '팬텀', '펜텀', '팬덤', 'phantom'], ['sheriff', '셰리프', '쉐리프', '세리프', '쉐리프', 'sheriff'],
  ['operator', '오퍼레이터', '오퍼', '저격총', '저격', 'operator', 'op'], ['classic', '클래식', 'classic'], ['shorty', '쇼티', '숏티', 'shorty'], ['frenzy', '프렌지', 'frenzy'], ['ghost', '고스트', 'ghost'],
  ['bandit', '밴딧', 'bandit'], ['stinger', '스팅어', 'stinger'], ['spectre', '스펙터', 'spectre'], ['bucky', '버키', 'bucky'], ['judge', '저지', 'judge'], ['bulldog', '불독', 'bulldog'],
  ['guardian', '가디언', 'guardian'], ['warden', '워든', 'warden'], ['marshal', '마샬', '마셜', 'marshal'], ['outlaw', '아웃로', '아웃로우', 'outlaw'], ['ares', '아레스', 'ares'], ['odin', '오딘', 'odin'],
];
const WEAPON_WORDS = WEAPONS.flatMap(([id, ...names]) => names.map((name) => ({ id, name }))).sort((a, b) => b.name.length - a.name.length);
const LABELS = new Map<string, string>(WEAPONS.map(([id, label]) => [id, label]));
export const weaponLabel = (id: string) => LABELS.get(id) ?? (id === 'knife' ? '전술 나이프' : id);
const WEAPON = new RegExp(`(?:^|(?<=[\\s,]))(${WEAPON_WORDS.map((w) => w.name).join('|')})(?![a-z])`, 'gi');

/** Guns named in a text, in the order said. */
export function weaponsIn(text: string): WeaponId[] {
  const out: WeaponId[] = [];
  for (const m of text.matchAll(WEAPON)) {
    const id = WEAPON_WORDS.find((w) => w.name === m[1]!.toLowerCase())!.id;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** A stretch of days in the player's own time zone. `last` counts sessions instead. */
export interface Range { label: string; from: number; to: number; last?: number; unit: 'day' | 'week' | 'month' | 'other' }

const DAY = 86_400_000;
const WEEKDAYS = '일월화수목금토';

export class Calendar {
  constructor(readonly now: number, private readonly offsetMinutes = 540) {}
  /** Day number in the player's time zone. */
  day(t: number): number { return Math.floor((t + this.offsetMinutes * 60_000) / DAY); }
  start(day: number): number { return day * DAY - this.offsetMinutes * 60_000; }
  date(t: number): { y: number; m: number; d: number } {
    const x = new Date(t + this.offsetMinutes * 60_000);
    return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate() };
  }
  say(t: number): string { const { m, d } = this.date(t); return `${m + 1}월 ${d}일`; }
  days(label: string, first: number, last: number, unit: Range['unit']): Range { return { label, from: this.start(first), to: this.start(last + 1), unit }; }
  /** Monday of the week `back` weeks ago. */
  week(back: number, label: string): Range {
    const today = this.day(this.now), monday = today - ((today + 3) % 7) - 7 * back;
    return this.days(label, monday, monday + 6, 'week');
  }
  month(back: number, label: string): Range {
    const { y, m } = this.date(this.now), at = (k: number) => Date.UTC(y, m - back + k, 1) - this.offsetMinutes * 60_000;
    return { label, from: at(0), to: at(1), unit: 'month' };
  }
  year(back: number, label: string): Range {
    const y = this.date(this.now).y - back, at = (k: number) => Date.UTC(y + k, 0, 1) - this.offsetMinutes * 60_000;
    return { label, from: at(0), to: at(1), unit: 'other' };
  }
  back(days: number, label: string): Range { return { ...this.days(label, this.day(this.now) - days, this.day(this.now) - days, 'day') }; }
}

const RANGES: readonly [RegExp, (m: RegExpExecArray, c: Calendar) => Range | null][] = [
  [/(최근|마지막|지난)\s*(?:(\d+)\s*(?:판|세션|번|게임|회)|판|세션|게임)/g, (m) => ({ label: m[2] ? `최근 ${m[2]}세션` : '마지막 세션', from: -Infinity, to: Infinity, last: Math.max(1, Number(m[2] ?? 1)), unit: 'other' })],
  [/(\d+)\s*월\s*(\d+)\s*일/g, (m, c) => {
    const { y } = c.date(c.now), at = (yy: number) => Date.UTC(yy, Number(m[1]) - 1, Number(m[2])) / DAY; // days are counted in the player's own zone
    const day = at(y) > c.day(c.now) ? at(y - 1) : at(y);
    return c.days(`${m[1]}월 ${m[2]}일`, day, day, 'day');
  }],
  [/(?:요|최근|지난)\s*며칠(?:\s*(?:사이|동안|간)에?)?/g, (_m, c) => c.days('최근 5일', c.day(c.now) - 4, c.day(c.now), 'other')],
  [/(\d+)\s*일\s*전/g, (m, c) => c.back(Number(m[1]), `${m[1]}일 전`)],
  [/(?:최근|지난)?\s*(?:일주일|1\s*주일?|7\s*일)(?:\s*(?:동안|간))?/g, (_m, c) => c.days('최근 7일', c.day(c.now) - 6, c.day(c.now), 'other')],
  [/(?:최근|지난)\s*(\d+)\s*주일?|(\d+)\s*주일?\s*(?:동안|간)/g, (m, c) => { const n = Number(m[1] ?? m[2]); return c.days(`최근 ${n}주`, c.day(c.now) - 7 * n + 1, c.day(c.now), 'other'); }],
  [/(?:최근|지난)\s*(\d+)\s*일|(\d+)\s*일\s*(?:동안|간)/g, (m, c) => { const n = Number(m[1] ?? m[2]); return c.days(`최근 ${n}일`, c.day(c.now) - n + 1, c.day(c.now), 'other'); }],
  [/(?:최근|지난)\s*(\d+)\s*(?:달|개월)|(\d+)\s*(?:달|개월)\s*(?:동안|간)/g, (m, c) => { const n = Number(m[1] ?? m[2]); return c.days(`최근 ${n}개월`, c.day(c.now) - 30 * n + 1, c.day(c.now), 'other'); }],
  [/지지난\s*주|저저번\s*주/g, (_m, c) => c.week(2, '지지난주')],
  [/(?:지난|저번|전)\s*주/g, (_m, c) => c.week(1, '지난주')],
  [/(?:이번|금)\s*주/g, (_m, c) => c.week(0, '이번 주')],
  [/(?:지난|저번)\s*달|전월/g, (_m, c) => c.month(1, '지난달')],
  [/이번\s*달|이달/g, (_m, c) => c.month(0, '이번 달')],
  [/작년|지난\s*해/g, (_m, c) => c.year(1, '작년')],
  [/올해/g, (_m, c) => c.year(0, '올해')],
  [/그저께|그제|엊그제/g, (_m, c) => c.back(2, '그저께')],
  [/어제|어저께/g, (_m, c) => c.back(1, '어제')],
  [/오늘/g, (_m, c) => c.back(0, '오늘')],
  [new RegExp(`([${WEEKDAYS}])요일`, 'g'), (m, c) => { const today = c.day(c.now), back = ((today + 4) % 7 - WEEKDAYS.indexOf(m[1]!) + 7) % 7; return c.back(back, `${m[1]}요일(${c.say(c.start(today - back))})`); }],
  [/전체|지금까지|여태|통산|역대|전부/g, () => ({ label: '전체 기록', from: -Infinity, to: Infinity, unit: 'other' })],
];

/** Times named in a text, in the order said, and the text without them. */
export function rangesIn(text: string, calendar: Calendar): { ranges: Range[]; rest: string } {
  const found: { at: number; range: Range }[] = [];
  let rest = digits(text);
  for (const [pattern, make] of RANGES)
    rest = rest.replace(pattern, (...args) => {
      const at = args.findIndex((a, i) => i > 0 && typeof a === 'number');
      const range = make(args.slice(0, at) as unknown as RegExpExecArray, calendar);
      if (!range) return args[0] as string;
      found.push({ at: args[at] as number, range });
      return ' '.repeat((args[0] as string).length); // keeps later positions comparable
    });
  return { ranges: found.sort((a, b) => a.at - b.at).map((f) => f.range), rest };
}

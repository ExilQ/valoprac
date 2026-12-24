import type { DrillSettings } from '../coach/drills.ts';
import { josa } from '../shared/korean.ts';
import type { Command, SettingSpec, UiAction } from './catalog.ts';
import { matchText, normalize } from './fuzzy.ts';
import { repairLayout } from './hangul.ts';
import type { CommandIndex } from './search.ts';

/** Natural-language request → one host action, with a Korean confirmation line. */
export interface Interpretation {
  command: Command;
  action: UiAction;
  confidence: number;
  /** Korean line to show; phrased as a question when `needsConfirm`. */
  text: string;
  /** Ask before acting: ambiguous match, a clamped value, or a big jump. */
  needsConfirm: boolean;
  /** Adjustments the assistant made (clamped values, ignored numbers). */
  notes: string[];
  /** Other commands that matched almost as well. */
  alternatives: Command[];
  repairedQuery?: string;
}

export interface InterpretContext {
  now?: number;
  /** Current values of registered settings, when the host knows them. */
  current?: Readonly<Record<string, number | boolean | string>>;
}

const QUESTION = /(\?|어떻게|왜|뭐야|뭔가요|무엇|인가요|나요|까요|되나|있어\?|할\s*수\s*있)/;
const OFF = /(꺼|끄|끔|비활성|해제|\boff\b)/i;
const ON = /(켜|켬|활성화|\bon\b)/i;
const UP = /(올려|높여|키워|늘려|넓혀|크게|밝게|빠르게|\bup\b)/i;
const DOWN = /(내려|낮춰|줄여|좁혀|작게|어둡게|느리게|\bdown\b)/i;
const MAX = /(최대|최고|끝까지|맥스|\bmax\b)/i;
const MIN = /(최소|최저|\bmin\b)/i;
const DOUBLE = /(두\s*배|2\s*배)/;
const HALF = /(반으로|절반|반\s*만)/;
const LITTLE = /(조금|살짝|약간|쪼금)/;
const LOT = /(많이|훨씬|확\s)/;
const SET = /(바꿔|바꾸|설정해|맞춰|변경|으로\s*해|로\s*해|[가-힣\d%]\s*(으로|로)\s*$)/;
const GO = /(시작|하자|할래|해\s*줘|실행|열어|열기|보여|가자|이동|들어가|\bstart\b|\bplay\b|\bopen\b|\bshow\b|\bgo\b)/i;

/** Words that carry the verb or politeness, not what the user wants. */
const FILLER = /(시작\s*(해\s*줘|하자|해|할게)?|해\s*줘|해\s*주세요|하자|할래|실행\s*(해\s*줘)?|열어\s*(줘)?|열기|보여\s*(줘)?|가자|이동\s*(해\s*줘)?|들어가\s*(줘)?|켜\s*(줘)?|켜기|꺼\s*(줘)?|끄기|올려\s*(줘)?|내려\s*(줘)?|높여\s*(줘)?|낮춰\s*(줘)?|늘려\s*(줘)?|줄여\s*(줘)?|키워\s*(줘)?|넓혀\s*(줘)?|좁혀\s*(줘)?|최대로?|최고로?|최소로?|최저로?|끝까지|두\s*배로?|2\s*배로?|반으로|절반으로?|조금|살짝|약간|많이|훨씬|바꿔\s*(줘)?|설정\s*해\s*(줘)?|맞춰\s*(줘)?|변경\s*(해\s*줘)?|으로\s*해|로\s*해|좀|주세요|줘|please|\bstart\b|\bplay\b|\bopen\b|\bshow\b|\bgo\b|\bon\b|\boff\b)/gi;
const NUMBER = /(-?\d+(?:\.\d+)?)\s*(분|초|개|명|미터|m\b|%|dpi)?/gi;
/** Generic words dropped when something more specific remains ("헤드샷 연습" → "헤드샷"). */
const GENERIC = new Set(['연습', '훈련', '모드', '드릴', '연습하기', '훈련하기', '페이지', '화면', '메뉴']);

/** True for requests to do something (not questions about how to). */
export function isImperative(text: string): boolean {
  if (QUESTION.test(text)) return false;
  return GO.test(text) || SET.test(text) || ON.test(text) || OFF.test(text) || UP.test(text) || DOWN.test(text)
    || MAX.test(text) || MIN.test(text) || DOUBLE.test(text) || HALF.test(text);
}

interface NumberSlot { value: number; unit: string }

function numbers(text: string): NumberSlot[] {
  return [...text.matchAll(NUMBER)].map((m) => ({ value: Number(m[1]), unit: (m[2] ?? '').toLowerCase() }));
}

function targetQuery(text: string): string {
  const words = normalize(text.replace(NUMBER, ' ').replace(FILLER, ' ')).split(' ').filter(Boolean);
  const specific = words.filter((w) => !GENERIC.has(w));
  return (specific.length ? specific : words).join(' ');
}

const clampNote = (label: string, value: number, lo: number, hi: number, unit = '') =>
  `${josa(label, '은/는')} ${lo}${unit}–${hi}${unit} 범위라 ${josa(`${Math.min(hi, Math.max(lo, value))}${unit}`, '으로/로')} 맞췄어요.`;

/** Drill/mode overrides from numbers with units: minutes/seconds, target count, distance. */
function drillOverrides(slots: NumberSlot[], notes: string[]): DrillSettings {
  const out: DrillSettings = {};
  const put = (key: keyof DrillSettings, label: string, raw: number, lo: number, hi: number, unit: string) => {
    const v = Math.min(hi, Math.max(lo, Math.round(raw)));
    if (v !== raw) notes.push(clampNote(label, raw, lo, hi, unit));
    (out as Record<string, number>)[key] = v;
  };
  for (const { value, unit } of slots) {
    if (unit === '분') put('duration', '시간', value * 60, 15, 600, '초');
    else if (unit === '초') put('duration', '시간', value, 15, 600, '초');
    else if (unit === '개' || unit === '명') put('targetCount', '표적 수', value, 1, 12, '개');
    else if (unit === 'm' || unit === '미터') put('targetDistance', '거리', value, 5, 50, 'm');
    else notes.push(`단위가 없는 숫자 ${value}는 무시했어요.`);
  }
  return out;
}

function describeOverrides(s: DrillSettings): string {
  const parts: string[] = [];
  if (s.duration !== undefined) parts.push(s.duration % 60 === 0 ? `${s.duration / 60}분` : `${s.duration}초`);
  if (s.targetCount !== undefined) parts.push(`표적 ${s.targetCount}개`);
  if (s.targetDistance !== undefined) parts.push(`거리 ${s.targetDistance}m`);
  return parts.length ? ` (${parts.join(', ')})` : '';
}

const decimals = (step: number) => (String(step).split('.')[1] ?? '').length;

function settingAction(spec: SettingSpec, text: string, ctx: InterpretContext, notes: string[]): { action: UiAction; bigChange: boolean; line: string } {
  const open = { action: { type: 'openSetting', key: spec.key } as UiAction, bigChange: false, line: `설정에서 ${josa(spec.label, '을/를')} 열게요.` };
  const current = ctx.current?.[spec.key];
  if (spec.kind === 'boolean') {
    const value = OFF.test(text) ? false : ON.test(text) ? true : typeof current === 'boolean' ? !current : null;
    if (value === null) return open;
    return { action: { type: 'setSetting', key: spec.key, value }, bigChange: false, line: `${josa(spec.label, '을/를')} ${value ? '켤게요' : '끌게요'}.` };
  }
  if (spec.kind === 'enum') {
    let best: { value: string; label: string; score: number } | null = null;
    for (const o of spec.options)
      for (const label of [o.label, ...(o.aliases ?? [])]) {
        const score = Math.max(0, ...normalize(text).split(' ').map((w) => matchText(w, label)?.score ?? 0));
        if (score >= 0.8 && (!best || score > best.score)) best = { value: o.value, label: o.label, score };
      }
    if (!best && spec.ordered && spec.options.length) {
      // "그래픽 최저로", "화질 올려": move along the ordered options.
      const at = spec.options.findIndex((o) => o.value === current);
      const last = spec.options.length - 1;
      const to = MAX.test(text) ? last : MIN.test(text) ? 0 : at < 0 ? -1 : UP.test(text) ? Math.min(last, at + 1) : DOWN.test(text) ? Math.max(0, at - 1) : -1;
      const o = spec.options[to];
      if (o) best = { value: o.value, label: o.label, score: 1 };
    }
    if (!best) return open;
    if (best.value === current) return { action: { type: 'setSetting', key: spec.key, value: best.value }, bigChange: false, line: `${josa(spec.label, '은/는')} 이미 ${josa(best.label, '이에요/예요')}.` };
    return { action: { type: 'setSetting', key: spec.key, value: best.value }, bigChange: false, line: `${josa(spec.label, '을/를')} ${josa(best.label, '으로/로')} 바꿀게요.` };
  }
  const slot = numbers(text)[0];
  let target: number;
  if (slot) target = slot.value;
  else if (MAX.test(text)) target = spec.max;
  else if (MIN.test(text) || (OFF.test(text) && spec.min === 0)) target = spec.min; // "소리 꺼" = 0
  else if (typeof current === 'number' && DOUBLE.test(text)) target = current * 2;
  else if (typeof current === 'number' && HALF.test(text)) target = current / 2;
  else if ((UP.test(text) || DOWN.test(text)) && typeof current === 'number') {
    // One step (0.01 of sensitivity, 1 % of volume) is too small to notice.
    let nudge = spec.nudge ?? Math.max(spec.step, Math.abs(current) * 0.1);
    if (LITTLE.test(text)) nudge /= 2;
    else if (LOT.test(text)) nudge *= 2;
    target = current + (UP.test(text) ? 1 : -1) * Math.max(spec.step, nudge);
  } else return open;
  const stepped = Number((Math.round((target - spec.min) / spec.step) * spec.step + spec.min).toFixed(decimals(spec.step)));
  const value = Math.min(spec.max, Math.max(spec.min, stepped));
  if (Math.abs(value - target) > 1e-9) notes.push(value !== stepped ? clampNote(spec.label, target, spec.min, spec.max, spec.unit ?? '') : `${spec.step} 단위로 ${value}${spec.unit ?? ''}에 맞췄어요.`);
  const bigChange = value !== stepped || (typeof current === 'number' && current !== 0 && Math.abs(value - current) / Math.abs(current) >= 0.5);
  const shown = `${value}${spec.unit ?? ''}`;
  return { action: { type: 'setSetting', key: spec.key, value }, bigChange, line: `${josa(spec.label, '을/를')} ${josa(shown, '으로/로')} 바꿀게요.` };
}

function asQuestion(line: string): string {
  return line.replace(/(할게요|열게요|켤게요|끌게요|바꿀게요)\.$/, (m) => ({ '할게요.': '할까요?', '열게요.': '열까요?', '켤게요.': '켤까요?', '끌게요.': '끌까요?', '바꿀게요.': '바꿀까요?' })[m] ?? m);
}

/**
 * Reads one request such as "헤드샷 연습 2분 시작", "감도 0.35로 바꿔",
 * "리뷰 랩 열어줘" or "그림자 꺼". Returns null when nothing matches well
 * enough; the caller should then fall back to help search or chat.
 */
export function interpret(text: string, index: CommandIndex, ctx: InterpretContext = {}): Interpretation | null {
  const direct = interpretOnce(text, index, ctx);
  // Typed with the keyboard left in English ("gpemtit tlwkr" = "헤드샷 시작")?
  const repaired = repairLayout(text);
  const fixed = repaired ? interpretOnce(repaired, index, ctx) : null;
  if (fixed && repaired && (!direct || fixed.confidence > direct.confidence)) return { ...fixed, repairedQuery: repaired };
  return direct;
}

function interpretOnce(text: string, index: CommandIndex, ctx: InterpretContext): Interpretation | null {
  const now = ctx.now ?? Date.now();
  const query = targetQuery(text);
  if (!query) return null;
  const settingVerb = SET.test(text) || ON.test(text) || OFF.test(text) || UP.test(text) || DOWN.test(text);
  let hits: ReturnType<CommandIndex['search']> = [];
  if (settingVerb) {
    // The value often sits next to the setting's name ("그래픽 낮음으로"): try each word too.
    const tries = [query, ...query.split(' ')].map((q) => index.search(q, { now, kinds: ['setting'], limit: 3 }));
    hits = tries.flat().filter((h) => h.score >= 0.6).sort((a, b) => b.score - a.score);
    hits = hits.filter((h, i) => hits.findIndex((x) => x.command.id === h.command.id) === i);
  }
  if (!hits.length) hits = index.search(query, { now, limit: 5 });
  if (!hits[0] || hits[0].score < 0.55) {
    // "볼륨 최대", "감도 반으로": a setting name with a value word but no verb.
    hits = [query, ...query.split(' ')].map((q) => index.search(q, { now, kinds: ['setting'], limit: 3 })).flat()
      .filter((h) => h.score >= 0.6).sort((a, b) => b.score - a.score);
  }
  const top = hits[0];
  if (!top || top.score < 0.55) return null;

  const notes: string[] = [];
  const command = top.command;
  let action: UiAction = command.action;
  let line: string;
  let bigChange = false;
  switch (action.type) {
    case 'startDrill':
    case 'startMode': {
      const overrides = drillOverrides(numbers(text), notes);
      action = { ...action, settings: { ...action.settings, ...overrides } };
      const extra = describeOverrides(overrides);
      line = extra ? `${josa(command.title, '을/를')} ${extra.slice(2, -1)} 설정으로 시작할게요.` : `${josa(command.title, '을/를')} 시작할게요.`;
      break;
    }
    case 'openSetting': {
      const spec = index.setting(action.key);
      if (spec) ({ action, bigChange, line } = settingAction(spec, text, ctx, notes));
      else line = `설정에서 ${josa(command.title, '을/를')} 열게요.`;
      break;
    }
    case 'openPage':
      line = `${josa(command.title, '을/를')} 열게요.`;
      break;
    case 'openHelp':
      line = `도움말 「${command.title}」${josa(command.title, '을/를').slice(command.title.length)} 열게요.`;
      break;
    default:
      line = `${command.title}${josa(command.title, '을/를').slice(command.title.length)} 할게요.`;
  }

  // Help articles are not an alternative to doing something.
  const alternatives = hits.slice(1).filter((h) => h.score >= top.score - 0.06 && h.command.id !== command.id && (h.command.kind !== 'help' || command.kind === 'help')).slice(0, 2).map((h) => h.command);
  const ambiguous = alternatives.length > 0 && top.score < 0.9;
  // A guess at a misspelt name is worth offering, not worth doing unasked.
  const needsConfirm = ambiguous || bigChange || top.score < 0.6 || notes.some((n) => n.includes('범위'));
  let shown = needsConfirm ? asQuestion(line) : line;
  if (ambiguous) shown += ` 아니면 ${alternatives.map((a) => `「${a.title}」`).join(', ')}인가요?`;
  const result: Interpretation = { command, action, confidence: top.score, text: shown, needsConfirm, notes, alternatives };
  if (top.repairedQuery) result.repairedQuery = top.repairedQuery;
  return result;
}

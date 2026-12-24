import { josa } from '../shared/korean.ts';
import type { Command, SettingSpec, UiAction } from './catalog.ts';
import { matchText, normalize } from './fuzzy.ts';
import { repairLayout } from './hangul.ts';
import { namedByOption, namedOption, namedSetting, without } from './named.ts';
import { composePractice, OWN_KIND, PLANNING, readyToStart } from './practice.ts';
import type { CommandIndex } from './search.ts';
import { DOUBLE, DOWN, GO, HALF, isImperative, LITTLE, LOT, MAX, MIN, NUMBER, numbers, OFF, ON, SET, STATED, UP } from './words.ts';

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

/** Words that carry the verb or politeness, not what the user wants. */
const FILLER = /(시작\s*(해\s*줘|하자|해|할게)?|해\s*줘|해\s*주세요|하자|할래|할게|실행\s*(해\s*줘)?|열어\s*(줘)?|열기|열(?=\s|$)|보여\s*(줘)?|가자|이동\s*(해\s*줘)?|들어가\s*(줘)?|켜\s*(줘)?|켜기|(꺼|끄기|끄)(\s*줘)?|(올려|올리|내려|내리|높여|높이|낮춰|낮추|늘려|늘리|줄여|줄이|키워|키우|넓혀|넓히|좁혀|좁히|바꿔|바꾸|맞춰|맞추)(\s*줘|\s*주세요|(?=\s|$))|최대로?|최고로?|최소로?|최저로?|끝까지|두\s*배로?|2\s*배로?|반으로|절반으로?|조금|살짝|약간|많이|훨씬|설정\s*해\s*(줘)?|변경\s*(해\s*줘)?|(으로|로)\s*(해|하(?=\s|$))|좀|둘\s*다|모두|전부|주세요|줘|please|\bstart\b|\bplay\b|\bopen\b|\bshow\b|\bgo\b|\bon\b|\boff\b)/gi;
/** Generic words dropped when something more specific remains ("헤드샷 연습" → "헤드샷"). */
const GENERIC = new Set(['연습', '훈련', '모드', '드릴', '연습하기', '훈련하기', '페이지', '화면', '메뉴']);

function targetQuery(text: string): string {
  const words = normalize(text.replace(NUMBER, ' ').replace(FILLER, ' ')).split(' ').filter(Boolean);
  const specific = words.filter((w) => !GENERIC.has(w));
  return (specific.length ? specific : words).join(' ');
}

const clampNote = (label: string, value: number, lo: number, hi: number, unit = '') =>
  `${josa(label, '은/는')} ${lo}${unit}–${hi}${unit} 범위라 ${josa(`${Math.min(hi, Math.max(lo, value))}${unit}`, '으로/로')} 맞췄어요.`;

/** A stated value this many times the current one is asked about first. */
const SLIP = 2.5;

/** Options that mean "off". */
const NONE = new Set(['off', '끔', '끄기', '없음', '무제한', '제한 없음']);
/** Asked to turn on something that is at zero: half way is heard or seen, and rarely too much. */
const HALF_WAY = 0.5;

const decimals = (step: number) => (String(step).split('.')[1] ?? '').length;

function settingAction(spec: SettingSpec, text: string, ctx: InterpretContext, notes: string[]): { action: UiAction; bigChange: boolean; line: string } {
  const open = { action: { type: 'openSetting', key: spec.key } as UiAction, bigChange: false, line: `설정에서 ${josa(spec.label, '을/를')} 열게요.` };
  const current = ctx.current?.[spec.key];
  if (spec.kind === 'boolean') {
    const value = OFF.test(text) ? false : ON.test(text) ? true : typeof current === 'boolean' ? !current : null;
    if (value === null) return open;
    if (value === current) return { action: { type: 'setSetting', key: spec.key, value }, bigChange: false, line: `${josa(spec.label, '은/는')} 이미 ${value ? '켜져' : '꺼져'} 있어요.` };
    return { action: { type: 'setSetting', key: spec.key, value }, bigChange: false, line: `${josa(spec.label, '을/를')} ${value ? '켤게요' : '끌게요'}.` };
  }
  if (spec.kind === 'enum') {
    // The setting's own name is not one of its options ("프레임 제한 풀어" names no "제한 없음").
    const said = [spec.label, ...(spec.aliases ?? [])].sort((a, b) => b.length - a.length).map((name) => without(text, name)).find((rest) => rest !== null) ?? text;
    const option = namedOption(said, spec)?.option ?? (OFF.test(text) ? spec.options.find((o) => [o.value, o.label, ...(o.aliases ?? [])].some((x) => NONE.has(x.toLowerCase()))) : undefined);
    // "다크 모드 꺼줘": away from it, back to the first choice.
    const back = option && OFF.test(text) && !spec.ordered && !NONE.has(option.label) ? spec.options.find((o) => o !== option) : undefined;
    let best: { value: string; label: string; score: number } | null = back ? { value: back.value, label: back.label, score: 1 } : option ? { value: option.value, label: option.label, score: 1 } : null;
    if (!best) for (const o of spec.options)
      for (const label of [o.label, ...(o.aliases ?? [])]) {
        const score = Math.max(0, ...normalize(said).split(' ').map((w) => matchText(w, label)?.score ?? 0));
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
    if (!best) {
      if (spec.options.length <= 6) notes.push(`${spec.options.map((o) => o.label).join(', ')} 중에서 고를 수 있어요.`);
      return open;
    }
    if (best.value === current) return { action: { type: 'setSetting', key: spec.key, value: best.value }, bigChange: false, line: `${josa(spec.label, '은/는')} 이미 ${josa(best.label, '이에요/예요')}.` };
    return { action: { type: 'setSetting', key: spec.key, value: best.value }, bigChange: false, line: `${josa(spec.label, '을/를')} ${josa(best.label, '으로/로')} 바꿀게요.` };
  }
  // "음악 끄고 … 1분": a time or a count is never a setting's value.
  const slot = numbers(text).find((n) => n.unit === '' || n.unit === '%' || n.unit === 'dpi' || n.unit === spec.unit);
  // A value said outright is what they want; a computed one can surprise.
  let target: number, said = true;
  if (slot) target = slot.value;
  else if (OFF.test(text) && spec.min === 0) target = 0; // "소리 꺼"
  else if (MAX.test(text)) { target = spec.max; said = false; }
  else if (MIN.test(text)) { target = spec.min; said = false; }
  else if (typeof current === 'number' && DOUBLE.test(text)) { target = current * 2; said = false; }
  else if (typeof current === 'number' && HALF.test(text)) { target = current / 2; said = false; }
  else if ((UP.test(text) || DOWN.test(text)) && typeof current === 'number') {
    // One step (0.01 of sensitivity, 1 % of volume) is too small to notice.
    let nudge = spec.nudge ?? Math.max(spec.step, Math.abs(current) * 0.1);
    if (LITTLE.test(text)) nudge /= 2;
    else if (LOT.test(text)) nudge *= 2;
    target = current + (UP.test(text) ? 1 : -1) * Math.max(spec.step, nudge);
  } else if (ON.test(text) && spec.min === 0 && typeof current === 'number') {
    if (current > 0) return { ...open, action: { type: 'setSetting', key: spec.key, value: current }, line: `${josa(spec.label, '은/는')} 이미 ${josa(`${current}${spec.unit ?? ''}`, '이에요/예요')}.` };
    target = spec.max * HALF_WAY;
  } else return open;
  const stepped = Number((Math.round((target - spec.min) / spec.step + 1e-9) * spec.step + spec.min).toFixed(decimals(spec.step)));
  const value = Math.min(spec.max, Math.max(spec.min, stepped));
  if (Math.abs(value - target) > 1e-9) notes.push(value !== stepped ? clampNote(spec.label, target, spec.min, spec.max, spec.unit ?? '') : `${spec.step} 단위로 ${value}${spec.unit ?? ''}에 맞췄어요.`);
  // Sensitivity-like values multiply: 0.4 → 4 is more likely a slip than a wish. Volume-like ones (fixed nudge) go anywhere.
  const ratio = typeof current === 'number' && current > 0 && value > 0 ? Math.max(value / current, current / value) : 1;
  const bigChange = value !== stepped || (said ? spec.nudge === undefined && ratio >= SLIP : typeof current === 'number' && Math.abs(target - current) >= 0.5 * Math.abs(current));
  const shown = `${value}${spec.unit ?? ''}`;
  return { action: { type: 'setSetting', key: spec.key, value }, bigChange, line: `${josa(spec.label, '을/를')} ${josa(shown, '으로/로')} 바꿀게요.` };
}

/** A query and its words; one syllable alone ("각", "시") names nothing. */
const parts = (query: string) => [query, ...query.split(' ').filter((w) => w.length > 1)];

export const startLine = (title: string, parts: readonly string[]) => `${josa(title, '을/를')} ${parts.length ? `${parts.join(', ')} 설정으로 ` : ''}시작할게요.`;

const ASKS = /보여|열어|추천|계획/;

/**
 * A described practice ("셰리프로 헤드샷 1분"), unless the words name a setting
 * ("제동 HUD 켜") or one particular drill ("헤드샷 기준 측정 3분"). A bare mode
 * name is left to the search when it finds one: it also knows its misspellings.
 */
function practice(text: string, query: string, settingVerb: boolean, index: CommandIndex, now: number): Interpretation | null {
  const p = composePractice(text, undefined, index.limits), command = p?.mode ? index.get(p.mode) : undefined;
  if (!p || !command || command.action.type !== 'startMode') return null;
  if (!readyToStart(text, p) && !(GO.test(text) && !ASKS.test(text) && !PLANNING.test(text) && isImperative(text))) return null;
  if (settingVerb && parts(query).some((q) => (index.search(q, { now, kinds: ['setting'], limit: 1 })[0]?.score ?? 0) >= 0.9)) return null;
  if (query && Object.keys(p.settings).every((k) => k === 'duration') && (index.search(query, { now, kinds: ['drill'], limit: 1 })[0]?.score ?? 0) >= 0.96) return null;
  if (!p.parts.length && (!OWN_KIND.has(command.id) || (index.search(query, { now, limit: 1 })[0]?.score ?? 0) >= 0.7)) return null;
  const needsConfirm = p.notes.some((n) => n.includes('범위')), line = startLine(command.title, p.parts);
  return { command, action: { ...command.action, settings: { ...command.action.settings, ...p.settings } }, confidence: 0.95, text: needsConfirm ? asQuestion(line) : line, needsConfirm, notes: p.notes, alternatives: [] };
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
  const settingVerb = SET.test(text) || ON.test(text) || OFF.test(text) || UP.test(text) || DOWN.test(text);
  const composed = practice(text, query, settingVerb, index, now);
  if (composed) return composed;
  if (!query) return null;
  let hits: ReturnType<CommandIndex['search']> = [];
  const spec = settingVerb || STATED.test(text) ? namedSetting(text, index.specs())?.spec ?? (settingVerb ? namedByOption(text, index.specs()) : null) : null;
  const named = spec && index.get(`setting:${spec.key}`);
  if (named) hits = [{ command: named, score: 1, match: 'exact' }];
  else if (settingVerb) {
    // The value often sits next to the setting's name ("그래픽 낮음으로"): try each word too.
    const tries = parts(query).map((q) => index.search(q, { now, kinds: ['setting'], limit: 3 }));
    hits = tries.flat().filter((h) => h.score >= 0.6).sort((a, b) => b.score - a.score);
    hits = hits.filter((h, i) => hits.findIndex((x) => x.command.id === h.command.id) === i);
  }
  if (!hits.length) hits = index.search(query, { now, limit: 5 });
  if (!hits[0] || hits[0].score < 0.55) {
    // "볼륨 최대", "감도 반으로": a setting name with a value word but no verb.
    hits = parts(query).map((q) => index.search(q, { now, kinds: ['setting'], limit: 3 })).flat()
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
      const p = composePractice(text, undefined, index.limits);
      if (p) { action = { ...action, settings: { ...action.settings, ...p.settings } }; notes.push(...p.notes); }
      line = startLine(command.title, p?.parts ?? []);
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

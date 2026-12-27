import type { SettingSpec } from './catalog.ts';
import { normalize } from './fuzzy.ts';
import { weaponsIn } from './words.ts';

/**
 * Settings and their options found by name inside a sentence, word for word.
 * The search ranks how alike a query and a name are; here the longest name
 * said wins, so "발소리 소리 크게" is not taken for "소리".
 */
export interface Said { spec: SettingSpec; /** What was said besides the name. */ rest: string }

const PARTICLE = /^(은|는|이|가|을|를|도|만|의|으로|로|이랑|랑|하고|좀)*$/;

/** The rest of the text when `name` is said in it (its words may be apart: "프레임 144로 제한"); null when it is not. */
export function without(text: string, name: string): string | null {
  const words = normalize(text).split(' '), wanted = normalize(name).split(' ');
  // Written together: "프레임제한".
  const joined = wanted.join('');
  const starts = (word: string, label: string) => word.startsWith(label) && (label.length > 1 || PARTICLE.test(word.slice(label.length))) && !(/\d$/.test(label) && /^\d/.test(word.slice(label.length)));
  const whole = wanted.length > 1 ? words.findIndex((w) => starts(w, joined)) : -1;
  if (whole >= 0) return words.map((w, i) => (i === whole ? w.slice(joined.length) : w)).join(' ').trim();
  const left = [...words];
  for (const label of wanted) {
    const at = left.findIndex((w) => starts(w, label));
    if (at < 0) return null;
    left[at] = left[at]!.slice(label.length);
  }
  return left.filter(Boolean).join(' ');
}

const size = (name: string) => normalize(name).replace(/ /g, '').length;

/** The setting named in a text; null when none is, or two are named equally well. */
export function namedSetting(text: string, specs: Iterable<SettingSpec>): Said | null {
  let best: (Said & { size: number }) | null = null, tie = false;
  for (const spec of specs)
    for (const name of [spec.label, ...(spec.aliases ?? [])]) {
      if (best && size(name) < best.size) continue;
      const rest = without(text, name);
      if (rest === null || (best && best.spec === spec && size(name) === best.size)) continue;
      tie = !!best && best.size === size(name);
      best = { spec, rest, size: size(name) };
    }
  return best && !tie ? { spec: best.spec, rest: best.rest } : null;
}

export type Option = Extract<SettingSpec, { kind: 'enum' }>['options'][number];

/** The option named in a text, the longest name first; guns also by their other spellings. */
export function namedOption(text: string, spec: Extract<SettingSpec, { kind: 'enum' }>): { option: Option; rest: string } | null {
  let best: { option: Option; rest: string; size: number } | null = null;
  for (const option of spec.options)
    for (const name of [option.label, ...(option.aliases ?? [])]) {
      if (best && size(name) <= best.size) continue;
      const rest = without(text, name);
      if (rest !== null) best = { option, rest, size: size(name) };
    }
  const gun = best ? undefined : spec.options.find((o) => o.value === weaponsIn(text)[0]);
  return best ?? (gun ? { option: gun, rest: '' } : null);
}

const ONLY_ASKING = /(으로|로|을|를|바꿔|바꾸|바꿀|변경|설정|전환|적용|해|줘|주세요|할래|할게|쓸래|쓸게|들래|들게|켜|꺼|끄기|끄고|좀|화면|모드|무기|총|[.!~\s])/g;

/** A setting's option said without the setting: "다크 모드로 바꿔줘". Only when nothing else is said and one setting has it. */
export function namedByOption(text: string, specs: Iterable<SettingSpec>): SettingSpec | null {
  const found: SettingSpec[] = [];
  for (const spec of specs) {
    const said = spec.kind === 'enum' ? namedOption(text, spec) : null;
    // "봇 전문으로" says part of the setting's name.
    const rest = said?.rest.split(' ').filter((w) => !normalize(spec.label).split(' ').includes(w)).join(' ');
    if (rest !== undefined && !rest.replace(ONLY_ASKING, '')) found.push(spec);
  }
  return found.length === 1 ? found[0]! : null;
}

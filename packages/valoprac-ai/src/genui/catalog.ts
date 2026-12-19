import { defaultCommands } from '../assist/catalog.ts';
import { DRILLS } from '../coach/drills.ts';
import { HELP_ARTICLES } from '../coach/knowledge.ts';
import type { SkillId } from '../coach/types.ts';

/**
 * The components a coach answer may be built from, in OpenUI Lang terms
 * (https://github.com/thesysdev/openui). Arguments are positional, in the
 * order listed here, exactly as OpenUI maps them from a Zod object's keys.
 *
 * Everything that can make the host do something is an id from a fixed list
 * (drill ids, command ids, help article ids), never a URL or free text, so a
 * generated layout can only point at things that already exist.
 */
export type PropType =
  | { kind: 'string'; max: number }
  | { kind: 'number'; min: number; max: number; integer?: boolean }
  | { kind: 'boolean' }
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'strings'; max: number; maxItems: number }
  | { kind: 'children'; of: readonly string[]; maxItems: number };

export interface PropDef {
  name: string;
  type: PropType;
  required: boolean;
  description?: string;
}

export interface ComponentDef {
  name: string;
  description: string;
  props: readonly PropDef[];
}

const SKILL_IDS: readonly SkillId[] = ['headshot', 'firstShot', 'braking', 'spray', 'tracking', 'reaction'];
export const TONES = ['neutral', 'good', 'warn'] as const;
export type Tone = (typeof TONES)[number];

const str = (max: number) => ({ kind: 'string', max }) as const;
const req = (name: string, type: PropType, description?: string): PropDef => ({ name, type, required: true, ...(description ? { description } : {}) });
const opt = (name: string, type: PropType, description?: string): PropDef => ({ name, type, required: false, ...(description ? { description } : {}) });
const tone = opt('tone', { kind: 'enum', values: TONES });

/** Block-level components a Report or Section may hold. */
export const BLOCKS = ['Section', 'Text', 'Stats', 'SkillBar', 'Finding', 'Compare', 'Bars', 'Drill', 'Step', 'HelpLink', 'Buttons', 'Note'] as const;
const IN_SECTION = BLOCKS.filter((b) => b !== 'Section');

export function catalog(): readonly ComponentDef[] {
  const drillIds = DRILLS.map((d) => d.id);
  const commandIds = defaultCommands().map((c) => c.id);
  const articleIds = HELP_ARTICLES.map((a) => a.id);
  return [
    { name: 'Report', description: '코치 답변 한 장. 맨 바깥(root)에만 쓴다.', props: [req('title', str(80)), req('children', { kind: 'children', of: BLOCKS, maxItems: 12 }), tone] },
    { name: 'Section', description: '제목이 있는 묶음.', props: [req('title', str(80)), req('children', { kind: 'children', of: IN_SECTION, maxItems: 10 })] },
    { name: 'Text', description: '짧은 문단.', props: [req('body', str(600)), tone] },
    { name: 'Stats', description: '숫자 카드 한 줄.', props: [req('items', { kind: 'children', of: ['Stat'], maxItems: 4 })] },
    { name: 'Stat', description: '숫자 하나. value는 단위까지 포함한 표시 문자열.', props: [req('label', str(40)), req('value', str(24)), opt('note', str(80)), tone] },
    {
      name: 'SkillBar', description: '기술 하나의 현재 수준(0~100 점수)과 신뢰도·추세.',
      props: [req('skill', { kind: 'enum', values: SKILL_IDS }), req('score', { kind: 'number', min: 0, max: 100 }), req('value', str(24)),
        req('confidence', { kind: 'enum', values: ['high', 'medium', 'low', 'insufficient'] }), opt('trend', { kind: 'enum', values: ['improving', 'flat', 'declining', 'unknown'] })],
    },
    { name: 'Finding', description: '진단 하나와 근거.', props: [req('title', str(60)), req('headline', str(600)), opt('evidence', { kind: 'children', of: ['Evidence'], maxItems: 4 })] },
    { name: 'Evidence', description: '근거 한 줄.', props: [req('metric', str(60)), req('value', str(200)), opt('detail', str(300))] },
    { name: 'Compare', description: '이전 → 지금 비교.', props: [req('label', str(60)), req('before', str(40)), req('now', str(40)), req('direction', { kind: 'enum', values: ['better', 'worse', 'same'] })] },
    { name: 'Bars', description: '가로 막대 차트.', props: [req('title', str(80)), req('items', { kind: 'children', of: ['Bar'], maxItems: 8 })] },
    { name: 'Bar', description: '막대 하나. value/max가 길이, display가 표시 문자열.', props: [req('label', str(60)), req('value', { kind: 'number', min: 0, max: 1e6 }), req('max', { kind: 'number', min: 0, max: 1e6 }), req('display', str(40)), tone] },
    {
      name: 'Drill', description: '훈련 카드. 시작 버튼이 붙는다. 제목·방법은 드릴 id로 화면이 채운다.',
      props: [req('drillId', { kind: 'enum', values: drillIds }), req('minutes', { kind: 'number', min: 1, max: 60, integer: true }), req('reason', str(600)), opt('success', str(200))],
    },
    {
      name: 'Step', description: '계획 블록 하나의 진행 상태.',
      props: [req('title', str(80)), req('status', { kind: 'enum', values: ['met', 'missed', 'in_progress', 'not_started'] }), opt('goals', { kind: 'strings', max: 200, maxItems: 3 })],
    },
    { name: 'HelpLink', description: '도움말 글 링크. 제목과 주소는 글 id로 화면이 채운다.', props: [req('articleId', { kind: 'enum', values: articleIds })] },
    { name: 'Buttons', description: '버튼 줄.', props: [req('items', { kind: 'children', of: ['CommandButton', 'AskButton'], maxItems: 4 })] },
    { name: 'CommandButton', description: '사이트 기능 실행(드릴 시작, 화면 열기 등). commandId는 명령 목록의 id.', props: [req('label', str(40)), req('commandId', { kind: 'enum', values: commandIds })] },
    { name: 'AskButton', description: '코치에게 이어서 묻는 버튼.', props: [req('label', str(40)), req('question', str(200))] },
    { name: 'Note', description: '작은 안내문(참고치 고지 등).', props: [req('text', str(300))] },
  ];
}

let cached: Map<string, ComponentDef> | null = null;
export function componentMap(): Map<string, ComponentDef> {
  cached ??= new Map(catalog().map((c) => [c.name, c]));
  return cached;
}

export const ROOT_COMPONENT = 'Report';

function propSchema(t: PropType): Record<string, unknown> {
  switch (t.kind) {
    case 'string': return { type: 'string', maxLength: t.max };
    case 'number': return { type: t.integer ? 'integer' : 'number', minimum: t.min, maximum: t.max };
    case 'boolean': return { type: 'boolean' };
    case 'enum': return { type: 'string', enum: [...t.values] };
    case 'strings': return { type: 'array', items: { type: 'string', maxLength: t.max }, maxItems: t.maxItems };
    case 'children': return { type: 'array', items: { anyOf: t.of.map((c) => ({ $ref: `#/$defs/${c}` })) }, maxItems: t.maxItems };
  }
}

/**
 * The catalog as the JSON Schema document OpenUI's `library.toJSONSchema()`
 * produces, so `createParser(toOpenUISchema())` from `@openuidev/lang-core`
 * parses our programs without Zod or React.
 */
export function toOpenUISchema(): Record<string, unknown> {
  const defs: Record<string, unknown> = {};
  for (const c of catalog()) {
    const properties: Record<string, unknown> = {};
    for (const p of c.props) properties[p.name] = propSchema(p.type);
    defs[c.name] = { type: 'object', properties, required: c.props.filter((p) => p.required).map((p) => p.name), additionalProperties: false, description: c.description };
  }
  const names = Object.keys(defs);
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: Object.fromEntries(names.map((n) => [n, { $ref: `#/$defs/${n}` }])),
    required: names,
    additionalProperties: false,
    $defs: defs,
  };
}

function typeText(t: PropType): string {
  switch (t.kind) {
    case 'string': return 'string';
    case 'number': return t.integer ? 'integer' : 'number';
    case 'boolean': return 'boolean';
    case 'enum': return t.values.length > 12 ? `string (${t.values.length} ids, listed below)` : t.values.map((v) => JSON.stringify(v)).join(' | ');
    case 'strings': return 'string[]';
    case 'children': return `(${t.of.join(' | ')})[]`;
  }
}

/** One line per component, in OpenUI's signature style: `Stat(label: string, value: string, note?: string, …) — …`. */
export function signatures(): string[] {
  return catalog().map((c) => `${c.name}(${c.props.map((p) => `${p.name}${p.required ? '' : '?'}: ${typeText(p.type)}`).join(', ')}) — ${c.description}`);
}

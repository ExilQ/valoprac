import { ungroundedNumbers, type GroundedFacts } from '../llm/facts.ts';
import { componentMap } from './catalog.ts';
import { parse, serialize, walk, type ElementNode, type LangError } from './lang.ts';

export const MAX_ELEMENTS = 60;

export type GuardResult =
  | { ok: true; root: ElementNode; program: string }
  | { ok: false; reason: 'empty' | 'invalid' | 'ungrounded' | 'too-large'; errors: LangError[]; numbers?: string[] };

/** Every piece of free text in a tree, for the number check. Ids (enums) are not claims. */
export function visibleText(root: ElementNode): string {
  const parts: string[] = [];
  const comps = componentMap();
  for (const node of walk(root)) {
    const def = comps.get(node.typeName);
    for (const p of def?.props ?? []) {
      const v = node.props[p.name];
      if (p.type.kind === 'enum' || v === undefined) continue;
      if (typeof v === 'string' || typeof v === 'number') parts.push(String(v));
      else if (p.type.kind === 'strings' && Array.isArray(v)) parts.push(...v.map(String));
    }
  }
  return parts.join('\n');
}

/**
 * Accepts a model-written layout only when it is a valid catalog program and
 * every number it shows was produced by VALOPRAC's own analysis (the facts or
 * the template layout it started from). Anything else is rejected whole, so
 * the caller shows the template layout instead: a dropped card could change
 * what the answer says.
 */
export function guardProgram(source: string, facts: GroundedFacts, draftProgram: string): GuardResult {
  const parsed = parse(source);
  if (!parsed.root) return { ok: false, reason: parsed.meta.statementCount ? 'invalid' : 'empty', errors: parsed.meta.errors };
  const errors = parsed.meta.errors.filter((e) => e.code !== 'limit');
  if (errors.length) return { ok: false, reason: 'invalid', errors };
  // The reader cuts what goes over a limit (a 13th block, a long string). A cut
  // layout can lose a caution or a note, so it is refused like an oversized one.
  const cut = parsed.meta.errors.filter((e) => e.code === 'limit');
  if (cut.length) return { ok: false, reason: 'too-large', errors: cut };
  let count = 0;
  for (const _ of walk(parsed.root)) if (++count > MAX_ELEMENTS) return { ok: false, reason: 'too-large', errors: [] };
  const numbers = ungroundedNumbers(visibleText(parsed.root), { ...facts, draft: `${facts.draft}\n${draftProgram}` });
  if (numbers.length) return { ok: false, reason: 'ungrounded', errors: [], numbers };
  return { ok: true, root: parsed.root, program: serialize(parsed.root) };
}
